// Saved history, named after the parts of a play (see docs/research/workspaces-chat-history-sqlite.md):
// an Act holds Scenes, a Scene is one conversation, a Speech is one person's turn and a Line is one
// sentence. These are the shapes the screens use; lib/db.ts stores them.
//
// Shared by the browser and the server, so keep it free of server-only imports. Times are UTC
// milliseconds and are only ever formatted in the browser, in the phone's own time zone.

import { languageByCode } from "./languages";

export { languageByCode };

/** Palette tokens for an act's badge; each is a light and a dark pair in globals.css (`.act-<color>`). */
export const ACT_COLORS = ["terracotta", "jade", "sky", "rose", "violet", "saffron"] as const;
export type ActColor = (typeof ACT_COLORS)[number];

/** Emoji offered when making an act, with names for screen readers. */
export const ACT_EMOJI = [
  ["🍜", "Noodles"],
  ["🏠", "House"],
  ["🛵", "Scooter"],
  ["🪔", "Diya lamp"],
  ["☕", "Coffee"],
  ["🏥", "Hospital"],
  ["🛍️", "Shopping"],
  ["✈️", "Plane"],
  ["🎉", "Party"],
  ["💼", "Work"],
] as const;

export type Act = {
  id: string;
  name: string;
  /** ISO 639-1 code of the other language, e.g. "vi". Locked once the act has a scene. */
  language: string;
  emoji: string;
  color: ActColor;
  /** "Who am I talking to?" — helps the translator choose pronouns and politeness. */
  notes: string;
  /** Only this language and English: stops speech-to-text guessing a third. */
  onlyTwo: boolean;
  createdAt: number;
  lastActivityAt: number | null;
  archivedAt: number | null;
  /** All of its scenes, archived ones included (the language lock counts these). */
  sceneCount: number;
};

export type SceneSummary = {
  id: string;
  actId: string;
  /** Null until it's auto-titled or renamed; show `placeholderTitle` instead. */
  title: string | null;
  titleSource: "none" | "auto" | "user";
  /** English of the most recent line, for the second line of a list row. */
  lastLine: string | null;
  /** English of the first line, used as the title until one is generated. */
  firstLine: string | null;
  createdAt: number;
  lastLineAt: number | null;
  lineCount: number;
  /** Archived on its own (by hand or after 30 days). Its act being archived is separate. */
  archivedAt: number | null;
};

/** A saved line, as a reopened scene loads it (see lib/db.ts). `seq` orders lines in the scene. */
export type SavedLine = {
  id: string;
  seq: number;
  who: "me" | "them";
  /** Groups lines into speeches; unique to the page load that heard it. */
  speakerKey: string | null;
  /** The speaker's label when saved: a name, or "Speaker 2". */
  speakerName: string | null;
  personId: string | null;
  sourceText: string;
  translation: string | null;
  status: "done" | "error";
  heardAt: number;
};

/** One of their speakers in a saved scene, keyed by the speaker key its lines carry. */
export type SavedSpeaker = {
  /** "Speaker 2": the order they first spoke in. */
  n: number;
  name?: string;
  /** What the user noted about them; sent with translations as context. */
  notes?: string;
  personId?: string;
};

/** What the browser sends to save a line: everything but the id, which is in the URL. */
export type LineInput = Omit<SavedLine, "id">;

/** Preferences that apply to every act, kept in the app_settings table. */
export type AppSettings = {
  /** ElevenLabs voice for your replies; null = the server default or the first voice. */
  voiceId: string | null;
  readEnglish: boolean;
  handsFree: boolean;
};

/** App settings as the server sends them: `stored` lists the ones ever saved (the rest are defaults). */
export type StoredSettings = AppSettings & { stored: (keyof AppSettings)[] };

export const DEFAULT_SETTINGS: AppSettings = { voiceId: null, readEnglish: false, handsFree: false };

/** Marks around matched words in a search snippet (control characters, so they can't be typed). */
export const HIT_START = "\u0002";
export const HIT_END = "\u0003";

export type SearchHit = {
  lineId: string;
  seq: number;
  who: "me" | "them";
  speakerName: string | null;
  heardAt: number;
  /** A few words around the match, with HIT_START / HIT_END around each matched word. */
  snippet: string;
};

/** A scene that matched a search: its title, or up to 3 of its lines. */
export type SearchResult = { scene: SceneSummary; hits: SearchHit[]; titleMatch: boolean };

/** Scenes with no new lines for this long move to Archived by themselves. */
export const AUTO_ARCHIVE_DAYS = 30;

/** What a scene is called before it has a title. */
export function sceneTitle(s: Pick<SceneSummary, "title" | "firstLine">): string {
  if (s.title) return s.title;
  if (s.firstLine) return s.firstLine.length > 48 ? `${s.firstLine.slice(0, 47).trimEnd()}…` : s.firstLine;
  return "New scene";
}

export function sceneActivity(s: Pick<SceneSummary, "lastLineAt" | "createdAt">): number {
  return s.lastLineAt ?? s.createdAt;
}

/** Archived either on its own or because its act is. */
export function isArchived(s: SceneSummary, act: Act | undefined): boolean {
  return s.archivedAt !== null || (act?.archivedAt ?? null) !== null;
}

// ---- dates ------------------------------------------------------------------

const DAY = 86_400_000;

function startOfDay(t: number): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Calendar days between two times, in local time (0 = same day). */
export function daysAgo(t: number, now: number): number {
  return Math.round((startOfDay(now) - startOfDay(t)) / DAY);
}

/** The heading a scene sits under in the list: Today, Yesterday, Previous 7 days, Previous 30 days, a month, then a year. */
export function dateGroup(t: number, now: number): string {
  const days = daysAgo(t, now);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return "Previous 7 days";
  if (days < 30) return "Previous 30 days";
  const d = new Date(t);
  if (d.getFullYear() === new Date(now).getFullYear()) return d.toLocaleDateString(undefined, { month: "long" });
  return String(d.getFullYear());
}

/** Short time at the end of a list row: 14:05, Yesterday, Mon, 12 Nov, 2025. */
export function listTime(t: number, now: number): string {
  const days = daysAgo(t, now);
  if (days <= 0) return clockTime(t);
  if (days === 1) return "Yesterday";
  if (days < 7) return new Date(t).toLocaleDateString(undefined, { weekday: "short" });
  const d = new Date(t);
  if (d.getFullYear() === new Date(now).getFullYear())
    return d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
  return String(d.getFullYear());
}

/** Clock time for a speech: 14:05 (or 2:05 pm, as the phone prefers). */
export function clockTime(t: number): string {
  return new Date(t).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

/** Full date and time, for screen readers and long-press. */
export function fullTime(t: number): string {
  return new Date(t).toLocaleString(undefined, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/** Separator between days in a scene: Today, Yesterday, Sat 29 Nov. */
export function dayLabel(t: number, now: number): string {
  const days = daysAgo(t, now);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  const d = new Date(t);
  return d.toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    ...(d.getFullYear() === new Date(now).getFullYear() ? {} : { year: "numeric" }),
  });
}

/** "2 days ago"-style wording for act activity. */
export function relativeDay(t: number | null, now: number): string {
  if (t === null) return "No scenes yet";
  const days = daysAgo(t, now);
  if (days <= 0) return "Active today";
  if (days === 1) return "Active yesterday";
  if (days < 7) return `Active ${days} days ago`;
  return `Active ${listTime(t, now)}`;
}

// ---- speeches ---------------------------------------------------------------

/** A new speech starts when someone else talks, or the same person picks up after this long. */
export const SPEECH_GAP_MS = 10 * 60_000;

/**
 * Groups lines into speeches: everything one speaker says before someone else takes over.
 * `key` says who said a line; lines with the same key in a row (and no long pause) share a speech.
 */
export function groupSpeeches<T>(lines: T[], key: (l: T) => string, at: (l: T) => number | undefined): T[][] {
  const out: T[][] = [];
  for (const l of lines) {
    const last = out[out.length - 1];
    const prev = last?.[last.length - 1];
    const t = at(l);
    const pt = prev === undefined ? undefined : at(prev);
    if (last && key(prev as T) === key(l) && (t === undefined || pt === undefined || t - pt < SPEECH_GAP_MS)) {
      last.push(l);
    } else {
      out.push([l]);
    }
  }
  return out;
}
