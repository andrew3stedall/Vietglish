// Server-only: recognise people by voice across sessions, entirely on this machine.
//
// A speaker-embedding model (3D-Speaker CAM++, zh+en, 16 kHz, run with sherpa-onnx) turns a
// stretch of someone's speech into a 192-number "voiceprint". Two voiceprints from the same
// person point the same way, so cosine similarity tells whether a new voice is someone saved.
//
// - Audio comes in per sentence, tagged with the browser's speaker key (one Scribe speaker in
//   one session). Voiceprints for a key are averaged, weighted by seconds of speech, because
//   short clips are unreliable: ~2 s is the least that matched well in testing.
// - Saved people live in data/voiceprints.json (git-ignored). Only voiceprints are stored,
//   never audio. The model is downloaded to models/ on first use.

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";

const ROOT = process.cwd();
const MODEL_NAME = "3dspeaker_speech_campplus_sv_zh_en_16k-common_advanced.onnx";
const MODEL_URL = `https://github.com/k2-fsa/sherpa-onnx/releases/download/speaker-recongition-models/${MODEL_NAME}`;
const MODEL_PATH = process.env.VOICEPRINT_MODEL || path.join(ROOT, "models", MODEL_NAME);
const STORE_PATH = process.env.VOICEPRINT_STORE || path.join(ROOT, "data", "voiceprints.json");

export const SAMPLE_RATE = 16000;
/** Similarity needed to call it a match. Same voice scored 0.70-0.79 in testing; different voices up to 0.62. */
const THRESHOLD = Number(process.env.VOICEPRINT_THRESHOLD) || 0.6;
/** The best match must beat the runner-up by this much. */
const MARGIN = 0.08;
/** Don't try to match (or save) until this much speech has been heard from a speaker. */
export const MIN_SECONDS = 2;
/** Clips shorter than this are skipped: too little voice to say anything. */
const MIN_CLIP_SECONDS = 0.5;
const ACC_TTL_MS = 3 * 60 * 60_000;

export type Person = {
  id: string;
  name: string;
  notes: string;
  /** Seconds of speech the saved voiceprint was built from. */
  seconds: number;
  createdAt: string;
  updatedAt: string;
};
type StoredPerson = Person & { embedding: number[] };

export type Match = { id: string; name: string; notes: string; score: number };

// ---- model -------------------------------------------------------------------

type Extractor = {
  dim: number;
  createStream(): {
    acceptWaveform(w: { sampleRate: number; samples: Float32Array }): void;
    inputFinished(): void;
  };
  compute(stream: unknown): Float32Array;
};

let extractor: Promise<Extractor> | null = null;

async function download() {
  if (fs.existsSync(MODEL_PATH)) return;
  fs.mkdirSync(path.dirname(MODEL_PATH), { recursive: true });
  console.log(`Downloading voice model to ${MODEL_PATH} (about 28 MB)...`);
  const res = await fetch(MODEL_URL);
  if (!res.ok) throw new Error(`Couldn't download the voice model (HTTP ${res.status}).`);
  const tmp = `${MODEL_PATH}.part`;
  fs.writeFileSync(tmp, Buffer.from(await res.arrayBuffer()));
  fs.renameSync(tmp, MODEL_PATH);
}

function getExtractor(): Promise<Extractor> {
  extractor ??= (async () => {
    await download();
    // Native addon: loaded at runtime, never bundled (see serverExternalPackages in next.config.ts).
    const sherpa = createRequire(import.meta.url)("sherpa-onnx-node");
    return new sherpa.SpeakerEmbeddingExtractor({ model: MODEL_PATH, numThreads: 2, debug: false }) as Extractor;
  })().catch((err) => {
    extractor = null;
    throw err;
  });
  return extractor;
}

/** Voiceprint of a clip of 16 kHz mono PCM, unit length. Null if the clip is too short. */
export async function embed(pcm: Int16Array): Promise<Float32Array | null> {
  if (pcm.length < MIN_CLIP_SECONDS * SAMPLE_RATE) return null;
  const ex = await getExtractor();
  const s = ex.createStream();
  s.acceptWaveform({ sampleRate: SAMPLE_RATE, samples: Float32Array.from(pcm, (x) => x / 32768) });
  s.inputFinished();
  return unit(ex.compute(s));
}

function unit(v: ArrayLike<number>): Float32Array {
  let n = 0;
  for (let i = 0; i < v.length; i++) n += v[i] * v[i];
  n = Math.sqrt(n) || 1;
  return Float32Array.from(v, (x) => x / n);
}

function cosine(a: ArrayLike<number>, b: ArrayLike<number>) {
  let d = 0;
  for (let i = 0; i < a.length; i++) d += a[i] * b[i];
  return d; // both unit length
}

// ---- per-speaker accumulation (in memory) -----------------------------------------

type Acc = { sum: Float32Array; seconds: number; at: number };
const accs = new Map<string, Acc>();

export function accumulate(key: string, emb: Float32Array, seconds: number) {
  const now = Date.now();
  for (const [k, a] of accs) if (now - a.at > ACC_TTL_MS) accs.delete(k);
  let a = accs.get(key);
  if (!a) accs.set(key, (a = { sum: new Float32Array(emb.length), seconds: 0, at: now }));
  for (let i = 0; i < emb.length; i++) a.sum[i] += emb[i] * seconds;
  a.seconds += seconds;
  a.at = now;
  return a;
}

export function heard(key: string): { embedding: Float32Array; seconds: number } | null {
  const a = accs.get(key);
  return a && a.seconds > 0 ? { embedding: unit(a.sum), seconds: a.seconds } : null;
}

// ---- saved people ---------------------------------------------------------------

function load(): StoredPerson[] {
  try {
    return JSON.parse(fs.readFileSync(STORE_PATH, "utf8")).people ?? [];
  } catch {
    return [];
  }
}

function save(people: StoredPerson[]) {
  fs.mkdirSync(path.dirname(STORE_PATH), { recursive: true });
  const tmp = `${STORE_PATH}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({ version: 1, people }, null, 1), { mode: 0o600 });
  fs.renameSync(tmp, STORE_PATH);
}

const strip = ({ embedding: _e, ...p }: StoredPerson): Person => p;

export function listPeople(): Person[] {
  return load().map(strip);
}

/** Best saved person for a voiceprint, if the match is confident. */
export function match(emb: Float32Array, exclude: string[] = []): Match | null {
  const scored = load()
    .filter((p) => !exclude.includes(p.id))
    .map((p) => ({ p, score: cosine(emb, p.embedding) }))
    .sort((a, b) => b.score - a.score);
  const [best, next] = scored;
  if (!best || best.score < THRESHOLD) return null;
  if (next && best.score - next.score < MARGIN) return null;
  return { id: best.p.id, name: best.p.name, notes: best.p.notes, score: Number(best.score.toFixed(3)) };
}

/** Save what has been heard from `key` as a new person, or fold it into an existing one. */
export function remember(key: string, name: string, notes: string, id?: string): Person {
  const h = heard(key);
  if (!h || h.seconds < MIN_SECONDS) {
    throw Object.assign(new Error("Not enough of their voice yet. Let them say a sentence or two more, then try again."), {
      status: 409,
    });
  }
  const people = load();
  const now = new Date().toISOString();
  const existing = id ? people.find((p) => p.id === id) : undefined;
  let person: StoredPerson;
  if (existing) {
    // Weighted average of the old voiceprint and the new one; cap the old weight so it can still adapt.
    const w0 = Math.min(existing.seconds, 60);
    const merged = unit(existing.embedding.map((x, i) => x * w0 + h.embedding[i] * h.seconds));
    person = {
      ...existing,
      name: name || existing.name,
      notes,
      embedding: Array.from(merged),
      seconds: existing.seconds + h.seconds,
      updatedAt: now,
    };
    people[people.indexOf(existing)] = person;
  } else {
    person = {
      id: randomUUID(),
      name,
      notes,
      embedding: Array.from(h.embedding),
      seconds: h.seconds,
      createdAt: now,
      updatedAt: now,
    };
    people.push(person);
  }
  save(people);
  accs.delete(key); // already counted; later audio starts a fresh tally
  return strip(person);
}

export function updatePerson(id: string, patch: { name?: string; notes?: string }): Person | null {
  const people = load();
  const p = people.find((x) => x.id === id);
  if (!p) return null;
  if (patch.name?.trim()) p.name = patch.name.trim();
  if (patch.notes !== undefined) p.notes = patch.notes.trim();
  p.updatedAt = new Date().toISOString();
  save(people);
  return strip(p);
}

export function forgetPerson(id: string): boolean {
  const people = load();
  const next = people.filter((p) => p.id !== id);
  if (next.length === people.length) return false;
  save(next);
  return true;
}
