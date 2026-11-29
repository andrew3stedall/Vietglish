// Checks lib/db.ts against a throwaway database in the system temp folder: saving and upserting
// lines, the activity and archive triggers, moves, the 30-day sweep, settings, backup, and the
// migration snapshot and version guard. Run with `npm run check:db` (needs Node 22.16+ with type stripping, e.g. Node 24+).

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
const root = fs.mkdtempSync(path.join(os.tmpdir(), "vietglish-db-check-"));
const dir = path.join(root, "dbtest-" + Date.now());
process.env.DATABASE_PATH = path.join(dir, "nested", "v.db");
const m = await import(new URL("../lib/db.ts", import.meta.url).href);
// fresh DB
const d = m.db();
const mode = (f: string) => (fs.statSync(f).mode & 0o777).toString(8);
console.log("db file mode", mode(process.env.DATABASE_PATH!), "wal", fs.existsSync(process.env.DATABASE_PATH + "-wal") && mode(process.env.DATABASE_PATH + "-wal"), "dir", mode(path.dirname(process.env.DATABASE_PATH!)));
assert.equal((d.prepare("PRAGMA user_version").get() as any).user_version, 1);
assert.equal((d.prepare("PRAGMA journal_mode").get() as any).journal_mode, "wal");
const act = m.createAct({ name: "Lan's family", language: "vi", emoji: "🍜", color: "jade", notes: "cô", onlyTwo: true });
const t0 = Date.now() - 1000;
const r1 = m.upsertLine("s1", "l1", { seq: 1, who: "them", speakerKey: "k", speakerName: "Speaker 1", personId: null, sourceText: "Chào", translation: "Hi", status: "done", heardAt: t0 }, { actId: act.id });
assert.equal(r1.created, true); assert.equal(r1.scene.lineCount, 1);
const r2 = m.upsertLine("s1", "l1", { seq: 1, who: "them", speakerKey: "k", speakerName: "Cô Lan", personId: null, sourceText: "Chào cô", translation: "Hello", status: "done", heardAt: t0 }, { actId: act.id });
assert.equal(r2.created, false); assert.equal(r2.scene.lineCount, 1); assert.equal(r2.scene.firstLine, "Hello");
m.upsertLine("s1", "l2", { seq: 2, who: "me", speakerKey: null, speakerName: null, personId: null, sourceText: "Hi there", translation: "Xin chào", status: "done", heardAt: t0 + 10 });
assert.throws(() => m.upsertLine("s1", "l3", { seq: 2, who: "me", speakerKey: null, speakerName: null, personId: null, sourceText: "x", translation: "y", status: "done", heardAt: t0 }), m.Conflict);
let s = m.getScene("s1"); assert.equal(s.lines.length, 2); assert.equal(s.lastLine, "Hi there"); assert.equal(s.lines[1].who, "me");
assert.equal(m.getAct(act.id).sceneCount, 1); assert.equal(m.getAct(act.id).lastActivityAt, t0 + 10);
assert.throws(() => m.updateAct(act.id, { language: "hi" }), m.Conflict);
// archive act + line brings back
m.updateScene("s1", { archived: true }); m.updateAct(act.id, { archived: true });
assert.equal(m.listScenes({ archived: false }).length, 0);
m.upsertLine("s1", "l4", { seq: 3, who: "them", speakerKey: "k", speakerName: "Cô Lan", personId: null, sourceText: "Ừ", translation: "Yes", status: "done", heardAt: t0 + 20 });
assert.equal(m.getScene("s1").archivedAt, null); assert.equal(m.getAct(act.id).archivedAt, null);
m.deleteLine("s1", "l4"); assert.equal(m.getScene("s1").lineCount, 2); assert.equal(m.getAct(act.id).lastActivityAt, t0 + 10);
// rename
assert.equal(m.updateScene("s1", { title: "Dinner" }).titleSource, "user");
assert.equal(m.updateScene("s1", { title: null }).titleSource, "none");
// move
const act2 = m.createAct({ name: "Market", language: "vi", emoji: "🛵", color: "sky", notes: "", onlyTwo: true });
const act3 = m.createAct({ name: "Dadi", language: "hi", emoji: "🪔", color: "rose", notes: "", onlyTwo: false });
assert.throws(() => m.updateScene("s1", { actId: act3.id }), m.Conflict);
m.updateScene("s1", { actId: act2.id });
assert.equal(m.getAct(act.id).lastActivityAt, null); assert.equal(m.getAct(act2.id).lastActivityAt, t0 + 10);
// sweep
d.prepare("UPDATE scenes SET last_line_at = ?, created_at = ?, updated_at = ? WHERE id = 's1'").run(1, 1, 1);
m.sweepInactive(Date.now() + 120_000);
assert.notEqual(m.getScene("s1").archivedAt, null);
// settings
assert.deepEqual(m.updateSettings({ readEnglish: true, voiceId: "abc" }).stored.sort(), ["readEnglish", "voiceId"]);
// backup
const bytes = await m.backupBytes(); assert.equal(bytes.subarray(0, 15).toString(), "SQLite format 3");
// delete act cascades
assert.equal(m.deleteAct(act2.id), true); assert.equal(m.getScene("s1"), null);
console.log("crud ok");

// migration snapshot + version guard on a separate file
const f2 = path.join(dir, "mig.db");
const v1 = m.openDatabase(f2, m.MIGRATIONS); v1.prepare("INSERT INTO app_settings VALUES ('readEnglish','true')").run(); v1.close();
const v2 = m.openDatabase(f2, [...m.MIGRATIONS, "ALTER TABLE scenes ADD COLUMN pinned_at INTEGER;"]);
assert.equal((v2.prepare("PRAGMA user_version").get() as any).user_version, 2); v2.close();
const snaps = fs.readdirSync(path.join(dir, "backups"));
console.log("snapshots", snaps, mode(path.join(dir, "backups", snaps[0])), mode(path.join(dir, "backups")));
assert.equal(snaps.length, 1); assert.match(snaps[0], /^pre-v1-.*\.db$/);
const snap = new DatabaseSync(path.join(dir, "backups", snaps[0]));
assert.equal((snap.prepare("PRAGMA user_version").get() as any).user_version, 1);
assert.equal((snap.prepare("SELECT count(*) c FROM app_settings").get() as any).c, 1); snap.close();
// fresh DB: no snapshot
const f3 = path.join(dir, "fresh.db"); m.openDatabase(f3, m.MIGRATIONS).close();
assert.equal(fs.readdirSync(path.join(dir, "backups")).length, 1);
// guard: v2 file opened with code that knows v1
assert.throws(() => m.openDatabase(f2, m.MIGRATIONS), /newer version of Vietglish \(schema v2; this code knows up to v1\)/);
assert.equal((new DatabaseSync(f2).prepare("PRAGMA user_version").get() as any).user_version, 2);
console.log("migration + guard ok");
fs.rmSync(root, { recursive: true, force: true });
