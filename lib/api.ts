// Server-only helpers for the history Route Handlers: reading and checking request bodies, and
// turning lib/db.ts errors into the JSON error shape every route uses ({ error: "…" }).

import { ACT_COLORS, type ActColor, type SavedSpeaker } from "./history";
import { languageByCode } from "./languages";
import { Conflict, NotFound, type ActInput, type ActPatch, type AppSettings, type LineInput } from "./db";

export class BadRequest extends Error {}

const UUIDISH = /^[A-Za-z0-9-]{8,64}$/;

/** Ids are made in the browser (crypto.randomUUID), so check their shape before they reach SQL. */
export function checkId(id: unknown, what = "id"): string {
  if (typeof id !== "string" || !UUIDISH.test(id)) throw new BadRequest(`Bad ${what}.`);
  return id;
}

export async function body(req: Request): Promise<Record<string, unknown>> {
  const b = await req.json().catch(() => null);
  if (!b || typeof b !== "object" || Array.isArray(b)) throw new BadRequest("Send a JSON object.");
  return b as Record<string, unknown>;
}

const str = (v: unknown, what: string, max: number): string => {
  if (typeof v !== "string") throw new BadRequest(`${what} must be text.`);
  if (v.length > max) throw new BadRequest(`${what} is too long.`);
  return v;
};
const optStr = (v: unknown, what: string, max: number) => (v === undefined || v === null ? null : str(v, what, max));
const bool = (v: unknown, what: string): boolean => {
  if (typeof v !== "boolean") throw new BadRequest(`${what} must be true or false.`);
  return v;
};

function actFields(b: Record<string, unknown>, partial: boolean): ActPatch {
  const out: ActPatch = {};
  if (!partial || b.name !== undefined) {
    const name = str(b.name, "name", 200).trim();
    if (!name || name.length > 60) throw new BadRequest("Give the act a name of up to 60 characters.");
    out.name = name;
  }
  if (!partial || b.language !== undefined) {
    const language = str(b.language, "language", 10);
    if (!languageByCode(language)) throw new BadRequest(`Unknown language "${language}".`);
    out.language = language;
  }
  if (!partial || b.color !== undefined) {
    const color = str(b.color, "color", 20);
    if (!ACT_COLORS.includes(color as ActColor)) throw new BadRequest(`Unknown colour "${color}".`);
    out.color = color as ActColor;
  }
  if (!partial || b.emoji !== undefined) out.emoji = str(b.emoji ?? "", "emoji", 16);
  if (!partial || b.notes !== undefined) out.notes = str(b.notes ?? "", "notes", 4000).trim();
  if (!partial || b.onlyTwo !== undefined) out.onlyTwo = b.onlyTwo === undefined ? true : bool(b.onlyTwo, "onlyTwo");
  if (partial && b.archived !== undefined) out.archived = bool(b.archived, "archived");
  return out;
}

export function parseNewAct(b: Record<string, unknown>): ActInput {
  const f = actFields(b, false) as Required<Omit<ActPatch, "archived">>;
  return { ...f, ...(b.id !== undefined ? { id: checkId(b.id) } : {}) };
}

export const parseActPatch = (b: Record<string, unknown>) => actFields(b, true);

export function parseLine(b: Record<string, unknown>): LineInput {
  const seq = b.seq;
  if (typeof seq !== "number" || !Number.isSafeInteger(seq) || seq < 0) throw new BadRequest("seq must be a whole number.");
  if (b.who !== "me" && b.who !== "them") throw new BadRequest('who must be "me" or "them".');
  const status = b.status ?? "done";
  if (status !== "done" && status !== "error") throw new BadRequest('status must be "done" or "error".');
  const heardAt = b.heardAt;
  if (typeof heardAt !== "number" || !Number.isSafeInteger(heardAt) || heardAt <= 0) {
    throw new BadRequest("heardAt must be a time in milliseconds.");
  }
  const sourceText = str(b.sourceText, "sourceText", 10_000);
  if (!sourceText.trim()) throw new BadRequest("sourceText is empty.");
  return {
    seq,
    who: b.who,
    speakerKey: optStr(b.speakerKey, "speakerKey", 200),
    speakerName: optStr(b.speakerName, "speakerName", 200),
    personId: optStr(b.personId, "personId", 100),
    sourceText,
    translation: optStr(b.translation, "translation", 20_000),
    status,
    heardAt,
  };
}

/** A scene's speakers: { "<speaker key>": { n, name?, notes?, personId? } }. */
export function parseSpeakers(v: unknown): Record<string, SavedSpeaker> {
  if (!v || typeof v !== "object" || Array.isArray(v)) throw new BadRequest("speakers must be an object.");
  const entries = Object.entries(v as Record<string, unknown>);
  if (entries.length > 100) throw new BadRequest("Too many speakers.");
  const out: Record<string, SavedSpeaker> = {};
  for (const [key, raw] of entries) {
    if (key.length > 200) throw new BadRequest("Speaker key is too long.");
    if (!raw || typeof raw !== "object") throw new BadRequest("Each speaker must be an object.");
    const s = raw as Record<string, unknown>;
    if (typeof s.n !== "number" || !Number.isInteger(s.n) || s.n < 1 || s.n > 999) throw new BadRequest("Speaker n must be 1-999.");
    const name = optStr(s.name, "name", 200);
    const notes = optStr(s.notes, "notes", 2000);
    const personId = optStr(s.personId, "personId", 100);
    out[key] = { n: s.n, ...(name ? { name } : {}), ...(notes ? { notes } : {}), ...(personId ? { personId } : {}) };
  }
  return out;
}

export function parseSettings(b: Record<string, unknown>): Partial<AppSettings> {
  const out: Partial<AppSettings> = {};
  if (b.voiceId !== undefined) {
    if (b.voiceId !== null && (typeof b.voiceId !== "string" || !/^[A-Za-z0-9]{8,64}$/.test(b.voiceId))) {
      throw new BadRequest("Bad voiceId.");
    }
    out.voiceId = b.voiceId;
  }
  if (b.readEnglish !== undefined) out.readEnglish = bool(b.readEnglish, "readEnglish");
  if (b.handsFree !== undefined) out.handsFree = bool(b.handsFree, "handsFree");
  return out;
}

/** Run a handler, mapping known errors to 400 / 404 / 409 and anything else to 500. */
export async function handle(fn: () => Response | Promise<Response>): Promise<Response> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof BadRequest) return Response.json({ error: err.message }, { status: 400 });
    if (err instanceof NotFound) return Response.json({ error: err.message }, { status: 404 });
    if (err instanceof Conflict) return Response.json({ error: err.message }, { status: 409 });
    console.error("history route error", err);
    return Response.json({ error: err instanceof Error ? err.message : "Something went wrong." }, { status: 500 });
  }
}

export const notFound = (what: string) => Response.json({ error: `No such ${what}.` }, { status: 404 });
