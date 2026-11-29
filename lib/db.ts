// Server-only: saved acts, scenes and lines in one local SQLite file, through Node's built-in
// `node:sqlite` with raw SQL. Every query lives in this file, so swapping the driver is one file.
// See docs/research/workspaces-chat-history-sqlite.md ("Revised schema" and "Council decision").
//
// - Where: $XDG_DATA_HOME/vietglish/vietglish.db (else ~/.local/share/vietglish), outside any
//   checkout so worktrees share one history. DATABASE_PATH overrides it. Directory 0700, files 0600.
// - One connection per process, kept on globalThis so dev hot reloads don't open more.
// - Migrations are keyed on PRAGMA user_version. Before migrating a database that already has data,
//   a VACUUM INTO snapshot goes to <dir>/backups/. A database newer than this code is refused.
//
// Only type imports here, so the file also runs under plain `node` for tests (no path aliases).

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { DatabaseSync, backup as sqliteBackup } from "node:sqlite";
import type {
  Act,
  ActColor,
  AppSettings,
  LineInput,
  SavedLine,
  SavedSpeaker,
  SceneSummary,
  SearchHit,
  SearchResult,
  StoredSettings,
} from "./history";

export type { AppSettings, LineInput, SavedLine };

// ---- schema -------------------------------------------------------------------

/** Append only: never edit a migration that has shipped. Index + 1 is the user_version it leaves. */
export const MIGRATIONS: string[] = [
  `
  CREATE TABLE acts (
    id               TEXT PRIMARY KEY,
    name             TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
    language         TEXT NOT NULL,
    color            TEXT NOT NULL,
    emoji            TEXT,
    notes            TEXT NOT NULL DEFAULT '',
    settings         TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(settings)),
    created_at       INTEGER NOT NULL,
    updated_at       INTEGER NOT NULL,
    last_activity_at INTEGER,
    archived_at      INTEGER
  ) STRICT;

  CREATE TABLE scenes (
    id             TEXT PRIMARY KEY,
    act_id         TEXT NOT NULL REFERENCES acts(id) ON DELETE CASCADE,
    language       TEXT NOT NULL,
    title          TEXT,
    title_source   TEXT NOT NULL DEFAULT 'none' CHECK (title_source IN ('none','auto','user')),
    title_attempts INTEGER NOT NULL DEFAULT 0,
    notes          TEXT,
    speakers       TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(speakers)),
    created_at     INTEGER NOT NULL,
    updated_at     INTEGER NOT NULL,
    last_line_at   INTEGER,
    line_count     INTEGER NOT NULL DEFAULT 0,
    archived_at    INTEGER
  ) STRICT;
  CREATE INDEX scenes_by_activity ON scenes (archived_at, coalesce(last_line_at, created_at) DESC);
  CREATE INDEX scenes_by_act      ON scenes (act_id, coalesce(last_line_at, created_at) DESC);

  CREATE TABLE lines (
    id           TEXT PRIMARY KEY,
    scene_id     TEXT NOT NULL REFERENCES scenes(id) ON DELETE CASCADE,
    seq          INTEGER NOT NULL,
    who          TEXT NOT NULL CHECK (who IN ('me','them')),
    speaker_key  TEXT,
    speaker_name TEXT,
    person_id    TEXT,
    source_lang  TEXT NOT NULL,
    source_text  TEXT NOT NULL,
    translation  TEXT,
    status       TEXT NOT NULL DEFAULT 'done' CHECK (status IN ('done','error')),
    heard_at     INTEGER NOT NULL,
    updated_at   INTEGER NOT NULL,
    UNIQUE (scene_id, seq)
  ) STRICT;

  CREATE TABLE app_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL CHECK (json_valid(value))) STRICT;

  -- A new line brings its scene and its act back from Archived (council decision, Q1).
  CREATE TRIGGER lines_ai AFTER INSERT ON lines BEGIN
    UPDATE scenes SET last_line_at = max(coalesce(last_line_at, 0), NEW.heard_at),
                      line_count   = line_count + 1,
                      archived_at  = NULL,
                      updated_at   = CAST(unixepoch('subsec') * 1000 AS INTEGER)
     WHERE id = NEW.scene_id;
    -- If the act was archived, give its other visible scenes a fresh 30 days, or the sweep would re-archive them at once.
    UPDATE scenes SET updated_at = CAST(unixepoch('subsec') * 1000 AS INTEGER)
     WHERE act_id = (SELECT act_id FROM scenes WHERE id = NEW.scene_id) AND archived_at IS NULL
       AND (SELECT a.archived_at FROM acts a JOIN scenes s ON s.act_id = a.id WHERE s.id = NEW.scene_id) IS NOT NULL;
    UPDATE acts SET last_activity_at = max(coalesce(last_activity_at, 0), NEW.heard_at),
                    archived_at      = NULL
     WHERE id = (SELECT act_id FROM scenes WHERE id = NEW.scene_id);
  END;
  CREATE TRIGGER lines_ad AFTER DELETE ON lines BEGIN
    UPDATE scenes SET line_count   = line_count - 1,
                      last_line_at = (SELECT max(heard_at) FROM lines WHERE scene_id = OLD.scene_id)
     WHERE id = OLD.scene_id;
    UPDATE acts SET last_activity_at = (SELECT max(last_line_at) FROM scenes WHERE act_id = acts.id)
     WHERE id = (SELECT act_id FROM scenes WHERE id = OLD.scene_id);
  END;
  `,
  // v2: full-text search over what was said and its translation. Diacritics are folded
  // (remove_diacritics 2 covers every Latin letter, so "com" finds "cơm"); an external-content
  // table kept in step with `lines` by triggers, filled from the lines already saved.
  `
  CREATE VIRTUAL TABLE lines_fts USING fts5(
    source_text, translation,
    content = 'lines', content_rowid = 'rowid',
    tokenize = 'unicode61 remove_diacritics 2'
  );
  CREATE TRIGGER lines_fts_ai AFTER INSERT ON lines BEGIN
    INSERT INTO lines_fts (rowid, source_text, translation) VALUES (NEW.rowid, NEW.source_text, NEW.translation);
  END;
  CREATE TRIGGER lines_fts_ad AFTER DELETE ON lines BEGIN
    INSERT INTO lines_fts (lines_fts, rowid, source_text, translation) VALUES ('delete', OLD.rowid, OLD.source_text, OLD.translation);
  END;
  CREATE TRIGGER lines_fts_au AFTER UPDATE OF source_text, translation ON lines BEGIN
    INSERT INTO lines_fts (lines_fts, rowid, source_text, translation) VALUES ('delete', OLD.rowid, OLD.source_text, OLD.translation);
    INSERT INTO lines_fts (rowid, source_text, translation) VALUES (NEW.rowid, NEW.source_text, NEW.translation);
  END;
  INSERT INTO lines_fts (lines_fts) VALUES ('rebuild');
  `,
];

// ---- opening --------------------------------------------------------------------

/** Where the database lives, and whether that's the default location (whose folder we own). */
export function databasePath(): { file: string; isDefault: boolean } {
  if (process.env.DATABASE_PATH) return { file: path.resolve(process.env.DATABASE_PATH), isDefault: false };
  const xdg = process.env.XDG_DATA_HOME;
  const base = xdg && path.isAbsolute(xdg) ? xdg : path.join(os.homedir(), ".local", "share");
  return { file: path.join(base, "vietglish", "vietglish.db"), isDefault: true };
}

function chmodIfExists(file: string, mode: number) {
  try {
    fs.chmodSync(file, mode);
  } catch {
    /* not there (yet) */
  }
}

/**
 * Open (creating if needed) and migrate a database. Exported for tests, which pass their own
 * migration list; the app calls db().
 */
export function openDatabase(file: string, migrations: string[] = MIGRATIONS, ownDir = false): DatabaseSync {
  const dir = path.dirname(file);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (ownDir) chmodIfExists(dir, 0o700);
  // Create the file ourselves so it is 0600 from the start; SQLite gives -wal/-shm the same mode.
  if (!fs.existsSync(file)) fs.writeFileSync(file, "", { mode: 0o600, flag: "wx" });
  chmodIfExists(file, 0o600);

  // `timeout` is SQLite's busy_timeout: wait up to 5 s for another writer instead of failing.
  const d = new DatabaseSync(file, { timeout: 5000, enableForeignKeyConstraints: true });
  try {
    const version = (d.prepare("PRAGMA user_version").get() as { user_version: number }).user_version;
    if (version > migrations.length) {
      throw new Error(
        `The database at ${file} was made by a newer version of Vietglish (schema v${version}; this code knows up to v${migrations.length}). ` +
          `Update the app, or point DATABASE_PATH at another file. Nothing was changed.`,
      );
    }
    d.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON;");
    if (version < migrations.length) {
      if (version > 0) snapshot(d, dir, version);
      d.exec("BEGIN IMMEDIATE");
      try {
        for (let v = version; v < migrations.length; v++) d.exec(migrations[v]);
        d.exec(`PRAGMA user_version = ${migrations.length}`);
        d.exec("COMMIT");
      } catch (err) {
        d.exec("ROLLBACK");
        throw err;
      }
      d.exec("PRAGMA optimize");
    }
    d.exec("PRAGMA optimize = 0x10002");
    chmodIfExists(`${file}-wal`, 0o600);
    chmodIfExists(`${file}-shm`, 0o600);
    return d;
  } catch (err) {
    d.close();
    throw err;
  }
}

/** Before migrating a database that has data: a consistent copy in <dir>/backups/pre-v<N>-<date>.db. */
function snapshot(d: DatabaseSync, dir: string, version: number) {
  const backups = path.join(dir, "backups");
  fs.mkdirSync(backups, { recursive: true, mode: 0o700 });
  const tmp = path.join(backups, `.pre-v${version}-${randomUUID()}.tmp`);
  d.prepare("VACUUM INTO ?").run(tmp);
  fs.chmodSync(tmp, 0o600);
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  fs.renameSync(tmp, path.join(backups, `pre-v${version}-${stamp}.db`));
}

const g = globalThis as unknown as { __vietglishDb?: DatabaseSync; __vietglishSweptAt?: number };

/** The app's one connection, opened and migrated on first use. */
export function db(): DatabaseSync {
  if (!g.__vietglishDb) {
    const { file, isDefault } = databasePath();
    g.__vietglishDb = openDatabase(file, MIGRATIONS, isDefault);
  }
  return g.__vietglishDb;
}

/** Run fn in one write transaction (BEGIN IMMEDIATE takes the write lock up front). */
function tx<T>(fn: (d: DatabaseSync) => T): T {
  const d = db();
  d.exec("BEGIN IMMEDIATE");
  try {
    const out = fn(d);
    d.exec("COMMIT");
    return out;
  } catch (err) {
    d.exec("ROLLBACK");
    throw err;
  }
}

// ---- rows -------------------------------------------------------------------------

type ActRow = {
  id: string;
  name: string;
  language: string;
  color: string;
  emoji: string | null;
  notes: string;
  settings: string;
  created_at: number;
  last_activity_at: number | null;
  archived_at: number | null;
  scene_count: number;
};

const ACT_SELECT = `SELECT a.*, (SELECT count(*) FROM scenes s WHERE s.act_id = a.id) AS scene_count FROM acts a`;

function toAct(r: ActRow): Act {
  const settings = JSON.parse(r.settings) as { onlyTwo?: boolean };
  return {
    id: r.id,
    name: r.name,
    language: r.language,
    emoji: r.emoji ?? "",
    color: r.color as ActColor,
    notes: r.notes,
    onlyTwo: settings.onlyTwo !== false,
    createdAt: r.created_at,
    lastActivityAt: r.last_activity_at,
    archivedAt: r.archived_at,
    sceneCount: r.scene_count,
  };
}

type SceneRow = {
  id: string;
  act_id: string;
  language: string;
  title: string | null;
  title_source: "none" | "auto" | "user";
  created_at: number;
  last_line_at: number | null;
  line_count: number;
  archived_at: number | null;
  first_line: string | null;
  last_line: string | null;
};

// The English of a line: the translation of theirs, the words of yours.
const ENGLISH = `CASE WHEN who = 'them' THEN coalesce(translation, source_text) ELSE source_text END`;
const SCENE_SELECT = `
  SELECT s.*,
    (SELECT ${ENGLISH} FROM lines WHERE scene_id = s.id ORDER BY heard_at ASC, seq ASC LIMIT 1) AS first_line,
    (SELECT ${ENGLISH} FROM lines WHERE scene_id = s.id ORDER BY heard_at DESC, seq DESC LIMIT 1) AS last_line
  FROM scenes s`;

function toScene(r: SceneRow): SceneSummary {
  return {
    id: r.id,
    actId: r.act_id,
    title: r.title,
    titleSource: r.title_source,
    firstLine: r.first_line,
    lastLine: r.last_line,
    createdAt: r.created_at,
    lastLineAt: r.last_line_at,
    lineCount: r.line_count,
    archivedAt: r.archived_at,
  };
}

type LineRow = {
  id: string;
  seq: number;
  who: "me" | "them";
  speaker_key: string | null;
  speaker_name: string | null;
  person_id: string | null;
  source_text: string;
  translation: string | null;
  status: "done" | "error";
  heard_at: number;
};

const toLine = (r: LineRow): SavedLine => ({
  id: r.id,
  seq: r.seq,
  who: r.who,
  speakerKey: r.speaker_key,
  speakerName: r.speaker_name,
  personId: r.person_id,
  sourceText: r.source_text,
  translation: r.translation,
  status: r.status,
  heardAt: r.heard_at,
});

export class NotFound extends Error {}
export class Conflict extends Error {}

// ---- acts ---------------------------------------------------------------------------

export type ActInput = {
  id?: string;
  name: string;
  language: string;
  emoji: string;
  color: ActColor;
  notes: string;
  onlyTwo: boolean;
};

export function listActs(): Act[] {
  return (db().prepare(`${ACT_SELECT} ORDER BY a.created_at`).all() as ActRow[]).map(toAct);
}

export function getAct(id: string): Act | null {
  const r = db().prepare(`${ACT_SELECT} WHERE a.id = ?`).get(id) as ActRow | undefined;
  return r ? toAct(r) : null;
}

export function createAct(input: ActInput): Act {
  const now = Date.now();
  const id = input.id ?? randomUUID();
  try {
    db()
      .prepare(
        `INSERT INTO acts (id, name, language, color, emoji, notes, settings, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(id, input.name, input.language, input.color, input.emoji, input.notes, JSON.stringify({ onlyTwo: input.onlyTwo }), now, now);
  } catch (err) {
    if (/UNIQUE/.test(String(err))) throw new Conflict("An act with that id already exists.");
    throw err;
  }
  return getAct(id)!;
}

export type ActPatch = Partial<Omit<ActInput, "id">> & { archived?: boolean };

export function updateAct(id: string, patch: ActPatch): Act {
  return tx((d) => {
    const cur = d.prepare(`${ACT_SELECT} WHERE a.id = ?`).get(id) as ActRow | undefined;
    if (!cur) throw new NotFound("No such act.");
    const now = Date.now();
    if (patch.language !== undefined && patch.language !== cur.language && cur.scene_count > 0) {
      throw new Conflict("The language can't change once the act has a scene.");
    }
    const settings = JSON.parse(cur.settings) as Record<string, unknown>;
    if (patch.onlyTwo !== undefined) settings.onlyTwo = patch.onlyTwo;
    d.prepare(
      `UPDATE acts SET name = ?, language = ?, color = ?, emoji = ?, notes = ?, settings = ?, updated_at = ? WHERE id = ?`,
    ).run(
      patch.name ?? cur.name,
      patch.language ?? cur.language,
      patch.color ?? cur.color,
      patch.emoji ?? cur.emoji,
      patch.notes ?? cur.notes,
      JSON.stringify(settings),
      now,
      id,
    );
    if (patch.archived === true && cur.archived_at === null) {
      // Its scenes' own rows are left alone: an act's archive is separate from theirs.
      d.prepare(`UPDATE acts SET archived_at = ? WHERE id = ?`).run(now, id);
    } else if (patch.archived === false && cur.archived_at !== null) {
      d.prepare(`UPDATE acts SET archived_at = NULL WHERE id = ?`).run(id);
      // A fresh 30 days for the scenes coming back, or the sweep would archive them straight away.
      d.prepare(`UPDATE scenes SET updated_at = ? WHERE act_id = ? AND archived_at IS NULL`).run(now, id);
    }
    return toAct(d.prepare(`${ACT_SELECT} WHERE a.id = ?`).get(id) as ActRow);
  });
}

/** Deletes the act with all its scenes and lines. */
export function deleteAct(id: string): boolean {
  return Number(db().prepare(`DELETE FROM acts WHERE id = ?`).run(id).changes) > 0;
}

/** Newest line in any of the act's scenes, or NULL when it has none. */
function recomputeActivity(d: DatabaseSync, actId: string) {
  d.prepare(`UPDATE acts SET last_activity_at = (SELECT max(last_line_at) FROM scenes WHERE act_id = ?) WHERE id = ?`).run(
    actId,
    actId,
  );
}

// ---- scenes ---------------------------------------------------------------------------

/** Scenes with no new lines for this long move to Archived (lib/history.ts shows the same number). */
const AUTO_ARCHIVE_MS = 30 * 86_400_000;

/**
 * Archive scenes with no activity for 30 days, at most once a minute. Only `archived_at` changes;
 * scenes of archived acts are left alone (council decision, Q1).
 */
export function sweepInactive(now = Date.now()) {
  if (g.__vietglishSweptAt && now - g.__vietglishSweptAt < 60_000) return;
  g.__vietglishSweptAt = now;
  db()
    .prepare(
      `UPDATE scenes SET archived_at = ?
        WHERE archived_at IS NULL
          AND act_id IN (SELECT id FROM acts WHERE archived_at IS NULL)
          AND max(coalesce(last_line_at, created_at), updated_at) < ?`,
    )
    .run(now, now - AUTO_ARCHIVE_MS);
}

export function listScenes(filter: { actId?: string; archived?: boolean } = {}): SceneSummary[] {
  sweepInactive();
  const where: string[] = [];
  const args: (string | number)[] = [];
  if (filter.actId) {
    where.push("s.act_id = ?");
    args.push(filter.actId);
  }
  if (filter.archived !== undefined) {
    where.push(
      filter.archived
        ? "(s.archived_at IS NOT NULL OR (SELECT archived_at FROM acts WHERE id = s.act_id) IS NOT NULL)"
        : "(s.archived_at IS NULL AND (SELECT archived_at FROM acts WHERE id = s.act_id) IS NULL)",
    );
  }
  const sql = `${SCENE_SELECT} ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY coalesce(s.last_line_at, s.created_at) DESC`;
  return (db().prepare(sql).all(...args) as SceneRow[]).map(toScene);
}

export function getScene(
  id: string,
): (SceneSummary & { lines: SavedLine[]; speakers: Record<string, SavedSpeaker> }) | null {
  const r = db().prepare(`${SCENE_SELECT} WHERE s.id = ?`).get(id) as (SceneRow & { speakers: string }) | undefined;
  if (!r) return null;
  const lines = (
    db()
      .prepare(
        `SELECT id, seq, who, speaker_key, speaker_name, person_id, source_text, translation, status, heard_at
           FROM lines WHERE scene_id = ? ORDER BY heard_at, seq`,
      )
      .all(id) as LineRow[]
  ).map(toLine);
  return { ...toScene(r), lines, speakers: JSON.parse(r.speakers) as Record<string, SavedSpeaker> };
}

export type ScenePatch = {
  title?: string | null;
  archived?: boolean;
  actId?: string;
  /** Replaces the scene's speakers: their names, notes and numbers, by speaker key. */
  speakers?: Record<string, SavedSpeaker>;
};

export function updateScene(id: string, patch: ScenePatch): SceneSummary {
  return tx((d) => {
    const cur = d.prepare(`SELECT * FROM scenes WHERE id = ?`).get(id) as
      | { act_id: string; language: string; archived_at: number | null }
      | undefined;
    if (!cur) throw new NotFound("No such scene.");
    const now = Date.now();
    if (patch.title !== undefined) {
      // A rename is the user's: auto-titling never overwrites it. Clearing it goes back to untitled.
      const t = patch.title?.trim() || null;
      d.prepare(`UPDATE scenes SET title = ?, title_source = ?, updated_at = ? WHERE id = ?`).run(t, t ? "user" : "none", now, id);
    }
    if (patch.speakers !== undefined) {
      // Speaker names are part of what was said, not an edit to the scene: updated_at stays.
      d.prepare(`UPDATE scenes SET speakers = ? WHERE id = ?`).run(JSON.stringify(patch.speakers), id);
    }
    if (patch.archived === true && cur.archived_at === null) {
      d.prepare(`UPDATE scenes SET archived_at = ? WHERE id = ?`).run(now, id);
    } else if (patch.archived === false && cur.archived_at !== null) {
      d.prepare(`UPDATE scenes SET archived_at = NULL, updated_at = ? WHERE id = ?`).run(now, id);
    }
    if (patch.actId !== undefined && patch.actId !== cur.act_id) {
      // Council decision, Q2: only an active scene, only to another active act in the same language.
      const to = d.prepare(`SELECT language, archived_at FROM acts WHERE id = ?`).get(patch.actId) as
        | { language: string; archived_at: number | null }
        | undefined;
      const fromArchived = (d.prepare(`SELECT archived_at FROM acts WHERE id = ?`).get(cur.act_id) as { archived_at: number | null })
        .archived_at;
      const archivedNow = (d.prepare(`SELECT archived_at FROM scenes WHERE id = ?`).get(id) as { archived_at: number | null })
        .archived_at;
      if (!to) throw new NotFound("No such act to move to.");
      if (to.archived_at !== null) throw new Conflict("Scenes can only move to an act that isn't archived.");
      if (to.language !== cur.language) throw new Conflict("Scenes can only move to an act in the same language.");
      if (archivedNow !== null || fromArchived !== null) throw new Conflict("Unarchive the scene before moving it.");
      d.prepare(`UPDATE scenes SET act_id = ?, updated_at = ? WHERE id = ?`).run(patch.actId, now, id);
      recomputeActivity(d, cur.act_id);
      recomputeActivity(d, patch.actId);
    }
    return toScene(d.prepare(`${SCENE_SELECT} WHERE s.id = ?`).get(id) as SceneRow);
  });
}

// ---- auto-titles ---------------------------------------------------------------------------

/** Auto-titling tries a scene at most this many times (a miss is "only greetings so far"). */
export const MAX_TITLE_ATTEMPTS = 2;

/**
 * Take one of a scene's title attempts: false if it has a title (auto or the user's), has no lines,
 * or has used its attempts. Counted before asking the model, so two requests can't both spend one.
 */
export function claimTitleAttempt(id: string): boolean {
  const r = db()
    .prepare(
      `UPDATE scenes SET title_attempts = title_attempts + 1
        WHERE id = ? AND title_source = 'none' AND line_count > 0 AND title_attempts < ?`,
    )
    .run(id, MAX_TITLE_ATTEMPTS);
  return Number(r.changes) > 0;
}

/** The first lines of a scene, for its title. */
export function titleLines(id: string, limit = 12): SavedLine[] {
  return (
    db()
      .prepare(
        `SELECT id, seq, who, speaker_key, speaker_name, person_id, source_text, translation, status, heard_at
           FROM lines WHERE scene_id = ? ORDER BY heard_at, seq LIMIT ?`,
      )
      .all(id, limit) as LineRow[]
  ).map(toLine);
}

/**
 * Save an auto title, unless the scene was renamed meanwhile. Leaves updated_at and the activity
 * times alone, so titling never moves a scene in the list or resets its 30 days.
 */
export function setAutoTitle(id: string, title: string): SceneSummary | null {
  db().prepare(`UPDATE scenes SET title = ?, title_source = 'auto' WHERE id = ? AND title_source = 'none'`).run(title, id);
  const r = db().prepare(`${SCENE_SELECT} WHERE s.id = ?`).get(id) as SceneRow | undefined;
  return r ? toScene(r) : null;
}

export function deleteScene(id: string): boolean {
  return tx((d) => {
    const cur = d.prepare(`SELECT act_id FROM scenes WHERE id = ?`).get(id) as { act_id: string } | undefined;
    if (!cur) return false;
    d.prepare(`DELETE FROM scenes WHERE id = ?`).run(id);
    recomputeActivity(d, cur.act_id);
    return true;
  });
}

// ---- lines ------------------------------------------------------------------------------

/**
 * Save a line: insert it, or update it in place if it was saved before (a re-translation or a new
 * speaker label re-sends the same id). The scene row is made with its first line, in `actId`, so a
 * scene that never got a line leaves nothing behind.
 */
export function upsertLine(
  sceneId: string,
  lineId: string,
  line: LineInput,
  create?: { actId: string; title?: string | null },
): { scene: SceneSummary; created: boolean } {
  return tx((d) => {
    let scene = d.prepare(`SELECT language FROM scenes WHERE id = ?`).get(sceneId) as { language: string } | undefined;
    let created = false;
    if (!scene) {
      if (!create) throw new NotFound("No such scene. Send actId to start it.");
      const act = d.prepare(`SELECT language FROM acts WHERE id = ?`).get(create.actId) as { language: string } | undefined;
      if (!act) throw new NotFound("No such act.");
      const now = Date.now();
      const title = create.title?.trim() || null;
      d.prepare(
        `INSERT INTO scenes (id, act_id, language, title, title_source, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).run(sceneId, create.actId, act.language, title, title ? "user" : "none", Math.min(now, line.heardAt), now);
      scene = act;
      created = true;
    }
    const owner = d.prepare(`SELECT scene_id FROM lines WHERE id = ?`).get(lineId) as { scene_id: string } | undefined;
    if (owner && owner.scene_id !== sceneId) throw new Conflict("That line belongs to another scene.");
    const sourceLang = line.who === "me" ? "en" : scene.language;
    try {
      d.prepare(
        `INSERT INTO lines (id, scene_id, seq, who, speaker_key, speaker_name, person_id, source_lang, source_text,
                            translation, status, heard_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET
           who = excluded.who, speaker_key = excluded.speaker_key, speaker_name = excluded.speaker_name,
           person_id = excluded.person_id, source_lang = excluded.source_lang, source_text = excluded.source_text,
           translation = excluded.translation, status = excluded.status, updated_at = excluded.updated_at`,
      ).run(
        lineId,
        sceneId,
        line.seq,
        line.who,
        line.speakerKey,
        line.speakerName,
        line.personId,
        sourceLang,
        line.sourceText,
        line.translation,
        line.status,
        line.heardAt,
        Date.now(),
      );
    } catch (err) {
      if (/UNIQUE/.test(String(err))) throw new Conflict(`Another line in this scene already has seq ${line.seq}.`);
      throw err;
    }
    return { scene: toScene(d.prepare(`${SCENE_SELECT} WHERE s.id = ?`).get(sceneId) as SceneRow), created };
  });
}

export function deleteLine(sceneId: string, lineId: string): boolean {
  return Number(db().prepare(`DELETE FROM lines WHERE id = ? AND scene_id = ?`).run(lineId, sceneId).changes) > 0;
}

// ---- search -------------------------------------------------------------------------------

// Same as HIT_START / HIT_END in lib/history.ts (a value import would stop this file running under plain node).
export const HIT_START = "\u0002";
export const HIT_END = "\u0003";

/** Fold case and diacritics the way the index does, for matching titles in JS. */
const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();

/** The words of a query as an FTS5 expression: every word must appear, each as a prefix. */
export function ftsQuery(q: string): string | null {
  const words = q.match(/[\p{L}\p{N}]+/gu)?.slice(0, 12) ?? [];
  if (!words.length) return null;
  return words.map((w) => `"${w.replace(/"/g, "")}"*`).join(" ");
}

/**
 * Scenes whose lines (either language, accents ignored) or title contain every word of the query,
 * best match first; title matches lead. Archived scenes are included. Up to 3 hits per scene.
 */
export function search(q: string, limit = 50): SearchResult[] {
  const expr = ftsQuery(q);
  if (!expr) return [];
  const rows = db()
    .prepare(
      `SELECT l.id, l.scene_id, l.seq, l.who, l.speaker_name, l.heard_at,
              snippet(lines_fts, -1, ?, ?, '…', 12) AS snip, bm25(lines_fts) AS rank
         FROM lines_fts JOIN lines l ON l.rowid = lines_fts.rowid
        WHERE lines_fts MATCH ?
        ORDER BY rank LIMIT 500`,
    )
    .all(HIT_START, HIT_END, expr) as {
    id: string;
    scene_id: string;
    seq: number;
    who: "me" | "them";
    speaker_name: string | null;
    heard_at: number;
    snip: string;
  }[];
  const hits = new Map<string, SearchHit[]>();
  for (const r of rows) {
    const list = hits.get(r.scene_id) ?? [];
    if (!hits.has(r.scene_id)) hits.set(r.scene_id, list);
    if (list.length < 3) {
      list.push({ lineId: r.id, seq: r.seq, who: r.who, speakerName: r.speaker_name, heardAt: r.heard_at, snippet: r.snip });
    }
  }
  const words = (q.match(/[\p{L}\p{N}]+/gu) ?? []).map(fold);
  const titled = (db().prepare(`SELECT id, title FROM scenes WHERE title IS NOT NULL`).all() as { id: string; title: string }[])
    .filter((s) => {
      const t = fold(s.title);
      return words.every((w) => t.includes(w));
    })
    .map((s) => s.id);
  const order = [...new Set([...titled, ...hits.keys()])].slice(0, limit);
  const out: SearchResult[] = [];
  const get = db().prepare(`${SCENE_SELECT} WHERE s.id = ?`);
  for (const id of order) {
    const r = get.get(id) as SceneRow | undefined;
    if (r) out.push({ scene: toScene(r), hits: (hits.get(id) ?? []).sort((a, b) => a.seq - b.seq), titleMatch: titled.includes(id) });
  }
  return out;
}

// ---- app settings ------------------------------------------------------------------------

// Same as DEFAULT_SETTINGS in lib/history.ts (a value import would stop this file running under plain node).
const DEFAULTS: AppSettings = { voiceId: null, readEnglish: false, handsFree: false };

export function getSettings(): StoredSettings {
  const rows = db().prepare(`SELECT key, value FROM app_settings`).all() as { key: string; value: string }[];
  const out: Record<string, unknown> = { ...DEFAULTS };
  const stored: (keyof AppSettings)[] = [];
  for (const r of rows) {
    if (r.key in DEFAULTS) {
      out[r.key] = JSON.parse(r.value);
      stored.push(r.key as keyof AppSettings);
    }
  }
  return { ...(out as AppSettings), stored };
}

export function updateSettings(patch: Partial<AppSettings>) {
  tx((d) => {
    const put = d.prepare(`INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value`);
    for (const [k, v] of Object.entries(patch)) {
      if (k in DEFAULTS && v !== undefined) put.run(k, JSON.stringify(v));
    }
  });
  return getSettings();
}

// ---- backup ------------------------------------------------------------------------------

/** A consistent copy of the whole database, as bytes (it's small), for the Download backup button. */
export async function backupBytes(): Promise<Buffer> {
  const { file } = databasePath();
  const tmp = path.join(path.dirname(file), `.backup-${randomUUID()}.db`);
  try {
    fs.writeFileSync(tmp, "", { mode: 0o600, flag: "wx" });
    await sqliteBackup(db(), tmp);
    return fs.readFileSync(tmp);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}
