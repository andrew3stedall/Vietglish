# Workspaces, saved conversations and a local SQLite store

Research for the redesign that replaces the per-language screens (Vietglish, Hinglish) with containers the user creates. Each container has a language and its own settings, and holds saved, dated, auto-titled conversations, all kept in a local SQLite file. Every claim cites the source that owns it. Anything that couldn't be traced to a primary source is marked **unverified**. Fetched 2026-11-29.

Versions checked on this machine: Node **v26.12.0** with bundled SQLite **3.54.0**, Next **16.4.6**, React 19.3.1, `@anthropic-ai/sdk` 1.14.0, `@types/node` 22.20.7. Next.js claims were read in the docs bundled with the installed 16.4.6 (`node_modules/next/dist/docs/01-app/…`) and are linked to the matching nextjs.org page.

"Container" is used in sections A–F for the thing the user called a project, because the name was still open when they were written. **The user's decisions below override those sections wherever they differ.**

## Decisions (user, 2026-11-29)

### 1. Names follow the structure of a play

| Piece | Name | Meaning | Stored as |
| --- | --- | --- | --- |
| Group of conversations | **Act** | The top-level container. Has a language, a name, an emoji and colour, "Who am I talking to?" notes and its settings. One language can have several acts ("Lan's family", "Hanoi market"). | `acts` table |
| One conversation | **Scene** | One continuous conversation inside an act. Auto-titled, can be renamed, dated. | `scenes` table |
| One person's turn | **Speech** | Everything one speaker says before someone else takes over. | **Not a table.** A run of consecutive lines with the same speaker (see below). |
| One sentence | **Line** | A single sentence: what was heard plus its translation, with its own timestamp. Today's bubble for *their* speech is already one sentence. | `lines` table |

What the earlier sections called "chats" and "conversations" were the same thing: "chat" was only the table name and "conversation" the wording on screen. Both are now **Scene**. Use Act / Scene / Speech / Line in the UI, in the tables and in the code, so there is one vocabulary.

**Why Speech is derived, not stored.** In hands-free, who said a sentence isn't settled until the voice check finishes, and a voice check or a manual relabel can change it afterwards (`pending`, and `speaker` on `Turn` in `app/translator.tsx`). If speeches were rows, every relabel would mean splitting or merging them. Grouping consecutive lines by speaker when reading gives exactly the screenshot's definition ("everything one speaker says before another speaker takes over") and corrects itself after a relabel. The group's time is its first line's time. Optional display rule: also start a new speech when the same speaker resumes after a long pause (say 10 minutes), so a scene picked up later doesn't merge into one block.

**Your side becomes lines too.** Today your talk-button stretch is one bubble, while theirs is split per sentence. Split yours with the existing `splitSentences` (`lib/sentences.ts`) when it's committed, so both sides are lines inside speeches.

### 2. Two levels, filtered by act

- **`/` Scenes:** every active scene, newest activity first, grouped Today / Yesterday / Previous 7 days / Previous 30 days / month / year (D2). A row of **act chips** at the top filters the list: `All · 🍜 Lan's family · 🛕 Hindi in-laws · ＋ New act`. Each row shows the act badge (emoji in the act's colour plus language code), the title, the act name · last English line, and the time.
- **`/scenes/[id]`:** the translator, with back, the title (tap to rename), the act badge and "Vietnamese ⇄ English". Hands-free stays here.
- **Act settings** (`/acts/[id]`): opened from a chip's long-press or ••• menu. Not a level you pass through.
- **New scene:** uses the act selected in the filter. With "All" selected, a sheet asks which act, defaulting to the last one used.

### 3. Start empty

No seeding from `LANGUAGES`. On first run the list is empty with one action, **Create your first act** (name, language, emoji/colour, notes). `/vietglish` and `/hinglish` redirect to `/`. Existing `<slug>.notes` values in `localStorage` can be offered as a prefill when an act of that language is created, then forgotten. `LANGUAGES` in `lib/languages.ts` stays as the catalogue of *available* languages; it no longer creates routes.

### 4. Title after a few lines, not the first

- **Trigger:** once the scene has at least **6 lines across at least 2 speeches** (a real back-and-forth). Also when you leave a scene that has lines but no title yet, so short scenes still get one.
- **Input:** the English side of the first ~12 lines, up to about 1,200 characters, prefixed with the speaker label per speech. The request itself is as in C3 (`claude-haiku-5-5`, thinking off, `max_tokens: 24`, `Untitled` as the miss signal).
- **Until then:** the placeholder is the first English line, truncated, then "New scene" if there's nothing yet.
- **Never overwrites a rename** (`title_source = 'user'`) and never moves the scene in the list, as in C3. `title_attempts` caps retries at 2.

### 5. Nothing is deleted automatically; old things move to Archived

- Acts and scenes have `archived_at`. The scenes list shows active scenes, then a collapsible **Archived (n)** section at the bottom, collapsed by default (open/closed remembered per browser). The act chips do the same: archived acts sit behind an "Archived" chip or menu entry.
- **Archiving an act** hides its scenes with it. **Adding a line to an archived scene** brings it back.
- **Auto-archive:** scenes with no activity for **30 days** move to Archived. Nothing is ever auto-deleted. Manual delete stays, behind a confirm, for scenes started by mistake.
- The exact rules are in **Council decision** below.

### Revised schema

Replaces B1. Unchanged choices from section B still apply: STRICT tables, UTC Unix milliseconds, browser-made UUIDs, foreign keys with cascade, `updated_at` set in app code, activity kept by triggers.

```sql
CREATE TABLE acts (
  id               TEXT PRIMARY KEY,
  name             TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
  language         TEXT NOT NULL,                   -- key into lib/languages.ts; locked once the act has a scene
  color            TEXT NOT NULL,                   -- palette token
  emoji            TEXT,
  notes            TEXT NOT NULL DEFAULT '',        -- "Who am I talking to?"
  settings         TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(settings)),  -- onlyTwo, …
  created_at       INTEGER NOT NULL,
  updated_at       INTEGER NOT NULL,
  last_activity_at INTEGER,
  archived_at      INTEGER
) STRICT;

CREATE TABLE scenes (
  id             TEXT PRIMARY KEY,
  act_id         TEXT NOT NULL REFERENCES acts(id) ON DELETE CASCADE,
  language       TEXT NOT NULL,                     -- snapshot of acts.language
  title          TEXT,
  title_source   TEXT NOT NULL DEFAULT 'none' CHECK (title_source IN ('none','auto','user')),
  title_attempts INTEGER NOT NULL DEFAULT 0,
  notes          TEXT,                              -- optional extra context for this scene
  speakers       TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(speakers)),  -- speaker key -> name / personId
  created_at     INTEGER NOT NULL,
  updated_at     INTEGER NOT NULL,
  last_line_at   INTEGER,
  line_count     INTEGER NOT NULL DEFAULT 0,
  archived_at    INTEGER
) STRICT;
CREATE INDEX scenes_by_activity ON scenes (archived_at, coalesce(last_line_at, created_at) DESC);
CREATE INDEX scenes_by_act      ON scenes (act_id, coalesce(last_line_at, created_at) DESC);

CREATE TABLE lines (
  id           TEXT PRIMARY KEY,                    -- made in the browser: idempotent upserts
  scene_id     TEXT NOT NULL REFERENCES scenes(id) ON DELETE CASCADE,
  seq          INTEGER NOT NULL,                    -- order in the scene; gaps allowed
  who          TEXT NOT NULL CHECK (who IN ('me','them')),
  speaker_key  TEXT,                                -- groups lines into speeches; key into scenes.speakers
  speaker_name TEXT,                                -- label as shown when saved
  person_id    TEXT,                                -- saved voice, if recognised
  source_lang  TEXT NOT NULL,
  source_text  TEXT NOT NULL,
  translation  TEXT,
  status       TEXT NOT NULL DEFAULT 'done' CHECK (status IN ('done','error')),
  heard_at     INTEGER NOT NULL,                    -- browser clock when the sentence finished
  updated_at   INTEGER NOT NULL,
  UNIQUE (scene_id, seq)
) STRICT;

CREATE TABLE app_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL CHECK (json_valid(value))) STRICT;

-- A new line brings its scene and its act back from Archived (council decision, Q1).
CREATE TRIGGER lines_ai AFTER INSERT ON lines BEGIN
  UPDATE scenes SET last_line_at = max(coalesce(last_line_at, 0), NEW.heard_at),
                    line_count   = line_count + 1,
                    archived_at  = NULL,
                    updated_at   = CAST(unixepoch('subsec') * 1000 AS INTEGER)  -- a late line with an old heard_at isn't swept again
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
```

**When lines are saved.** Only finished sentences: one of theirs when `lockSentence` locks it or the commit settles it, one of yours when the talk-button stretch is committed. Live drafts stay screen-only. A re-translation, relabel or voice-check result re-sends the same line id (`PUT`), and a bubble the commit removes as a leftover is deleted. The scene row is created with the first saved line, so abandoned "New scene" taps leave nothing behind.

**Timestamps on screen.** Each speech shows its speaker and start time ("Cô Lan · 14:05"). Each line's exact time is in its `title`/`aria-label` and shows on long-press. Day separators appear when the date changes. Scene rows and act chips show last activity ("Yesterday", "12 Nov").

**Routes** (replacing B3): `/api/acts` (GET, POST), `/api/acts/[id]` (PATCH, DELETE), `/api/scenes` (GET `?act=&archived=&before=`), `/api/scenes/[id]` (GET with lines, PATCH for title / archive / speakers / move, DELETE), `/api/scenes/[id]/lines/[lineId]` (PUT upsert, DELETE), `/api/scenes/[id]/title` (POST).

### Revised plan of attack

Replaces the plan in the TL;DR.

1. **Storage layer.** `lib/db.ts` (singleton on `globalThis`, WAL, `user_version` migrations), the schema above, Route Handlers. The database lives outside the checkout, with a pre-migration snapshot and a version guard (council decision, Q3). Raise the Node requirement to ≥ 22.16 (`node:sqlite` `backup()`). Bind `next dev` to `127.0.0.1` and update the README's privacy section and `architecture.md`, since scenes are now kept on disk.
2. **Acts.** Create / edit / archive an act, with the first-run "Create your first act" screen. Move language, notes and "Only <language> + English" from the translator's settings sheet to act settings. Move app-wide preferences (voice, Read English, hands-free) into `app_settings`. `/api/translate` and `/api/tts` take the language key instead of the screen slug.
3. **Scenes in the translator.** `/scenes/new?act=` and `/scenes/[id]`. Split your side into lines, save lines as they're locked or committed, group lines into speeches on screen, show times and day separators, rename from the header. Reopening a scene rebuilds the translation context from its last lines. Redirect `/vietglish` and `/hinglish` to `/`.
4. **Scene list.** `/` with act filter chips, date groups, act badges, the collapsible Archived section, row menu (Rename · Move to… · Archive · Delete), the 30-day auto-archive, and **Download backup** in app settings.
5. **Auto-title** with the "after a few lines" rule above.
6. **Later.** Search (FTS5, section F8), Markdown/text export (F7), sync (F6).

**Status (2026-11-29).** Steps 1–5 and search and export from step 6 are built and merged (PRs #13–#17). Sync is not built, by choice. The phone and the laptop already share one history, because both open the one server through Tailscale. Sync only matters if a second server is wanted (two computers each running the app, or a copy in the cloud). Both paths in F6 need a decision from the user first. libSQL embedded replicas mean a Turso account and swapping `node:sqlite` for the async `@libsql/client`. SQLite changesets mean a second server to exchange them with and rules for conflicts. The data model is ready for either: UUIDs, UTC times, `updated_at` and soft archive. The download backup and the Markdown export cover getting data off the machine meanwhile.

### Council decision (2026-11-29, 3 rounds)

The user asked a council of Claude Opus 5.5, GPT-6.2 Sol and Gemini 4 Neon (high effort) to settle the three open questions over three rounds. Round 1 was independent answers, round 2 reviewed the chair's synthesis, and round 3 was a final vote. Where members split, the majority decided. Every blocking issue raised in round 3 is folded in below.

| Member | Round 1 (confidence) | Round 2 | Round 3 |
| --- | --- | --- | --- |
| Claude Opus 5.5 | 8/10 | 7/10 | 8/10, accept with fix |
| GPT-6.2 Sol | 8/10 | 8/10 | 8/10, accept once fixes folded in |
| Gemini 4 Neon | 9/10 | 7/10 | 8/10, accept once fixes folded in |

#### Q1. Archiving: scenes auto-archive after 30 days; acts only by hand

The vote was 2–1. Sol preferred manual only.

- **Sweep.** It lives in `lib/db.ts`'s scene-list function, so both the `/` Server Component and `GET /api/scenes` run it. It is throttled in memory to once a minute, with no cron:
  `UPDATE scenes SET archived_at = now WHERE archived_at IS NULL AND act_id IN (SELECT id FROM acts WHERE archived_at IS NULL) AND max(coalesce(last_line_at, created_at), updated_at) < now − 30 days`.
  - It sets only `archived_at`, never `updated_at`.
  - 30 days is a code constant, not a setting.
- **Effective state.** A scene counts as archived if `scenes.archived_at IS NOT NULL OR acts.archived_at IS NOT NULL`.
  - Archiving an act never touches scene rows.
  - Unarchiving an act shows its scenes again, except those archived on their own (by hand or by the sweep).
  - Unarchiving an act (`PATCH /api/acts/[id]`, or the `lines_ai` trigger) also sets `updated_at = now` on that act's non-archived scenes. Otherwise an act archived for more than 30 days would have its scenes swept straight back.
- **Manual Archive / Unarchive** in the ••• menus.
  - Unarchive on a scene clears its `archived_at` and bumps its `updated_at`.
  - For a scene whose act is archived, the menu shows **Unarchive act** instead, so the action is never a silent no-op.
- **Triggers** (schema above).
  - A new line clears `archived_at` on the scene and its act, and sets the scene's `updated_at`.
  - Deleting a line recomputes the scene's `last_line_at` and the act's `last_activity_at`.
- **`/` layout.** Active scenes come first, then a collapsible **Archived (n)** section: collapsed by default, its open state remembered per browser, captioned "Inactive scenes move here after 30 days". Archived acts sit behind an **Archived** chip.
- **Empty states.**
  - The first-run screen ("Create your first act") appears only when there are **zero acts**, archived ones included.
  - With at least one active act and no active scenes: an empty list with **New scene**, plus "n archived below" when n > 0.
  - With acts that are all archived: offer **New act** (and the Archived controls) instead of New scene.
- **Not built:** a configurable threshold, pin / keep-active, notifications, auto-archiving acts, any auto-deletion.

#### Q2. Moving a scene: only to an active act with the same language

The vote was unanimous.

- **Who can move.** Only active scenes, and only to a *different*, non-archived act with the same language. **Move to…** appears only when such an act exists.
- **`PATCH /api/scenes/[id] {actId}`.**
  - Runs in `BEGIN IMMEDIATE`. Moving to the same act is a no-op.
  - Re-checks the destination is active, the language matches and the scene is active.
  - Updates `act_id` and `updated_at`.
  - Recomputes `last_activity_at` for both acts as `MAX(last_line_at)` of their scenes (NULL if empty). Scene DELETE uses the same helper.
- **What the scene keeps.** Its language, notes, speakers and lines. Future translations use the destination act's notes.
- **Language lock.** An act's language is locked while it has *any* scene, archived ones included.
- **Not built:** cross-language moves, moving archived scenes, bulk moves, moving lines, re-translating after a move.

#### Q3. Backup, export and search: a download plus a pre-migration snapshot; export and search later

Export and search were unanimous. Backup took the majority on each part. Opus wanted automatic snapshots only; Sol wanted the download only. All three found a daily snapshot unreliable: the database is opened once and stays open, so "first open of the day" fires once in total.

- **Database location.** Not `data/` inside a checkout, where each worktree would get its own history and lose it when the worktree is removed.
  - Default path: `$XDG_DATA_HOME/vietglish/vietglish.db`, falling back to `os.homedir()/.local/share/vietglish`.
  - The directory is `0700` and the files `0600`. `DATABASE_PATH` overrides the path.
  - On open, the app refuses to start, with a clear error, if `user_version` is newer than the code's newest migration.
  - The README tells dev servers for branches and worktrees to set their own `DATABASE_PATH`.
- **Pre-migration snapshot.** Taken only when `user_version > 0` and migrations are pending.
  - A synchronous `VACUUM INTO` writes a unique `.tmp` in `<dir>/backups/`, which is then set to `chmod 0600` and renamed to `pre-v<N>-<date>.db`.
  - No rotation, since migrations are rare.
- **Download backup.** One row in the existing app-settings sheet, linking `GET /api/backup`.
  - It runs the async `node:sqlite` `backup()` into a unique file inside the `0700` data directory, reads it into a buffer, deletes the file, then responds.
  - The response is an attachment named `vietglish-YYYY-MM-DD.db` with `Cache-Control: no-store`.
  - Buffering avoids deleting the file before a stream is read. The database is small, so buffering costs nothing.
  - Needs Node ≥ 22.16 ([Node docs](https://nodejs.org/docs/latest-v22.x/api/sqlite.html#sqlitebackupsource-destination-options)).
- **README restore note.**
  1. Stop every process using the database.
  2. Replace the `.db`.
  3. Delete stale `-wal` / `-shm` files.
  4. Copy `voiceprints.json` separately; it stays in `data/` for now.
- **Not built:** daily or scheduled snapshots, rotation, a restore UI, Markdown/text export, FTS5 search, cloud backup, moving voiceprints.

## TL;DR

*Written before the decisions above. Where they differ, the decisions win: the name is Act / Scene / Speech / Line, and the plan of attack is the revised one.*

| Decision | Recommendation | Why, in one line |
| --- | --- | --- |
| Name | **Circle** (people-first), or **Space** as the neutral fallback. Call the items **conversations**, not chats. | The main container-level setting is "Who am I talking to?". "Project" reads as work, and Phrasebook and Room already mean other things in translator apps. |
| Driver | **`node:sqlite`** (built in), raw SQL behind a small `lib/db.ts` | No native addon, no new dependency, and Next's own docs name it. It is a release candidate in Node 26. |
| ORM | None for v1. **Drizzle** (`drizzle-orm/node-sqlite`) is the upgrade path. | 4 tables. Typed helpers by hand are less to learn than an ORM, and the repo already avoids SDKs where it can (no ElevenLabs package). |
| File | `data/vietglish.db` (already git-ignored), WAL mode, `DATABASE_PATH` override | `data/` already holds `voiceprints.json`. |
| Times | INTEGER **Unix milliseconds, UTC**. Format on the client in the phone's time zone. | Matches `Date.now()`, sorts as numbers, no time-zone parsing. The phone may be in Vietnam while the server isn't. |
| Writes | **Route Handlers** (`/api/spaces`, `/api/chats`, `/api/chats/:id/messages`). Reads in Server Components after `await connection()`. | Matches the existing `/api/*` pattern. Server Actions run one at a time per client and check `Origin` against the host, which is untested behind Tailscale Serve. |
| Title model | **`claude-haiku-5-5`**, $0.10 / $0.50 per MTok, `thinking: {type:"disabled"}`, `effort: "low"`, `max_tokens: 24` | The cheapest current model. A title costs about $0.00002. |
| Title rule | Generate once after the first saved message. Never overwrite a title the user set (`title_source = 'user'`). Don't let titling move the chat in the list. | Same pattern as LibreChat (`titleSetByUser`, `preserveUpdatedAt`). |

### Plan of attack

1. **Phase 0, decisions (user).** Pick the name, the navigation shape (two levels or three, section 4) and the questions in section 6. About an hour of reading and deciding.
2. **Phase 1, storage only, no visible change.** Add `lib/db.ts` (singleton, pragmas, migrations keyed on `PRAGMA user_version`), the schema in section 2, and Route Handlers. Seed one container per entry in `LANGUAGES`, copying each screen's `<slug>.notes` (the browser posts its `localStorage` once). Have the current screens save finished turns to a conversation, created when its first turn is saved. Update the README's privacy paragraph, which says conversations are never saved.
3. **Phase 2, containers and routes.** Add `/` (conversation list), `/s/[id]` (container: settings plus its conversations), `/c/[id]` and `/c/new?space=` (the translator). Redirect `/vietglish` and `/hinglish` to their seeded containers. Move settings as in section 5. Replace `LanguageMenu` with a back button, the title and the container badge.
4. **Phase 3, history UX.** Date-grouped list with badges, a timestamp on each bubble and day separators, rename, archive and delete. Reopening a conversation rebuilds the translation context (the last 8 turns) from the database.
5. **Phase 4, auto-title.** Add `POST /api/chats/:id/title` with Haiku 5.5, a guarded update and a placeholder fallback.
6. **Later.** Full-text search (FTS5), export and backup, retention, sync (section 6).

---

## A. SQLite in this stack

### A1. The drivers compared

| | `node:sqlite` | `better-sqlite3` | `@libsql/client` |
| --- | --- | --- | --- |
| What it is | Built into Node. Synchronous: "All APIs exposed by this class execute synchronously" ([Node docs](https://nodejs.org/api/sqlite.html)) | Native addon, synchronous. "Prebuilt binaries are available for major platforms/architectures" ([README](https://github.com/WiseLibs/better-sqlite3/blob/master/README.md)) | Async: "Each method listed below returns a `Promise<ResultSet>`" ([Turso reference](https://docs.turso.tech/sdk/ts/reference)) |
| Status | **Stability 1.2, Release candidate** in the v26 docs (v26.13.1). History: "v25.7.0, SQLite is now a release candidate"; no longer behind `--experimental-sqlite` since v23.4.0 / v22.13.0 ([Node docs](https://nodejs.org/api/sqlite.html)). Node's `main` branch already marks it "Stability: 2 - Stable" ([doc source](https://github.com/nodejs/node/blob/main/doc/api/sqlite.md)). Loading it on v26.12.0 printed no warning (tested). | Mature, widely used. Calls itself "the fastest and simplest library for SQLite in Node.js" ([README](https://github.com/WiseLibs/better-sqlite3/blob/master/README.md)) | Turso's client |
| Next.js | Nothing to configure: a `node:` built-in, which Next's docs use as their example of a synchronous database driver ([`io`](https://nextjs.org/docs/app/api-reference/functions/io), [Caching](https://nextjs.org/docs/app/getting-started/caching)) | On Next's automatic external-packages list, so `serverExternalPackages` isn't needed (checked in the installed `server-external-packages.jsonc`) | Also on that list |
| Extra | `Session` / `applyChangeset` (SQLite's session extension) and `backup()` are exported (checked locally) | — | Local `file:` URLs, and **embedded replicas**: "reads are local and writes are sent to the cloud primary" with `syncUrl` ([Turso reference](https://docs.turso.tech/sdk/ts/reference)) |
| Fit here | **Best.** Zero dependencies, synchronous like the rest of the server code (`voiceprints.ts` uses `fs.*Sync`) | Fine, but a second native module for no gain over the built-in | Only worth it to sync with Turso later |

Settings in `node:sqlite` that matter here, all from the [Node docs](https://nodejs.org/api/sqlite.html):
- `enableForeignKeyConstraints` defaults to **`true`**. Locally, `PRAGMA foreign_keys` returns 1 on a fresh connection. Plain SQLite has them **off** by default (next section), so set the pragma anyway in case the driver ever changes.
- `timeout`, the busy timeout, defaults to **`0`**. Set it to about 5000 ms, so a second connection (a migration script, the `sqlite3` CLI) waits instead of failing.
- `defensive` defaults to `true` (since v25.5.0 / v24.14.0).
- On `main`, "`DatabaseSync` is a deprecated alias for `Database`" ([doc source](https://github.com/nodejs/node/blob/main/doc/api/sqlite.md)). On v26.12.0 both exist and are the same class (tested). The installed `@types/node` 22.20.7 only types `DatabaseSync`, so **use `DatabaseSync` for now** and rename later.
- **Engines:** the README says "Node 20 or newer". `node:sqlite` needs **≥ 22.13** unflagged. Raise the requirement.

### A2. ORMs and query builders

| | What the docs say | Verdict |
| --- | --- | --- |
| **Drizzle** | "Drizzle has native support for SQLite connections with the `libsql`, `node:sqlite` and `better-sqlite3` drivers", via `drizzle-orm/node-sqlite` ([docs](https://orm.drizzle.team/docs/get-started-sqlite)). Migrations: `drizzle-kit push` ("the best approach for rapid prototyping"), `generate` + `migrate` for SQL files, or a runtime `migrate()` ([docs](https://orm.drizzle.team/docs/migrations)). | The upgrade path if the schema grows. Runtime `migrate()` at startup suits a one-machine app. |
| **Kysely** | Core dialects include SQLite. `node:sqlite` only through a community dialect, `kysely-node-native-sqlite`; libSQL through `kysely-libsql` ([dialects](https://kysely.dev/docs/dialects)). | Workable, but it leans on a third-party dialect. |
| **Prisma** | v7 reaches SQLite through driver adapters (`@prisma/adapter-better-sqlite3`, `@prisma/adapter-libsql`), with `schema.prisma`, `prisma.config.ts`, and a client imported from a `generated` folder ([docs](https://www.prisma.io/docs/orm/overview/databases/sqlite)). | Too much (code generation, adapter, config) for four tables. |

**Recommendation:** raw SQL with `node:sqlite`, wrapped in typed functions in `lib/db.ts`. Hand-written SQL also makes the triggers, `STRICT`, partial indexes and FTS5 below straightforward.

### A3. One connection across hot reloads

Next's dev server re-evaluates modules on change, so a module-level `new DatabaseSync()` opens a new connection on every edit. Prisma documents the fix for its client: "Next.js's hot-reloading feature reloads modules frequently", so cache the instance on the global object outside production ([Prisma, Next.js help](https://www.prisma.io/docs/orm/more/help-and-troubleshooting/nextjs-help)). The same applies here:

```ts
// lib/db.ts (server-only)
import "server-only";
import { DatabaseSync } from "node:sqlite";

const g = globalThis as unknown as { __db?: DatabaseSync };
export function db() {
  if (!g.__db) {
    const d = new DatabaseSync(process.env.DATABASE_PATH ?? "data/vietglish.db", { timeout: 5000 });
    d.exec("PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA foreign_keys=ON;");
    migrate(d);                    // see A5
    d.exec("PRAGMA optimize=0x10002;");
    g.__db = d;                    // keep it in production too: one process, one user
  }
  return g.__db;
}
```

Create the `data/` directory before opening (as `saveStore` in `lib/voiceprints.ts` already does) and give the file mode 600, as `voiceprints.json` has. Don't use the `instrumentation.ts` `register()` hook (called "**once** when a new Next.js server instance is initiated", [Instrumentation](https://nextjs.org/docs/app/guides/instrumentation)) unless startup must fail on a bad migration. Opening on first use also works from scripts.

### A4. WAL, pragmas and the file

- `PRAGMA journal_mode=WAL` "is persistent". In WAL, "readers do not block writers and a writer does not block readers", but "there can only be one writer at a time". The `-wal` and `-shm` files sit next to the database, and WAL "does not work over a network filesystem" ([WAL](https://www.sqlite.org/wal.html)).
- `synchronous=NORMAL`: "WAL mode is safe from corruption with synchronous=NORMAL" and it "provides the best balance between performance and safety for most applications running in WAL mode". The cost: a commit "might roll back following a power loss" ([pragma](https://www.sqlite.org/pragma.html)). Losing the last bubble on a power cut is acceptable here.
- `PRAGMA optimize`: long-lived connections should run `PRAGMA optimize=0x10002` when opened, `PRAGMA optimize` periodically, and always after a schema change ([pragma](https://www.sqlite.org/pragma.html)).
- **Location:** `data/vietglish.db`. `data/` is already in `.gitignore` ("saved voiceprints"), so nothing changes there. Mention the `-wal`/`-shm` files in docs: **never copy the `.db` file alone while the server runs**. "If a database file is separated from its WAL file, then transactions that were previously committed to the database might be lost" ([WAL](https://www.sqlite.org/wal.html)). Back up as in section 6.

### A5. Migrations

There is one database file on one machine and no deploy pipeline, so run migrations in-process when the database opens:

- `PRAGMA user_version` is "an integer that is available to applications to use however they want. SQLite makes no use of the user-version itself" ([pragma](https://www.sqlite.org/pragma.html)). Keep an array of SQL strings in `lib/db.ts`. On open, run every entry past `user_version` inside one `BEGIN IMMEDIATE … COMMIT`, then set `user_version`. Don't touch `schema_version`: "Misuse of this pragma can result in database corruption" ([pragma](https://www.sqlite.org/pragma.html)).
- Never edit a migration that has shipped; append a new one. SQLite's `ALTER TABLE` is limited, so for big changes create a new table, copy the rows and rename it.
- If you adopt Drizzle, its runtime `migrate()` does the same job ([docs](https://orm.drizzle.team/docs/migrations)).

### A6. Server Actions or Route Handlers

- Server Actions are POSTs, and "Next.js dispatches Server Actions one at a time per client… do not rely on `Promise.all` to parallelize Server Actions", with a Route Handler suggested for parallel work ([Server Actions guide](https://nextjs.org/docs/app/guides/server-actions)). The translator saves several bubbles at once while translations stream in parallel, so it needs Route Handlers.
- Server Actions also "compare the host in a request's `Origin` header against the app's own host, taken from `x-forwarded-host` or `host`, and reject the action when the two differ", fixed with `experimental.serverActions.allowedOrigins` ([serverActions config](https://nextjs.org/docs/app/api-reference/config/next-config-js/serverActions)). Tailscale Serve proxies to `http://127.0.0.1:3000` ([Tailscale KB](https://tailscale.com/kb/1312/serve)), but its docs don't say what `Host` / `X-Forwarded-Host` it sends. **Unverified** whether actions would pass without `allowedOrigins: ["*.ts.net"]`.
- Server Functions "are reachable via direct POST requests… Always verify authentication" ([Mutating data](https://nextjs.org/docs/app/getting-started/mutating-data)). That applies equally to Route Handlers. This app has no auth, so binding to localhost matters more once history is on disk (section 6).
- **Reads in Server Components:** synchronous database calls count as "predictable", so a page can be prerendered with the data frozen. "If you need per-request data from a synchronous source, call `connection()` before the query" ([Caching](https://nextjs.org/docs/app/getting-started/caching), [`connection`](https://nextjs.org/docs/app/api-reference/functions/connection)).

**Recommendation:** Route Handlers for every write, the same as today's four routes (JSON errors, `runtime = "nodejs"`, `dynamic = "force-dynamic"`). Server Components with `await connection()` for the list pages, with `router.refresh()` after a write. Server Actions can come later for simple forms, after testing them through Tailscale.

### A7. What `sherpa-onnx-node` already shows

`next.config.ts` has `serverExternalPackages: ["sherpa-onnx-node"]`, commented "Native addon… load it from node_modules as is". `next.config.ts` itself needs no change for `node:sqlite`. `better-sqlite3` or `@libsql/client` wouldn't need an entry either, because Next externalizes them automatically ([serverExternalPackages](https://nextjs.org/docs/app/api-reference/config/next-config-js/serverExternalPackages) and its bundled list). `lib/voiceprints.ts` also sets the storage precedent: a path from `process.cwd()` with an environment override (`VOICEPRINT_STORE`), an atomic write, and mode 600. Do the same with `DATABASE_PATH`.

---

## B. Data model

### B1. Schema (tested)

Tested on Node v26.12.0 / SQLite 3.54.0 with `node:sqlite`: inserts, triggers, cascade, the guarded title update and the query plan all behaved as described. Names use `space`, to be renamed once the name is chosen.

```sql
CREATE TABLE spaces (
  id               TEXT PRIMARY KEY,                -- crypto.randomUUID()
  name             TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
  language         TEXT NOT NULL,                   -- key into lib/languages.ts ('vi', 'hi')
  color            TEXT NOT NULL,                   -- palette token, not a hex value
  emoji            TEXT,                            -- optional badge
  notes            TEXT NOT NULL DEFAULT '',        -- "Who am I talking to?"
  settings         TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(settings)),  -- onlyTwo, voice override…
  sort_order       INTEGER,
  created_at       INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER)),
  updated_at       INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER)),
  last_activity_at INTEGER,                         -- newest message in any of its chats
  archived_at      INTEGER
) STRICT;

CREATE TABLE chats (
  id              TEXT PRIMARY KEY,
  space_id        TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  language        TEXT NOT NULL,                    -- snapshot of spaces.language when created
  title           TEXT,
  title_source    TEXT NOT NULL DEFAULT 'none' CHECK (title_source IN ('none','auto','user')),
  title_attempts  INTEGER NOT NULL DEFAULT 0,
  notes           TEXT,                             -- optional extra context for this chat only
  speakers        TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(speakers)),  -- Speaker n -> name/personId
  created_at      INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER)),
  updated_at      INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER)),
  last_message_at INTEGER,
  message_count   INTEGER NOT NULL DEFAULT 0,
  pinned_at       INTEGER,
  archived_at     INTEGER
) STRICT;
CREATE INDEX chats_by_activity ON chats (archived_at, coalesce(last_message_at, created_at) DESC);
CREATE INDEX chats_by_space    ON chats (space_id, coalesce(last_message_at, created_at) DESC);

CREATE TABLE messages (
  id           TEXT PRIMARY KEY,                    -- made in the browser: idempotent upserts
  chat_id      TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
  seq          INTEGER NOT NULL,                    -- bubble order on screen
  who          TEXT NOT NULL CHECK (who IN ('me','them')),
  speaker_name TEXT,                                -- label as shown ("Cô Lan", "Speaker 2")
  person_id    TEXT,                                -- saved voice, if recognised
  source_lang  TEXT NOT NULL,
  source_text  TEXT NOT NULL,
  translation  TEXT,
  status       TEXT NOT NULL DEFAULT 'done' CHECK (status IN ('done','error')),
  created_at   INTEGER NOT NULL,                    -- when it was heard (browser clock)
  updated_at   INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER)),
  UNIQUE (chat_id, seq)                             -- also serves as the chat_id index
) STRICT;

CREATE TABLE app_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL CHECK (json_valid(value))) STRICT;

-- Denormalised activity, kept right whichever code path inserts.
CREATE TRIGGER messages_ai AFTER INSERT ON messages BEGIN
  UPDATE chats  SET last_message_at = max(coalesce(last_message_at, 0), NEW.created_at),
                    message_count   = message_count + 1
   WHERE id = NEW.chat_id;
  UPDATE spaces SET last_activity_at = max(coalesce(last_activity_at, 0), NEW.created_at)
   WHERE id = (SELECT space_id FROM chats WHERE id = NEW.chat_id);
END;
CREATE TRIGGER messages_ad AFTER DELETE ON messages BEGIN
  UPDATE chats SET message_count = message_count - 1 WHERE id = OLD.chat_id;
END;
```

How it maps to today's code: `Turn` in `app/translator.tsx` becomes a `messages` row. `who`, `source`, `translation`, `status` and the speaker label carry over. `draft`, `pending` and live text are screen-only and aren't stored. The `speakers` state (`Record<string, Speaker>`, keyed by `${session}:${scribe id}` with a per-page-load prefix) only means anything during one session, so store the resolved `speaker_name` and `person_id` on each message, plus the `speakers` JSON on the chat so names survive a reopen.

### B2. Choices, with the SQLite facts behind them

- **`STRICT` tables.** Columns must be INT, INTEGER, REAL, TEXT, BLOB or ANY. A value that "cannot be losslessly converted" raises `SQLITE_CONSTRAINT_DATATYPE`. Requires 3.37.0+, and older SQLite versions can't open the file ([STRICT](https://www.sqlite.org/stricttables.html)). Not a concern with a bundled 3.54.0. Note that STRICT coerces lossless values: the integer `5` was stored as text `'5'` in a TEXT column (tested).
- **Timestamps as INTEGER Unix ms (UTC).** "SQLite does not have a dedicated date/time datatype". Dates can be stored as ISO-8601 TEXT, Julian REAL or Unix INTEGER, and `'now'` uses UTC ([date functions](https://www.sqlite.org/lang_datefunc.html)). Unix ms equals `Date.now()`, compares as a number, and converts in SQL with `datetime(x/1000,'unixepoch')`. `unixepoch('subsec')` gives millisecond precision ([date functions](https://www.sqlite.org/lang_datefunc.html)). The version that added `subsec` is **unverified** here; it works on 3.54.0. ISO text would read better in the `sqlite3` CLI, its only advantage. Don't use SQLite's `localtime` modifier for display: it uses the **server's** zone, and "if 'localtime' follows a time that is not UTC, then the behavior is undefined" ([date functions](https://www.sqlite.org/lang_datefunc.html)).
- **Local display.** Format in the browser. Next's guide: "`toLocaleDateString()` and `Intl.DateTimeFormat` on the server use the server's settings, which may not match the user's", which causes a hydration mismatch ([Preventing flash before hydration](https://nextjs.org/docs/app/guides/preventing-flash-before-hydration)). This matters in practice: the phone may be in Hanoi (UTC+7) while the server is at home. Send numbers to the client and format them there (`Intl.DateTimeFormat`, `Intl.RelativeTimeFormat`).
- **Foreign keys and cascade.** "Foreign key constraints are disabled by default… so must be enabled separately for each database connection". `ON DELETE CASCADE` deletes "each row in the child table that was associated with the deleted parent row". "An index should be created on the child key columns" ([foreign keys](https://www.sqlite.org/foreignkeys.html)). The child keys here are covered by `UNIQUE(chat_id, seq)` and `chats_by_space`. Deleting a space removed its chats and messages (tested).
- **`updated_at`: maintained in app code, plus triggers for denormalised fields.** All writes go through `lib/db.ts`, so set `updated_at` in each `UPDATE`. Use triggers only for `last_message_at`, `message_count` and `last_activity_at`, which must stay right whatever path inserts. An `AFTER UPDATE` trigger that set `updated_at` would update its own table. `UPDATE OF col-list` limits when a trigger fires ([CREATE TRIGGER](https://www.sqlite.org/lang_createtrigger.html)). Recursive triggers "initially turned OFF by default" ([pragma](https://www.sqlite.org/pragma.html)), and `PRAGMA recursive_triggers` is 0 on this build (tested). Keeping it in app code avoids that subtlety.
- **Two clocks per chat.** `updated_at` changes on rename, move or settings. `last_message_at` is activity, and **the list sorts by activity**. LibreChat saves generated titles with `preserveUpdatedAt: true`, so titling never reorders the list ([source](https://github.com/danny-avila/LibreChat/blob/4700c44eb77c142b4f9f8b87476924f22890eb39/packages/api/src/conversations/title.ts)).
- **Archive or delete.** `archived_at` hides a chat or space and can be undone. Delete is a hard `DELETE` that cascades. Otter warns that deleting a folder deletes its conversations ([Otter folders](https://help.otter.ai/hc/en-us/articles/360047740154-Organize-your-conversations-in-folders)); copy that warning. ChatGPT also offers both ([Deleting and archiving chats](https://help.openai.com/en/articles/8809935-how-to-delete-and-archive-chats-in-chatgpt), title seen only in search results, article body **unverified**).
- **List query and index.** `WHERE archived_at IS NULL ORDER BY coalesce(last_message_at, created_at) DESC LIMIT 50` uses `chats_by_activity`. `EXPLAIN QUERY PLAN` showed `SEARCH c USING INDEX chats_by_activity (archived_at=?)` (tested). Pinned chats can go first by sorting on `pinned_at IS NULL`.
- **IDs.** Browser-made UUIDs (`crypto.randomUUID()`) let the translator `PUT /api/chats/:id/messages/:mid` repeatedly. A bubble is re-saved whenever it's retranslated or relabelled after its commit (both happen in `onCommitted` and the voice check), and globally unique IDs make any later sync easier.
- **When a chat row is created.** On the first saved message, not on "New conversation", so abandoned starts don't fill the list. Vercel's chatbot does the same: it saves the chat with `title: "New chat"` when the first user message arrives and starts titling in parallel ([route.ts](https://github.com/vercel/ai-chatbot/blob/a8989b522fa3672a2ae52f053105e40993b36ca1/app/(chat)/api/chat/route.ts)).
- **`language` is snapshotted on the chat.** If a space's language could change later, old chats would otherwise be read with the wrong prompt. Simplest rule: lock a space's language once it has a chat.

### B3. Routes

`/api/translate` and `/api/tts` take `lang` as a screen slug (`"vietglish"`). Pass the language key (`"vi"`) instead, or the space id with the server looking up the language and notes. The second keeps notes off the client, but it couples translation to the database. The language key is the smaller change.

| Route | Methods | Notes |
| --- | --- | --- |
| `/api/spaces` | GET, POST | List and create |
| `/api/spaces/[id]` | PATCH, DELETE | Rename, colour, notes, settings, archive. DELETE cascades. |
| `/api/chats` | GET `?space=&q=&before=` | Paged list, newest activity first |
| `/api/chats/[id]` | GET, PATCH, DELETE | GET returns the messages. PATCH covers title (sets `title_source='user'`), move, archive, speakers. |
| `/api/chats/[id]/messages/[mid]` | PUT | Upsert. Creates the chat if needed (body carries `spaceId`). |
| `/api/chats/[id]/title` | POST | Auto-title (section C) |

---

## C. Auto-titling

### C1. The cheapest model

| Model | ID | Input / output per MTok | Source |
| --- | --- | --- | --- |
| **Claude Haiku 5.5** | `claude-haiku-5-5` | **$0.10 / $0.50** (prompts ≤ 100k tokens; $0.50 / $2.50 above) | [Pricing](https://platform.claude.com/docs/en/about-claude/pricing) |
| Claude Haiku 4.5 | `claude-haiku-4-5` | $1 / $5 | [Pricing](https://platform.claude.com/docs/en/about-claude/pricing) |
| Claude Sonnet 5.5 | `claude-sonnet-5-5` | $2 / $10 | [Pricing](https://platform.claude.com/docs/en/about-claude/pricing) |
| Claude Opus 5.5 (app default for translation) | `claude-opus-5-5` | $4 / $20 | [Pricing](https://platform.claude.com/docs/en/about-claude/pricing) |

The models overview describes Haiku 5.5 as "for high-volume, latency-sensitive tasks such as classification, extraction, and routing", with comparative latency "Fastest", adaptive thinking, and **default effort `medium`** ([Models overview](https://platform.claude.com/docs/en/about-claude/models/overview)). The app translates with `ANTHROPIC_MODEL`, default `claude-opus-5-5` (`app/api/translate/route.ts`), with `effort: low`. The `FALLBACKS` regex already leaves Haiku out, because it doesn't support server-side fallback.

Request rules that apply to Haiku 5.5:
- Thinking is on by default. It "accepts `thinking: {type: "disabled"}` at effort `high` or below" ([Thinking](https://platform.claude.com/docs/en/build-with-claude/thinking)). Thinking tokens "are billed as output tokens… and they count toward `max_tokens`" ([Thinking](https://platform.claude.com/docs/en/build-with-claude/thinking)). **Disable thinking**, so a small `max_tokens` can't be used up by reasoning.
- Non-default `temperature` / `top_p` / `top_k` "return a 400 error on every request" on Haiku 5.5 ([Thinking](https://platform.claude.com/docs/en/build-with-claude/thinking)). Send none of them.
- No assistant prefill on the current models (Claude API skill reference, not re-fetched; **unverified** against the live docs page). Steer the format from the system prompt.
- **Cost:** about 150 input tokens and 10 output tokens is roughly $0.000015 + $0.000005, about **$0.00002 per title**.

### C2. How other chat apps generate titles

| App (commit read) | When | Input | Prompt (abridged) | Limits and fallbacks | Manual rename |
| --- | --- | --- | --- | --- | --- |
| **Vercel ai-chatbot** ([a8989b5](https://github.com/vercel/ai-chatbot/tree/a8989b522fa3672a2ae52f053105e40993b36ca1), 2026-11-03) | First user message of a new chat, **in parallel** with the reply. Title is streamed back as `data-chat-title` ([route.ts](https://github.com/vercel/ai-chatbot/blob/a8989b522fa3672a2ae52f053105e40993b36ca1/app/(chat)/api/chat/route.ts)) | User message only, cut to 2,000 characters ([generate-title.ts](https://github.com/vercel/ai-chatbot/blob/a8989b522fa3672a2ae52f053105e40993b36ca1/lib/ai/generate-title.ts)) | "Generate a short chat title (2-5 words) summarizing the user's message. Output ONLY the title text…", with examples including `"hi" → New Conversation`. "Never output hashtags, prefixes like "Title:", or quotes." ([prompts.ts](https://github.com/vercel/ai-chatbot/blob/a8989b522fa3672a2ae52f053105e40993b36ca1/lib/ai/prompts.ts)) | Strips leading `#*"` and spaces and trailing quotes. Placeholder `"New chat"`. A separate cheap "title model" ([models.ts](https://github.com/vercel/ai-chatbot/blob/a8989b522fa3672a2ae52f053105e40993b36ca1/lib/ai/models.ts)) | — |
| **Open WebUI** ([926f826](https://github.com/open-webui/open-webui/tree/926f826eaef6179c092a936eede6c7363e425975), 2026-11-25) | Task endpoint `/title/completions`, on by default (`ENABLE_TITLE_GENERATION=True`) | Last two messages: `{{MESSAGES:END:2}}` | "Generate a concise title… Keep it short: 2-4 words is best. Do not use emojis, quotation marks, or special formatting. Write the title in the chat's primary language… JSON format: `{ "title": "…" }`" ([config.py](https://github.com/open-webui/open-webui/blob/926f826eaef6179c092a936eede6c7363e425975/backend/open_webui/config.py)) | Can use a separate `TASK_MODEL` ([config.py](https://github.com/open-webui/open-webui/blob/926f826eaef6179c092a936eede6c7363e425975/backend/open_webui/config.py)) | — |
| **LibreChat** ([4700c44](https://github.com/danny-avila/LibreChat/tree/4700c44eb77c142b4f9f8b87476924f22890eb39), 2026-11-20) | First exchange. An `immediate` mode titles in parallel and saves once the conversation row exists. 45 s timeout ([title.js](https://github.com/danny-avila/LibreChat/blob/4700c44eb77c142b4f9f8b87476924f22890eb39/api/server/services/Endpoints/agents/title.js)) | `User: {input}\nAI: {output}` | Default asks for "A concise title in the detected language (5 words or less, no punctuation or quotation)" ([docs](https://www.librechat.ai/docs/configuration/librechat_yaml/object_structure/custom_endpoint)) | Removes `<think>` blocks, collapses whitespace, caps at 200 code points with `...`, falls back to `'Untitled Conversation'` ([sanitizeTitle.ts](https://github.com/danny-avila/LibreChat/blob/4700c44eb77c142b4f9f8b87476924f22890eb39/packages/api/src/utils/sanitizeTitle.ts)). `titleModel` defaults to the chat's model ([docs](https://www.librechat.ai/docs/configuration/librechat_yaml/object_structure/custom_endpoint)) | "Explicit renames own persisted titles": only writes if `!titleSetByUser` and the title is empty or `'New Chat'`. Saves with `preserveUpdatedAt: true`. A stopped or superseded turn discards its title ([title.ts](https://github.com/danny-avila/LibreChat/blob/4700c44eb77c142b4f9f8b87476924f22890eb39/packages/api/src/conversations/title.ts)) |
| **ChatGPT / Claude** | — | — | Not documented in first-party help. ChatGPT's help shows a ••• menu with **Rename** ([locked chats](https://help.openai.com/en/articles/20001411-using-locked-chats-in-chatgpt), from search results; **unverified** in detail) | — | — |

### C3. Recommendation for this app

- **Trigger:** after the **first message is saved** (the user's ask), from the browser: `POST /api/chats/:id/title`, fire and forget. The server titles if `title_source = 'none'` and `title_attempts < 2`.
- **Input:** the **English side** of the first 1–3 bubbles (their translation; your own source text), up to about 600 characters, so the title is English whatever the language. Leave out space notes and names, so the title describes the topic and doesn't repeat "Cô Lan".
- **Weak first message:** a conversation often opens with "Xin chào" → "Hello". The model returns `Untitled`, the chat keeps its placeholder, and **one** retry runs once the chat has about 4 messages (`title_attempts`). This goes slightly beyond "after the first message"; confirm it with the user (section 6).
- **Never overwrite a rename:** `UPDATE chats SET title=?, title_source='auto' WHERE id=? AND title_source <> 'user'` (tested: a late auto title after a rename changed 0 rows). Don't touch `last_message_at` or `updated_at`.
- **Placeholder** until titled: the first English line, truncated (for example "Have you eaten yet?"). Only show "New conversation" when there's nothing yet.
- **Request:**

```ts
const res = await client.messages.create({
  model: process.env.ANTHROPIC_TITLE_MODEL || "claude-haiku-5-5",
  max_tokens: 24,
  thinking: { type: "disabled" },
  output_config: { effort: "low" },
  system:
    "You name saved conversations in a live interpreter app. Reply with only a title of 2 to 5 words " +
    "that says what the conversation is about, in English, in sentence case. No quotes, no emoji, " +
    "no ending punctuation, and don't say it is a conversation or a translation. " +
    "If there isn't enough to go on (only greetings or filler), reply with exactly: Untitled",
  messages: [{ role: "user", content: `<conversation>\n${lines}\n</conversation>` }],
});
```

- **Clean-up:** check `stop_reason`. On `refusal` (Haiku has no server-side fallback) or an error, keep the placeholder. Strip quotes, `#*` and a `Title:` prefix, collapse whitespace, drop trailing punctuation, and cap at 60 code points (LibreChat caps at 200, which is too long for a phone row). Treat `Untitled` or an empty result as a miss.

---

## D. UX patterns

### D1. Navigation on the phone

The user described three levels: containers → conversations → conversation. I recommend **two levels plus a filter**:

| Screen | Content | Primary action |
| --- | --- | --- |
| `/` **Conversations** | Every conversation, newest activity first, grouped by date. A row of container chips at the top filters the list (All · 🇻🇳 Lan's family · Hindi in-laws · ＋). | **New conversation** (bottom, thumb reach). With more than one container, a sheet asks which one, defaulting to the last used. |
| `/s/[id]` **Container** | Its settings (section E) plus its conversations. Reached from a chip's menu or a long-press. | New conversation here |
| `/c/[id]` **Conversation** | Today's translator, with a header of back, title (tap to rename) and container badge | Start translating / talk |

The reasoning: the chat list has to show which container each row belongs to (requirement 3), which only matters when rows from several containers are mixed. Most visits mean "carry on or start a conversation", so landing on the combined list saves a tap. Apple's guidance supports drilling down with lists: "many apps use lists to express an overall information hierarchy and help people navigate it", and "a table that helps people navigate through a hierarchy persistently highlights the selected row" ([HIG: Lists and tables](https://developer.apple.com/design/human-interface-guidelines/lists-and-tables)). A tab bar is "to support navigation, not to provide actions" and is best with few tabs ([HIG: Tab bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars)). With only one real destination (Conversations), skip the tab bar. If the user prefers the three levels they described, the routes stay the same and `/` becomes the container list.

### D2. Conversation list rows

- **Anatomy:** a leading badge (the container's emoji in a circle of its colour), a one-line **title**, a second line with the container name · the last line's English, and a trailing **time** ("14:05", "Yesterday", "Mon", "12 Nov", "2025"). Apple: "Keep item text succinct so row content is comfortable to read", and you might "display a small image in the leading end of a row, followed by a brief explanatory label" ([HIG: Lists and tables](https://developer.apple.com/design/human-interface-guidelines/lists-and-tables)). Material 3's list item has leading content, a headline, supporting text and trailing content. That comes from Android's Compose `ListItem` reference as summarised in a search; m3.material.io didn't render for fetching, so **unverified** from the M3 page itself.
- **Badge, not colour alone:** "Avoid relying solely on color to differentiate between objects… or communicate essential information" ([HIG: Color](https://developer.apple.com/design/human-interface-guidelines/color)), and "Convey information with more than color alone" ([HIG: Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility)). Colour + emoji + name text covers it. Prefer a **user-chosen emoji plus a language code** ("VI", "HI") over automatic flags: a flag stands for a country, not a language (general i18n practice, **unverified** here). Several containers can share a language anyway.
- **Date groups:** use what open-source chat UIs converged on. Open WebUI: Today, Yesterday, Previous 7 days, Previous 30 days, then month names, then years ([utils](https://github.com/open-webui/open-webui/blob/926f826eaef6179c092a936eede6c7363e425975/src/lib/utils/index.ts)). LibreChat uses the same keys and groups by **`updatedAt`** by default ([convos.ts](https://github.com/danny-avila/LibreChat/blob/4700c44eb77c142b4f9f8b87476924f22890eb39/client/src/utils/convos.ts)). Vercel's chatbot uses Today, Yesterday, Last 7 days, Last 30 days, Older, but groups by **`createdAt`** ([sidebar-history.tsx](https://github.com/vercel/ai-chatbot/blob/a8989b522fa3672a2ae52f053105e40993b36ca1/components/chat/sidebar-history.tsx)). **Group by last activity**, so a conversation picked up again moves to Today.
- **Container rows/chips** show their name, language and last activity ("Lan's family · Vietnamese · 2 days ago"), which covers "show dates on projects".

### D3. Timestamps on bubbles

- Show a **local clock time** quietly in each bubble's head ("14:05", 24h or 12h per locale), plus **day separators** when the date changes ("Today", "Sat 29 Nov"). Show the full date and time in the element's `title` or `aria-label`. Avoid relative times on bubbles ("2 min ago"): they need re-rendering every minute, and the conversation is read live anyway. Relative and short forms suit the list.
- Store `created_at` as **when the sentence was heard** (the browser's `Date.now()` at commit), not the server insert time. Bubbles stay ordered by `seq`, because they're added in heard order even when a voice check is slow (`turnQueue` in `translator.tsx`).
- `translator.tsx` is already a Client Component, so formatting there is safe. Anything Server-rendered (the list page) should format dates in a small client component ([Preventing flash before hydration](https://nextjs.org/docs/app/guides/preventing-flash-before-hydration)).

### D4. Renaming

- **In a conversation:** tap the title in the header for a small dialog with a text field (autofocus, select all), Save and Cancel. Saving sets `title_source='user'`. Clearing the field reverts to auto (`'none'`) and allows a new auto title.
- **In the list:** long-press, or a ••• button on each row (the menu ChatGPT documents, with **Rename** among its options: [locked chats](https://help.openai.com/en/articles/20001411-using-locked-chats-in-chatgpt), **unverified** in detail), with Rename · Move to… · Archive · Delete. Move only to containers with the **same language**.
- The existing `ConfirmButton` / `AlertDialog` pattern already covers confirming deletes.

### D5. From the existing UX notes

From [ux-references.md](ux-references.md): Apple Translate keeps hands-free (Auto Translate) as "a menu option inside the conversation, not a separate screen or setting", and all three reference apps keep the language pair visible at the top. So **Hands-free stays on the translator screen**. The container badge and "Vietnamese ⇄ English" go in the header where `LanguageMenu` is now, so the screen still says which language it's listening for.

---

## E. Settings: where each one goes

Current settings, from `app/translator.tsx`, `docs/configuration.md` and the env table:

| Setting | Today | Recommended level | Why |
| --- | --- | --- | --- |
| Language | One screen per `LANGUAGES` entry (`/[lang]`) | **Container**, required at creation and locked once it has conversations. Snapshot on each conversation. | The defining property of a container. Changing it under existing conversations would misread them. |
| Who am I talking to? (`<slug>.notes`) | Per language screen, `localStorage` | **Container** (`spaces.notes`), plus an optional **per-conversation** extra line ("today: at the doctor's"), joined in `<speaker_notes>` | It's about the relationship, which is what a container stands for. The per-conversation line covers one-off situations without a new container. |
| Only <language> + English (`vietglish.onlyTwo`) | Global, default on | **Container** (`settings.onlyTwo`, default on) | Depends on who's in the room (one family mixes in a third language, another doesn't). It also mentions the container's language by name. |
| Voice for your replies (`vietglish.voice`) | Global | **App**, with an optional container override later | It's your voice. One clone is the normal case. |
| Read English to me (`vietglish.readEnglish`) | Global | **App** | A personal listening preference, not about who you're talking to |
| Hands-free (`vietglish.handsFree`) | Global, switch on the main screen | **App** (remembered), **kept on the translator screen** | Switched mid-conversation (section D5). Could be remembered per container later. |
| Your voice (`me` voiceprint) | `data/voiceprints.json` | **App** | One owner |
| Saved people (voiceprints) | `data/voiceprints.json`, global | **App** library. Later, each container could show "people in this circle" and match them first. | Voices don't change with the container, and someone could be in two |
| Speaker names this session (`speakers`) | Memory, lost on reload | **Conversation** (`chats.speakers` JSON, plus `speaker_name` on each message) | Needed so a reopened conversation still says "Cô Lan" |
| Clear conversation | Action in settings | Becomes **Delete conversation** (and Archive) on the conversation | With history saved, "clear" means delete |
| Container name, colour, emoji | — (the brand was hard-coded in `LANGUAGES`) | **Container** | New |
| `ANTHROPIC_MODEL`, `ANTHROPIC_EFFORT`, `ELEVENLABS_*`, `VOICEPRINT_*`, `DEV_ORIGINS` | `.env.local` | **App / server**, unchanged. Add `ANTHROPIC_TITLE_MODEL` and `DATABASE_PATH`. | Deployment configuration, not user preferences |

Store app-level preferences in `app_settings`, in the database rather than `localStorage`, so they follow the user across browsers (laptop and phone). Keep a `localStorage` read once, to import existing values.

The translator's settings sheet then only needs: this conversation's extra note, the speakers, Read English, and a link to the container's settings. That frees the screen, which was the user's goal.

---

## F. Risks and open questions for the user

1. **Name** (requirement 2). What comparable apps call the container:

   | App | Their word | What it holds | Source |
   | --- | --- | --- | --- |
   | ChatGPT | **Projects** | "keep related chats, files, and instructions together". Optional **icon and colour**. Instructions "override your global custom instructions". | [OpenAI Help](https://help.openai.com/en/articles/10169521-projects-in-chatgpt) |
   | ChatGPT | **Space** (rolling out) | *Not* chats: "a home for your pages, uploaded files, and other work". Projects "remain separate". | [OpenAI Help](https://help.openai.com/en/articles/20001549-getting-started-with-space-in-chatgpt) |
   | Claude | **Projects** | "self-contained workspaces with their own chat histories and knowledge bases" | [Claude Help](https://support.claude.com/en/articles/9517075-what-are-projects) |
   | Perplexity | **Spaces → Projects** | "Today we're rolling out Projects, an evolution of Spaces" (30 July 2026) | [Perplexity blog](https://www.perplexity.ai/hub/blog/spaces-are-now-projects) |
   | Gemini | **Gems** | Not a folder: "customized versions of Gemini" | [Google Help](https://support.google.com/gemini/answer/15236321?hl=en) |
   | Notion | **Teamspaces** | "mini-workspaces within your workspace" (from search results) | [Notion guide](https://www.notion.com/help/guides/teamspaces-give-teams-home-for-important-work) |
   | Otter | **Folders** (storage), **Channels** (sharing with a set of people) | Conversations | [Otter folders](https://help.otter.ai/hc/en-us/articles/360047740154-Organize-your-conversations-in-folders), [Otter help section](https://help.otter.ai/hc/en-us/sections/360008279293-Organize-your-conversations) |
   | Google Translate, Microsoft Translator, iTranslate | **Phrasebook / Saved / Pinned** | Saved *phrases*, not conversations | [Google](https://support.google.com/translate/answer/6142480?hl=en&co=GENIE.Platform%3DAndroid), [Microsoft](https://www.microsoft.com/en-us/translator/help/android/), [iTranslate](https://www.itranslate.com/blog/introducing-custom-phrasebook) |
   | Apple Translate | **Conversation** (a tab) | A single live conversation | [ux-references.md](ux-references.md) |

   | Candidate | Fit | Problem | UI copy |
   | --- | --- | --- | --- |
   | **Circle** ★ | It's about people. Its main setting is "Who am I talking to?", and saved voices belong to people. | Slightly odd for one-off places ("Hotel in Hanoi"). Google+ used it years ago (**unverified**, from memory). | "New circle", "Lan's family · Vietnamese", "3 conversations" |
   | **Space** | Neutral and widely understood (Notion, Perplexity until July 2026) | Generic, and ChatGPT now uses "Space" for a files home | "New space", "Spaces" |
   | Folder | Plain. Otter uses it for exactly this. | Sounds like storage. Doesn't suggest settings or a language. | "New folder" |
   | Phrasebook | Feels like translation | Means saved phrases in Google, Microsoft and iTranslate, so confusing | — |
   | Room | Feels live | Suggests a shared multi-device session | — |
   | Profile / Context / Language pack | — | Abstract, or wrong (two containers can share a language) | — |

   Also: call the items **conversations**. The app already says "Conversation settings" and "Clear conversation", Apple Translate calls the mode Conversation, and Otter calls its items conversations.
2. **Existing data.** No conversation has ever been saved: the README says the conversation "disappears when you reload the page". Only `localStorage` settings and `data/voiceprints.json` exist. Proposal: seed one container per `LANGUAGES` entry (named "Vietnamese" and "Hindi", or "Vietglish" and "Hinglish" to keep the brands?) and import `<slug>.notes` and the switches once from the browser. Old `/vietglish` and `/hinglish` links redirect. **Decide:** seed or start empty, and what to name the seeds.
3. **Privacy changes.** Every conversation now stays on disk. The README's privacy paragraph and the "Data and privacy" table in `architecture.md` must say so. `next dev` "listens on every network interface by default" (architecture.md). Tailscale Serve proxies to `127.0.0.1:3000`, and Tailscale advises "it's best practice to only have the service listen on localhost" ([Tailscale KB](https://tailscale.com/kb/1312/serve)). **Recommend `next dev -H 127.0.0.1`** once history exists. Should there be retention (auto-delete after N days) or a "don't save this conversation" switch, like LibreChat's temporary chats?
4. **Auto-title timing.** Title strictly after the first message, or allow one retry around message 4 when the first line was only a greeting (section C3)?
5. **Navigation shape.** Two levels with filter chips (recommended) or three, as described (section D1)?
6. **Multi-device or cloud later.** The model is ready for it: UUIDs, UTC ms times, `updated_at` and soft deletes. Paths: **libSQL embedded replicas** (Turso, "reads are local and writes are sent to the cloud primary", [reference](https://docs.turso.tech/sdk/ts/reference)), which means switching to the async `@libsql/client`. Or SQLite's **session extension**, which `node:sqlite` exposes (`createSession`, `applyChangeset`; seen locally, suitability **unverified**). Not needed now. Avoid choices that block it (autoincrement IDs, local-time strings).
7. **Backup and export.** "The VACUUM command with an INTO clause is an alternative to the backup API for generating backup copies of a live database", producing "a consistent snapshot", but an interrupted run may leave a corrupt copy ([VACUUM](https://www.sqlite.org/lang_vacuum.html)). `node:sqlite` also exports `backup()` (checked locally). Suggest a "Back up now" action that writes `data/backups/vietglish-YYYY-MM-DD.db`, plus per-conversation **export as text/Markdown** (source + translation + time per line).
8. **Search.** FTS5 is compiled into Node's SQLite (tested). With `tokenize='unicode61 remove_diacritics 2'`, the query `com` matched `cơm` (tested). `2` "correctly removes" diacritics "from all Latin characters", while the default `1` leaves some multi-diacritic codepoints alone. That matters for Vietnamese, for example U+1ED9 "ộ" ([FTS5](https://www.sqlite.org/fts5.html)). Use an external-content table kept in sync with triggers, and `rebuild` after creating it ([FTS5](https://www.sqlite.org/fts5.html)). Devanagari search isn't tested.
9. **Voiceprints.** Keep `data/voiceprints.json`, or move people into SQLite so a container can list "its" people? Not required for this redesign.
10. **Server Actions behind Tailscale.** Only matters if the user wants Server Actions. It may need `allowedOrigins: ["*.ts.net"]` (section A6, **unverified**).
11. **`node:sqlite` is a release candidate in Node 26.** It is marked Stable on Node's `main`. Risk of an API change is low. Keep all calls inside `lib/db.ts`, so a switch to `better-sqlite3` (a near-identical synchronous API) is one file.

## Gaps

- m3.material.io and Apple's Navigation page render client-side. Apple's HIG was read through its JSON endpoints. Material 3 list anatomy is only from search summaries (**unverified**).
- Neither OpenAI nor Anthropic documents how ChatGPT or Claude generate titles.
- The SQLite version that added the `subsec` modifier wasn't looked up. It works on the bundled 3.54.0.
- Whether Tailscale Serve sets `X-Forwarded-Host` isn't documented in its Serve page.
- Slack (channels) and NotebookLM (notebooks) weren't checked against their own docs, so they're left out of the naming table.
