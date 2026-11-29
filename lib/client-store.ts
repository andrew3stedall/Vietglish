// Browser side of saved history: small fetch helpers for the /api/acts, /api/scenes and
// /api/settings routes, plus a one-time import of settings the old screens kept in localStorage.

import type { Language } from "./languages";
import type { AppSettings, LineInput, SavedSpeaker, SceneSummary, StoredSettings } from "./history";

/** fetch a JSON route; throws with the route's `{ error }` message when it fails. */
export async function api<T = unknown>(url: string, method = "GET", body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error ?? `HTTP ${res.status}`);
  return data as T;
}

/** A UUID made here, so a new act or line can be shown (and re-saved) before the server answers. */
export function newId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  // randomUUID needs a secure context; plain http on a LAN address doesn't have one.
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Download link for one scene as Markdown, with times in this device's time zone. */
export function exportHref(sceneId: string): string {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return `/api/scenes/${sceneId}/export?tz=${encodeURIComponent(tz)}`;
}

export function saveSettings(patch: Partial<AppSettings>): Promise<unknown> {
  return api("/api/settings", "PATCH", patch);
}

// ---- what the old per-language screens kept in localStorage ---------------------------

const LEGACY_KEYS: Record<keyof AppSettings, string> = {
  voiceId: "vietglish.voice",
  readEnglish: "vietglish.readEnglish",
  handsFree: "vietglish.handsFree",
};

function load(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/**
 * App settings, with any that were never saved on the server taken from this browser's old
 * localStorage values (and saved, so it only happens once).
 */
export function withLegacySettings(s: StoredSettings): AppSettings {
  const found: Partial<AppSettings> = {};
  for (const key of Object.keys(LEGACY_KEYS) as (keyof AppSettings)[]) {
    if (s.stored.includes(key)) continue;
    const v = load(LEGACY_KEYS[key]);
    if (v === null) continue;
    if (key === "voiceId") found.voiceId = v;
    else found[key] = v === "1";
  }
  if (Object.keys(found).length) saveSettings(found).catch(() => {});
  return { voiceId: s.voiceId, readEnglish: s.readEnglish, handsFree: s.handsFree, ...found };
}

/** The old screen's "Who am I talking to?" for a language, offered when making the first act in it. */
export function legacyNotes(lang: Language | undefined): string {
  return (lang && load(`${lang.slug}.notes`)) || "";
}

export function forgetLegacyNotes(lang: Language | undefined) {
  if (!lang) return;
  try {
    localStorage.removeItem(`${lang.slug}.notes`);
  } catch {
    /* private mode etc. */
  }
}

// ---- one scene ------------------------------------------------------------------------------

export type SceneStore = ReturnType<typeof createSceneStore>;

/**
 * Saves one scene's lines and changes, one request at a time in the order they were made. A new
 * scene isn't on the server until its first line is saved: a rename or move before then is kept
 * here and sent with that line.
 */
export function createSceneStore(opts: {
  sceneId: string;
  exists: boolean;
  actId: string;
  /** After each save, with the scene as stored; `byLine` when a line was saved (which unarchives it and its act). */
  onSaved: (scene: SceneSummary, byLine: boolean) => void;
  onError: (message: string) => void;
}) {
  let exists = opts.exists;
  let actId = opts.actId;
  let title: string | null = null;
  let chain: Promise<unknown> = Promise.resolve();
  const base = `/api/scenes/${opts.sceneId}`;

  const run = <T,>(fn: () => Promise<T>): Promise<T> => {
    const p = chain.then(fn);
    chain = p.catch((err: Error) => opts.onError(`Couldn't save this scene: ${err.message}`));
    return p;
  };

  return {
    get exists() {
      return exists;
    },
    saveLine: (lineId: string, line: LineInput) =>
      run(async () => {
        const body = exists ? line : { ...line, actId, title };
        const { scene } = await api<{ scene: SceneSummary }>(`${base}/lines/${lineId}`, "PUT", body);
        if (!exists) {
          exists = true;
          // The address becomes the scene's own, so a reload reopens it instead of starting afresh.
          window.history.replaceState(null, "", `/scenes/${opts.sceneId}`);
        }
        opts.onSaved(scene, true);
      }),
    deleteLine: (lineId: string) =>
      run(async () => {
        if (!exists) return;
        await api(`${base}/lines/${lineId}`, "DELETE").catch((err: Error) => {
          if (!/No such line/.test(err.message)) throw err;
        });
      }),
    patchScene: (patch: { title?: string | null; archived?: boolean; actId?: string; speakers?: Record<string, SavedSpeaker> }) =>
      run(async () => {
        if (!exists) {
          if (patch.title !== undefined) title = patch.title;
          if (patch.actId !== undefined) actId = patch.actId;
          return;
        }
        const { scene } = await api<{ scene: SceneSummary }>(base, "PATCH", patch);
        opts.onSaved(scene, false);
      }),
    patchAct: (id: string, patch: Record<string, unknown>) => run(() => api(`/api/acts/${id}`, "PATCH", patch)),
    deleteScene: () =>
      run(async () => {
        if (exists) await api(base, "DELETE");
      }),
    /** Ask the server to auto-title the scene (after the saves queued before it). Null if it didn't. */
    requestTitle: () =>
      chain.then(async () => {
        if (!exists) return null;
        const r = await api<{ scene: SceneSummary; titled: boolean }>(`${base}/title`, "POST").catch(() => null);
        return r?.titled ? r.scene : null;
      }),
    /** Leaving the page: a request that outlives it. */
    titleOnLeave: () => {
      if (exists) navigator.sendBeacon(`${base}/title`);
    },
  };
}
