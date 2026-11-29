"use client";

import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Archive,
  ArchiveRestore,
  ArrowDown,
  AudioLines,
  ChevronLeft,
  Ear,
  FolderInput,
  Mic,
  Pause,
  Pencil,
  RotateCcw,
  Settings,
  Settings2,
  Square,
  Trash2,
  Volume2,
  X,
} from "lucide-react";
import { Label } from "@ui-sdk/react/label";
import { Progress, ProgressIndicator, ProgressTrack } from "@ui-sdk/react/progress";
import { Button as ButtonPrimitive } from "@ui-sdk/react/button";
import { Switch, SwitchThumb } from "@ui-sdk/react/switch";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@ui-sdk/react/dialog";
import { Field, FieldDescription, FieldLabel } from "@ui-sdk/react/field";
import { Textarea } from "@ui-sdk/react/textarea";
import {
  ScrollArea,
  ScrollAreaContent,
  ScrollAreaScrollbar,
  ScrollAreaScrollToEnd,
  ScrollAreaThumb,
  ScrollAreaViewport,
} from "@ui-sdk/react/scroll-area";
import { Button, buttonVariants } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { ConfirmButton } from "@/components/ui/confirm";
import { cn } from "@/lib/utils";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@ui-sdk/react/select";
import { ScribeListener, micSupported, type FinalMeta, type Mode, type SpokenLang } from "@/lib/scribe";
import { playSpeech, unlockAudio } from "@/lib/speech-out";
import { SentenceTracker, norm, splitSentences } from "@/lib/sentences";
import type { ContextLine, Direction } from "@/lib/prompt";
import { DEFAULT_LANGUAGE, getLanguage } from "@/lib/languages";
import {
  MyVoiceStatus,
  SavedPeople,
  SpeakerDialog,
  fetchMyVoice,
  fetchPeople,
  type MeVerdict,
  type MyVoice,
  type Person,
  type Speaker,
  type SpeakerEdit,
} from "./people";
import { LanguageMenu } from "./language-menu";
import { ActBadge } from "./act-badge";
import { DeleteSceneDialog, MoveDialog, RenameDialog } from "./scene-dialogs";
import { Toast, ToastAction, ToastDescription, ToastRegion, ToastTitle, createToaster } from "@ui-sdk/react/toast";
import { AppSettingsSheet } from "./app-settings";
import { ActSheet } from "./act-sheet";
import { clockTime, dayLabel, daysAgo, fullTime, groupSpeeches, type Act } from "@/lib/history";

/** When the translator is a saved scene: its title and act fill the header (see lib/history.ts). */
export type SceneChrome = {
  title: string;
  titleSource: "none" | "auto" | "user";
  act: Act;
  /** Back to the list of scenes. */
  backHref: string;
  /** The act's own page, if any (the act's settings open in place). */
  actHref?: string;
  /** Open the rename dialog straight away (design previews). */
  renaming?: boolean;
  /** Open the scene settings straight away (design previews). */
  settingsOpen?: boolean;
  /** Active acts in the same language it could move to. */
  moveTargets?: Act[];
  /** Archived on its own (Delete then doesn't offer to archive it). */
  archived?: boolean;
  /** Its act is archived: the scene can't move, and unarchiving means unarchiving the act. */
  actArchived?: boolean;
  /** Line count, for the delete confirmation. */
  lineCount?: number;
  onArchive?: () => void;
  onDelete?: () => void;
  onMove?: (actId: string) => void;
};

type Turn = {
  id: number;
  who: "them" | "me";
  source: string;
  translation: string;
  status: "translating" | "done" | "error";
  error?: string;
  /** Live draft carried over from while they were speaking, shown until the final translation catches up. */
  draft?: string;
  /** Which of them said it: `${session}:${scribe speaker id}`. */
  speaker?: string;
  /** Hands-free: who said it isn't settled until the voice check at the end of the stretch of speech. */
  pending?: boolean;
  /** When it was heard (ms, UTC). */
  at?: number;
};

const SPEAKER_COLORS = 6;

/**
 * One live-draft translation request. When the sentence it was made from is finished, the new turn
 * takes it over (finished or still streaming) instead of starting the translation again.
 */
type DraftJob = {
  dir: Direction;
  src: string; // the partial transcript it translates
  out: string; // translation so far
  settled: boolean;
  failed: boolean;
  ctrl: AbortController;
  promise: Promise<string>;
  /** Where its text goes as it streams: the live bubble, or the turn that took it over. */
  sink: ((soFar: string) => void) | null;
};

type DraftState = {
  jobs: DraftJob[]; // the last few requests, newest last; only the newest can still be running
  shown: string; // what the live bubble currently shows
  shownDir: Direction | null;
  pending: { text: string; dir: Direction } | null; // newest interim text waiting for a draft
  startedAt: number;
  timer: ReturnType<typeof setTimeout> | null;
};

/**
 * Bookkeeping for a turn outside React state. `rev` goes up whenever its words change, so a translation
 * of the old words still streaming can't overwrite the new one. `committed`: its words are final (a
 * sentence put up while they're still talking isn't, yet). `out`: its finished translation.
 */
type TurnWork = { rev: number; who: "them" | "me"; committed: boolean; spoken: boolean; out: string | null };

/** The word being read aloud in a turn: an index into its translation. */
type Reading = { id: number; char: number };

const DRAFT_MIN_GAP_MS = 300;
/** In hands-free, how long to wait for the voice check before going by language instead. */
const VOICE_CHECK_TIMEOUT_MS = 2000;

type Match = { id: string; name: string; notes: string; score: number };
type VoiceResult = { seconds: number; match: Match | null; me: MeVerdict | null };
/** Who said a sentence, plus what the voice check returned and whether its audio was already sent. */
type Decided = { who: "them" | "me"; voice: VoiceResult | null; sent: boolean };

const emptyDraft = (): DraftState => ({
  jobs: [],
  shown: "",
  shownDir: null,
  pending: null,
  startedAt: 0,
  timer: null,
});

/** The direction to translate a transcript in, from the language it was heard in. */
const dirOf = (lang: SpokenLang): Direction => (lang === "en" ? "from-en" : "to-en");

/** A translation being read aloud: words already spoken, the one being spoken, and the ones to come. */
function ReadAlong({ text, char }: { text: string; char: number }) {
  const words = [...text.matchAll(/\S+/g)];
  let now = -1;
  if (char >= 0) for (let i = 0; i < words.length && words[i].index! <= char; i++) now = i;
  const out: React.ReactNode[] = [];
  let pos = 0;
  words.forEach((m, i) => {
    const start = m.index!;
    if (start > pos) out.push(text.slice(pos, start));
    out.push(
      <span key={i} className={now < 0 ? undefined : i < now ? "said" : i === now ? "now" : "ahead"}>
        {m[0]}
      </span>,
    );
    pos = start + m[0].length;
  });
  if (pos < text.length) out.push(text.slice(pos));
  return <>{out}</>;
}

/** POST to /api/translate and stream the text back, calling onText with everything received so far. */
async function streamTranslation(
  body: { lang: string; text: string; direction: Direction; context: ContextLine[]; notes: string; partial?: boolean },
  onText: (soFar: string) => void,
  signal?: AbortSignal,
): Promise<string> {
  const res = await fetch("/api/translate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok || !res.body) {
    const data = await res.json().catch(() => null);
    throw new Error(data?.error ?? `Translation failed (HTTP ${res.status})`);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let out = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    out += decoder.decode(value, { stream: true });
    onText(out);
  }
  return (out + decoder.decode()).trim();
}

type Voice = { id: string; name: string; category: string };

// Voice and switches are shared by every language screen; the notes are per screen ("hinglish.notes").
const notesKey = (slug: string) => `${slug}.notes`;
const VOICE_KEY = "vietglish.voice";
const READ_EN_KEY = "vietglish.readEnglish";
const HANDS_FREE_KEY = "vietglish.handsFree";
const ONLY_TWO_KEY = "vietglish.onlyTwo"; // on unless set to "0"

function load(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function save(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private mode etc. */
  }
}

/** Error text for people: no vendor names or socket codes (the full message stays in a tooltip). */
function plainError(msg: string): string {
  if (/rate limit|429|overloaded|too many/i.test(msg)) return "Too many requests right now. Try again in a moment.";
  if (/^Lost the connection to speech-to-text/i.test(msg)) return "Connection lost. Reconnecting…";
  return msg;
}

export function Translator({ slug, scene }: { slug: string; scene?: SceneChrome }) {
  const lang = getLanguage(slug) ?? DEFAULT_LANGUAGE;
  const [title, setTitle] = useState(scene ? { text: scene.title, source: scene.titleSource } : null);
  const [renaming, setRenaming] = useState(scene?.renaming ?? false);
  const [settingsOpen, setSettingsOpen] = useState(scene?.settingsOpen ?? false);
  const [moving, setMoving] = useState(false);
  const [appOpen, setAppOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [sceneAct, setSceneAct] = useState(scene?.act);
  const [archived, setArchived] = useState(scene?.archived ?? false);
  const [actArchived, setActArchived] = useState(scene?.actArchived ?? false);
  const [editingAct, setEditingAct] = useState(false);
  const [toast] = useState(() => createToaster());
  useEffect(() => () => toast.dismiss(), [toast]);
  const NOTES_KEY = notesKey(lang.slug);
  const [on, setOn] = useState(false);
  /** Started at least once on this screen: off reads "Paused" rather than "Ready". */
  const [started, setStarted] = useState(false);
  const [talking, setTalking] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  /** The turn whose translation is playing, if it's one of yours. */
  const [playingId, setPlayingId] = useState<number | null>(null);
  const [micMode, setMicMode] = useState<Mode | null>(null);
  const [heard, setHeard] = useState<{ text: string; lang: SpokenLang | null } | null>(null);
  /** Live translation of what's being said right now, either way round. */
  const [draft, setDraft] = useState<{ text: string; dir: Direction } | null>(null);
  const [reading, setReading] = useState<Reading | null>(null);
  const [speakers, setSpeakers] = useState<Record<string, Speaker>>({});
  const [people, setPeople] = useState<Person[]>([]);
  const [myVoice, setMyVoice] = useState<MyVoice | null>(null);
  const [editing, setEditing] = useState<string | null>(null); // speaker key in the dialog
  const [turns, setTurns] = useState<Turn[]>([]);
  const [voices, setVoices] = useState<Voice[]>([]);
  const [voiceId, setVoiceId] = useState<string | null>(null);
  const [readEnglish, setReadEnglish] = useState(false);
  const [onlyTwo, setOnlyTwo] = useState(true);
  const [handsFree, setHandsFree] = useState(false);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [supported, setSupported] = useState(true);

  const turnsRef = useRef<Turn[]>([]);
  const voiceIdRef = useRef<string | null>(null);
  const notesRef = useRef("");
  const readEnglishRef = useRef(false);
  const listenerRef = useRef<ScribeListener | null>(null);
  const playQueue = useRef<Promise<void>>(Promise.resolve());
  const playGeneration = useRef(0);
  const stopCurrent = useRef<(() => void) | null>(null);
  const nextId = useRef(1);
  const draftRef = useRef<DraftState>(emptyDraft());
  // Per-turn bookkeeping, by turn id (see TurnWork).
  const workRef = useRef(new Map<number, TurnWork>());
  // Which of their sentences already have a bubble (see lib/sentences.ts).
  const sentencesRef = useRef(new SentenceTracker());
  const micModeRef = useRef<Mode | null>(null);
  const talkingRef = useRef(false);
  const speakersRef = useRef<Record<string, Speaker>>({});
  const aliasRef = useRef<Record<string, string>>({}); // merged speaker keys -> surviving key
  // Keys sent to the voiceprint server are unique to this page load.
  const pageIdRef = useRef(Math.random().toString(36).slice(2, 10));
  const myVoiceRef = useRef<MyVoice | null>(null);
  // Hands-free: speaker keys whose voice has been settled as you (true) or not you (false).
  const meKeysRef = useRef<Record<string, boolean>>({});
  // Finished sentences are added in the order they were heard, even if a voice check is slow.
  const turnQueue = useRef<Promise<void>>(Promise.resolve());
  // Bumped on every pause, so translations still in flight don't start playing afterwards.
  const pauseCount = useRef(0);
  // Where focus goes after Start or Pause replaces the button that was pressed.
  const focusAfter = useRef<"talk" | "start" | null>(null);
  // Development only: `?demo=<state>` shows canned data instead of a live session (see demo.ts).
  const demoRef = useRef(false);

  turnsRef.current = turns;
  voiceIdRef.current = voiceId;
  notesRef.current = notes;
  readEnglishRef.current = readEnglish;
  talkingRef.current = talking;
  micModeRef.current = micMode;
  speakersRef.current = speakers;
  myVoiceRef.current = myVoice;

  // ---- setup -------------------------------------------------------------
  useEffect(() => {
    setSupported(micSupported());
    setNotes(load(NOTES_KEY) ?? "");
    setReadEnglish(load(READ_EN_KEY) === "1");
    setHandsFree(load(HANDS_FREE_KEY) === "1");
    setOnlyTwo(load(ONLY_TWO_KEY) !== "0");
    const stopAudio = () => {
      playGeneration.current++;
      stopCurrent.current?.();
      if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
    };
    const demo =
      process.env.NODE_ENV === "development" ? new URLSearchParams(window.location.search).get("demo") : null;
    if (demo) {
      demoRef.current = true;
      void import("./demo").then(({ demoState }) => {
        const d = demoState(demo, lang);
        if (!d) return setError(`Unknown demo state "${demo}".`);
        speakersRef.current = d.speakers;
        setSpeakers(d.speakers);
        setPeople(d.people);
        setMyVoice(d.myVoice);
        setVoices(d.voices);
        setVoiceId(d.voices[0]?.id ?? null);
        setHandsFree(d.handsFree);
        setOn(d.on);
        setTalking(d.talking);
        setSpeaking(d.speaking);
        setPlayingId(d.playingId);
        setMicMode(d.micMode);
        setHeard(d.heard);
        setDraft(d.draft ? { text: d.draft, dir: dirOf(d.heard?.lang === "en" ? "en" : "them") } : null);
        setReading(d.reading);
        nextId.current = d.turns.length + 1;
        setTurns(d.turns);
        setEditing(d.editing);
        setError(d.error);
      });
      return stopAudio;
    }
    fetchPeople().then(setPeople, () => {
      /* voice recognition is optional */
    });
    fetchMyVoice().then(setMyVoice, () => {});

    fetch("/api/voices")
      .then(async (r) => {
        const data = await r.json();
        if (!r.ok) throw new Error(data.error ?? `HTTP ${r.status}`);
        return data as { voices: Voice[]; defaultVoiceId: string | null };
      })
      .then(({ voices, defaultVoiceId }) => {
        setVoices(voices);
        const saved = load(VOICE_KEY);
        const pick =
          [saved, defaultVoiceId].find((id) => id && voices.some((v) => v.id === id)) ??
          voices[0]?.id ??
          null;
        setVoiceId(pick);
      })
      .catch((err: Error) => setError(err.message));
    // Switching language unmounts this screen; don't keep talking over the next one.
    return stopAudio;
  }, []);

  // ---- turns -------------------------------------------------------------
  const updateTurn = useCallback((id: number, patch: Partial<Turn>) => {
    setTurns((ts) => ts.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  }, []);

  // ---- speakers ----------------------------------------------------------
  const resolveSpeaker = (key: string) => {
    let k = key;
    for (let i = 0; i < 10 && aliasRef.current[k]; i++) k = aliasRef.current[k];
    return k;
  };
  const speakerLabel = (key?: string) => {
    if (!key) return undefined;
    const sp = speakersRef.current[resolveSpeaker(key)];
    return sp ? sp.name || `Speaker ${sp.n}` : undefined;
  };

  const patchSpeaker = (key: string, patch: Partial<Speaker> | ((sp: Speaker) => Partial<Speaker>)) => {
    const k = resolveSpeaker(key);
    const sp = speakersRef.current[k];
    if (!sp) return;
    const p = typeof patch === "function" ? patch(sp) : patch;
    speakersRef.current = { ...speakersRef.current, [k]: { ...sp, ...p } };
    setSpeakers(speakersRef.current);
  };

  /** Give a new speaker the next number. Synchronous so a split commit numbers its runs in order. */
  const registerSpeaker = (key: string) => {
    const k = resolveSpeaker(key);
    if (speakersRef.current[k]) return k;
    const n = Object.keys(speakersRef.current).length + 1;
    speakersRef.current = { ...speakersRef.current, [k]: { n } };
    setSpeakers(speakersRef.current);
    return k;
  };

  const mergeSpeakers = useCallback((session: number, from: string, to: string) => {
    const a = `${session}:${from}`;
    const b = `${session}:${to}`;
    if (a === b) return;
    aliasRef.current[a] = b;
    const all = { ...speakersRef.current };
    const sa = all[a];
    const sb = all[b];
    if (sa && !sb) all[b] = sa;
    else if (sa && sb && !sb.name && sa.name) {
      all[b] = { ...sb, name: sa.name, notes: sa.notes, personId: sa.personId, auto: sa.auto, score: sa.score };
    }
    delete all[a];
    speakersRef.current = all;
    setSpeakers(all);
    setTurns((ts) => ts.map((t) => (t.speaker === a ? { ...t, speaker: b } : t)));
  }, []);

  // ---- voice recognition ---------------------------------------------------
  /** POST one sentence of audio to the voiceprint server. Resolves null if it fails. */
  const postVoice = <T,>(q: URLSearchParams, audio: Int16Array): Promise<T | null> =>
    fetch(`/api/voiceprints/identify?${q}`, {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream" },
      body: audio.slice().buffer,
    })
      .then((r) => (r.ok ? (r.json() as Promise<T>) : null))
      .catch(() => null);

  /** Query for a speaker: their server key, and saved people the user said they are not. */
  const voiceQuery = (k: string) => {
    const q = new URLSearchParams({ key: `${pageIdRef.current}:${k}` });
    const rejected = speakersRef.current[k]?.rejected;
    if (rejected?.length) q.set("exclude", rejected.join(","));
    return q;
  };

  /** Send one sentence of a speaker's audio; the server builds up their voiceprint and looks for a saved match. */
  const identify = (key: string, audio: Int16Array) => {
    const k = resolveSpeaker(key);
    if (!speakersRef.current[k]) return;
    void postVoice<VoiceResult>(voiceQuery(k), audio).then((d) => d && applyVoice(k, d));
  };

  /** Teach the app your voice from a sentence said while holding the talk button. */
  const learnMyVoice = (audio: Int16Array) => {
    void postVoice<{ myVoice: MyVoice | null }>(new URLSearchParams({ me: "learn" }), audio).then((d) => {
      if (d?.myVoice) setMyVoice(d.myVoice);
    });
  };

  const forgetMyVoice = () => {
    meKeysRef.current = {};
    fetchMyVoice({ method: "DELETE" }).then(setMyVoice, () => {});
  };

  /** Hands-free with your voice saved: was this sentence you? Falls back to its language. */
  const whoByVoice = async (
    lang: SpokenLang,
    meta: FinalMeta,
  ): Promise<Decided> => {
    const byLang = lang === "them" ? "them" : "me";
    const k = meta.speaker ? resolveSpeaker(`${meta.session}:${meta.speaker}`) : null;
    const known = k ? meKeysRef.current[k] : undefined;
    if (known === true) return { who: "me", voice: null, sent: false };
    if (!meta.audio) return { who: known === false ? "them" : byLang, voice: null, sent: false };
    const voice = await Promise.race([
      postVoice<VoiceResult>(k ? voiceQuery(k) : new URLSearchParams(), meta.audio),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), VOICE_CHECK_TIMEOUT_MS)),
    ]);
    // Even if it timed out, the clip reached the server: don't send it again.
    if (known === false || !voice?.me) return { who: known === false ? "them" : byLang, voice, sent: true };
    if (k && voice.me.settled) meKeysRef.current[k] = voice.me.isMe;
    return { who: voice.me.isMe ? "me" : "them", voice, sent: true };
  };

  /** Apply what the voiceprint server heard to one of their speakers. */
  const applyVoice = (k: string, d: VoiceResult) => {
    patchSpeaker(k, (cur) => {
      const next: Partial<Speaker> = { seconds: d.seconds };
      // A name the user typed always wins over a voice match.
      if (d.match && !cur.personId && !cur.name && !cur.rejected?.includes(d.match.id)) {
        Object.assign(next, {
          name: d.match.name,
          notes: d.match.notes,
          personId: d.match.id,
          auto: true,
          score: d.match.score,
        });
      }
      return next;
    });
  };

  const saveSpeaker = async (key: string, edit: SpeakerEdit) => {
    const k = resolveSpeaker(key);
    const sp = speakersRef.current[k];
    if (!sp) return;
    const serverKey = `${pageIdRef.current}:${k}`;
    let personId = sp.personId;
    if (personId) {
      // Already saved: update the label, and strengthen the voiceprint with what was heard since.
      const r = await fetch(`/api/voiceprints/${personId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: edit.name, notes: edit.notes }),
      }).catch(() => null);
      if (!r?.ok) {
        const d = await r?.json().catch(() => ({}));
        throw new Error(d?.error ?? "Couldn't save the changes. Check the app is still running and try again.");
      }
      if ((sp.seconds ?? 0) >= 2) {
        await fetch("/api/voiceprints", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ key: serverKey, id: personId, name: edit.name, notes: edit.notes }),
        }).catch(() => null);
      }
    } else if (edit.remember && edit.name) {
      const r = await fetch("/api/voiceprints", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: serverKey, name: edit.name, notes: edit.notes }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? `Couldn't save their voice (HTTP ${r.status}).`);
      personId = d.person.id;
    }
    patchSpeaker(k, { name: edit.name || sp.name, notes: edit.notes, personId, auto: false });
    fetchPeople().then(setPeople, () => {});
  };

  const notThem = (key: string) => {
    patchSpeaker(key, (sp) => ({
      rejected: [...(sp.rejected ?? []), ...(sp.personId ? [sp.personId] : [])],
      name: undefined,
      notes: undefined,
      personId: undefined,
      auto: false,
      score: undefined,
    }));
  };

  const forgetPerson = async (p: Person) => {
    await fetch(`/api/voiceprints/${p.id}`, { method: "DELETE" }).catch(() => null);
    const all = { ...speakersRef.current };
    for (const [k, sp] of Object.entries(all)) {
      if (sp.personId !== p.id) continue;
      all[k] = sp.auto
        ? { ...sp, name: undefined, notes: undefined, personId: undefined, auto: false, score: undefined }
        : { ...sp, personId: undefined };
    }
    speakersRef.current = all;
    setSpeakers(all);
    fetchPeople().then(setPeople, () => {});
  };

  const contextFor = (excludeId?: number): ContextLine[] =>
    turnsRef.current
      .filter((t) => t.id !== excludeId && t.status === "done" && t.translation)
      .slice(-8)
      .map(({ who, source, translation, speaker }) => ({
        who,
        source,
        translation,
        speaker: speaker ? speakerWithNotes(speaker) : undefined,
      }));
  const speakerWithNotes = (key: string) => {
    const label = speakerLabel(key);
    const notes = speakersRef.current[resolveSpeaker(key)]?.notes;
    return label && notes ? `${label}: ${notes}` : label;
  };

  // ---- live drafts ---------------------------------------------------------
  // While anyone is still talking (them, or you holding the button), keep translating the partial
  // transcript so it can be read as it's said, and corrected as the transcript firms up. One request
  // at a time: when it finishes, the newest partial (if it changed) gets the next one.
  const resetDraft = useCallback(() => {
    const d = draftRef.current;
    for (const j of d.jobs) if (!j.settled) j.ctrl.abort();
    if (d.timer) clearTimeout(d.timer);
    draftRef.current = emptyDraft();
    setDraft(null);
  }, []);

  const startDraftJob = (text: string, dir: Direction): DraftJob => {
    const ctrl = new AbortController();
    const job: DraftJob = { dir, src: text, out: "", settled: false, failed: false, ctrl, sink: null, promise: null! };
    job.promise = streamTranslation(
      { lang: lang.slug, text, direction: dir, context: contextFor(), notes: notesRef.current, partial: true },
      (soFar) => {
        job.out = soFar;
        job.sink?.(soFar);
      },
      ctrl.signal,
    ).then(
      (out) => {
        job.out = out;
        job.settled = true;
        return out;
      },
      (err: unknown) => {
        job.failed = job.settled = true;
        throw err;
      },
    );
    return job;
  };

  const pumpDraft = useCallback(() => {
    const d = draftRef.current;
    const p = d.pending;
    const newest = d.jobs[d.jobs.length - 1];
    if (!p || d.timer || (newest && !newest.settled)) return;
    if (newest && newest.dir === p.dir && norm(newest.src) === norm(p.text)) {
      d.pending = null;
      return;
    }
    const wait = d.startedAt + DRAFT_MIN_GAP_MS - Date.now();
    if (wait > 0) {
      d.timer = setTimeout(() => {
        d.timer = null;
        if (draftRef.current === d) pumpDraft();
      }, wait);
      return;
    }
    d.pending = null;
    d.startedAt = Date.now();
    const job = startDraftJob(p.text, p.dir);
    d.jobs = [...d.jobs.slice(-2), job];
    // Keep showing the previous draft until the new one is at least as long, so the text doesn't flicker.
    const show = (t: string, force = false) => {
      if (draftRef.current !== d || d.jobs[d.jobs.length - 1] !== job) return;
      if (force || d.shownDir !== job.dir || t.length >= d.shown.length) {
        d.shown = t;
        d.shownDir = job.dir;
        setDraft({ text: t, dir: job.dir });
      }
    };
    job.sink = (t) => show(t);
    job.promise
      .then(
        (out) => show(out, true),
        () => {
          /* aborted or failed: a draft is best-effort, the final translation reports errors */
        },
      )
      .finally(() => {
        if (draftRef.current === d) pumpDraft();
      });
  }, [lang.slug]);

  const requestDraft = useCallback(
    (text: string, dir: Direction) => {
      draftRef.current.pending = { text, dir };
      pumpDraft();
    },
    [pumpDraft],
  );

  /** Detach a live draft made from exactly these words (and this way round, if given) so a turn can take it over. */
  const claimDraft = (text: string, dir?: Direction): DraftJob | null => {
    const d = draftRef.current;
    const job =
      [...d.jobs].reverse().find((j) => !j.failed && (!dir || j.dir === dir) && norm(j.src) === norm(text)) ?? null;
    if (job) {
      job.sink = null;
      d.jobs = d.jobs.filter((j) => j !== job); // so resetDraft doesn't abort it
    }
    return job;
  };

  // ---- audio out ---------------------------------------------------------
  // Nothing plays while you're holding the talk button: a sentence finished mid-hold waits for release.
  const releaseWaiters = useRef<(() => void)[]>([]);
  const untilReleased = () =>
    talkingRef.current ? new Promise<void>((resolve) => releaseWaiters.current.push(resolve)) : Promise.resolve();
  useEffect(() => {
    if (talking) return;
    const waiting = releaseWaiters.current;
    releaseWaiters.current = [];
    waiting.forEach((resolve) => resolve());
  }, [talking]);

  /** Queue something to be spoken. The mic pauses while it plays so it doesn't hear itself. */
  const enqueuePlay = useCallback((play: () => Promise<void>, turnId?: number) => {
    const gen = playGeneration.current;
    playQueue.current = playQueue.current.then(async () => {
      if (gen !== playGeneration.current) return; // interrupted since queued
      await untilReleased();
      if (gen !== playGeneration.current) return;
      setSpeaking(true);
      setPlayingId(turnId ?? null);
      try {
        await play();
      } finally {
        stopCurrent.current = null;
        setSpeaking(false);
        setPlayingId(null);
        setReading(null);
      }
    });
  }, []);

  /** Speak a translation in their language, in your ElevenLabs voice, lighting up each word as it's said. */
  const speakTheirs = useCallback(
    (text: string, turnId?: number) => {
      enqueuePlay(async () => {
        const voice = voiceIdRef.current;
        if (!voice) {
          setError("Pick one of your ElevenLabs voices first.");
          return;
        }
        const playback = playSpeech({ lang: lang.slug, voiceId: voice, text }, (char) => {
          if (turnId) setReading({ id: turnId, char });
        });
        stopCurrent.current = playback.stop;
        await playback.done.catch((err: Error) => setError(err.message));
      }, turnId);
    },
    [enqueuePlay, lang.slug],
  );

  /** Read their translated words aloud in the browser's English voice, following along word by word. */
  const speakEnglish = useCallback(
    (text: string, turnId?: number) => {
      if (typeof speechSynthesis === "undefined") return;
      enqueuePlay(
        () =>
          new Promise<void>((resolve) => {
            const u = new SpeechSynthesisUtterance(text);
            u.lang = "en-US";
            // Word boundaries come from the voice; some network voices send none, and then nothing lights up.
            u.onboundary = (e) => {
              if (turnId && e.name !== "sentence") setReading({ id: turnId, char: e.charIndex });
            };
            u.onend = u.onerror = () => resolve();
            stopCurrent.current = () => {
              speechSynthesis.cancel();
              resolve();
            };
            speechSynthesis.speak(u);
          }),
      );
    },
    [enqueuePlay],
  );

  const interruptPlayback = useCallback(() => {
    playGeneration.current++;
    stopCurrent.current?.();
  }, []);

  // ---- turns: translating and speaking ------------------------------------
  /** Create a turn. `committed`: its words are final (false for a sentence put up while still talking). */
  const addTurn = (turn: Turn, committed: boolean) => {
    workRef.current.set(turn.id, { rev: 0, who: turn.who, committed, spoken: false, out: null });
    setTurns((ts) => [...ts, { ...turn, at: turn.at ?? Date.now() }]);
  };

  const removeTurns = (ids: number[]) => {
    if (!ids.length) return;
    for (const id of ids) {
      const w = workRef.current.get(id);
      if (w) w.rev++; // a translation still streaming for it stops landing
      workRef.current.delete(id);
    }
    setTurns((ts) => ts.filter((t) => !ids.includes(t.id)));
  };

  /** Let a turn take over a live draft (finished or still streaming); it becomes the turn's translation. */
  function adoptDraft(job: DraftJob, onText: (soFar: string) => void): Promise<string> {
    job.sink = onText;
    if (job.out) onText(job.out);
    return job.promise.then((out) => {
      if (!out) throw new Error("Empty draft");
      return out;
    });
  }

  /** Translate a turn (or finish the draft it took over), then speak it once it's due. */
  function runTurn(id: number, text: string, job?: DraftJob | null) {
    const w = workRef.current.get(id);
    if (!w) return;
    const rev = ++w.rev;
    w.out = null;
    const session = pauseCount.current;
    const direction: Direction = w.who === "them" ? "to-en" : "from-en";
    const onText = (soFar: string) => {
      if (w.rev === rev) updateTurn(id, { translation: soFar });
    };
    const fresh = () =>
      streamTranslation({ lang: lang.slug, text, direction, context: contextFor(id), notes: notesRef.current }, onText);
    // If the draft fails, translate the sentence afresh.
    (job ? adoptDraft(job, onText).catch(fresh) : fresh())
      .then((out) => {
        if (w.rev !== rev) return; // its words changed meanwhile
        updateTurn(id, { translation: out, status: "done", draft: undefined });
        w.out = out;
        // Paused while it was translating: keep the text, don't start talking.
        if (session !== pauseCount.current) w.spoken = true;
        speakWhenDue(id);
      })
      .catch((err: Error) => {
        if (w.rev === rev) updateTurn(id, { status: "error", error: err.message });
      });
  }

  /** A turn's words (or side) changed: translate it again, with the old translation greyed meanwhile. */
  function retranslate(id: number, text: string, keepOld: boolean) {
    setTurns((ts) =>
      ts.map((t) =>
        t.id === id
          ? {
              ...t,
              source: text,
              status: "translating",
              error: undefined,
              translation: "",
              draft: keepOld ? t.translation || t.draft : undefined,
            }
          : t,
      ),
    );
    runTurn(id, text);
  }

  /**
   * Speak a finished translation once its words are final: yours in their language, theirs in English
   * if asked. Theirs waits for the end of the stretch of speech, so reading aloud (which pauses the
   * mic) never cuts them off mid-flow.
   */
  function speakWhenDue(id: number) {
    const w = workRef.current.get(id);
    if (!w || !w.committed || w.spoken || w.out === null) return;
    w.spoken = true;
    if (!w.out) return;
    if (w.who === "me") speakTheirs(w.out, id);
    else if (readEnglishRef.current) speakEnglish(w.out, id);
  }

  const retryTurn = (t: Turn) => {
    const w = workRef.current.get(t.id);
    if (w) w.spoken = false;
    else workRef.current.set(t.id, { rev: 0, who: t.who, committed: true, spoken: false, out: null });
    updateTurn(t.id, { status: "translating", error: undefined, translation: "" });
    runTurn(t.id, t.source);
  };

  // ---- their speech, one sentence at a time (see lib/sentences.ts) --------
  /** Give a finished sentence of theirs its own bubble while they keep talking. */
  const lockSentence = (text: string) => {
    const id = nextId.current++;
    const job = claimDraft(text, "to-en");
    // The live draft covered this sentence and the start of the next: start it again on just the rest.
    resetDraft();
    const pending = micModeRef.current === "auto" && !!myVoiceRef.current?.ready;
    addTurn({ id, who: "them", source: text, translation: job?.out ?? "", status: "translating", pending }, false);
    sentencesRef.current.add(id, text);
    runTurn(id, text, job);
  };

  const handleInterim = (text: string, lang: SpokenLang | null) => {
    if (!text || !lang) {
      setHeard(null);
      return;
    }
    if (lang === "en" || talkingRef.current) {
      // Your words: one bubble when you finish.
      setHeard({ text, lang });
      requestDraft(text, dirOf(lang));
      return;
    }
    const u = sentencesRef.current.update(text);
    if (!u) return;
    if (u.reopen.length) {
      removeTurns(u.reopen.map((l) => l.id));
      resetDraft();
    }
    for (const l of u.revise) retranslate(l.id, l.text, true);
    for (const sentence of u.lock) lockSentence(sentence);
    setHeard({ text: u.rest, lang });
    requestDraft(u.rest, dirOf(lang));
  };

  const handleCommitted = (mode: Mode) => {
    if (mode !== "en") sentencesRef.current.commit();
  };

  // ---- speech in ---------------------------------------------------------
  const handleFinal = useCallback(
    (text: string, lang: SpokenLang, meta: FinalMeta) => {
      // Anything said while holding the button is you: it teaches the app your voice.
      if (meta.mode === "en" && meta.audio) learnMyVoice(meta.audio);
      const dir = dirOf(lang);
      // What the live bubble was showing, to keep on screen until the translation catches up.
      const d = draftRef.current;
      const newest = d.jobs[d.jobs.length - 1];
      const shown = { src: newest?.src ?? "", text: d.shown, dir: d.shownDir };
      // Their last sentence can land just after you press the talk button: leave your live draft alone.
      const otherSide = (d.pending?.dir ?? newest?.dir ?? dir) !== dir;

      // Theirs: one bubble per sentence, reusing the bubbles put up while it was said. Yours (talk
      // button): one bubble per stretch, as before. A sentence with no bubble yet takes over a live
      // draft made from exactly its words, if there is one, so it needn't be translated again.
      const theirs = meta.mode !== "en";
      const slots = (theirs ? splitSentences(text) : [text]).map((s) => {
        const claim = theirs ? sentencesRef.current.claim(s) : null;
        return { text: s, claim, id: claim?.id ?? nextId.current++, job: claim ? null : claimDraft(s) };
      });
      removeTurns(slots.flatMap((s) => s.claim?.absorbed ?? []));
      if (theirs && meta.last) {
        // Bubbles left over had no sentence in the final transcript.
        removeTurns(sentencesRef.current.leftovers().map((l) => l.id));
      }
      if (!otherSide) {
        resetDraft();
        setHeard(null);
      }

      const voiceCheck = meta.mode === "auto" && !!myVoiceRef.current?.ready;
      const guess = lang === "them" ? "them" : "me";
      // Put new sentences on screen now, so they stay in order with whatever is said next.
      slots.forEach((s, i) => {
        if (s.claim) return;
        const carried =
          i === slots.length - 1 && !s.job && shown.dir === dir && shown.text && norm(s.text).startsWith(norm(shown.src))
            ? shown.text
            : undefined;
        const early = s.job && s.job.dir === dir ? s.job.out : "";
        addTurn(
          { id: s.id, who: guess, source: s.text, translation: early, status: "translating", draft: carried, pending: voiceCheck },
          true,
        );
      });

      const decided = voiceCheck
        ? whoByVoice(lang, meta)
        : Promise.resolve<Decided>({ who: guess, voice: null, sent: false });

      const settle = ({ who, voice, sent }: Decided) => {
        const speaker =
          who === "them" && meta.speaker ? registerSpeaker(`${meta.session}:${meta.speaker}`) : undefined;
        // The voice check already sent this audio for their speaker; otherwise send it now.
        if (speaker && voice) applyVoice(speaker, voice);
        else if (speaker && meta.audio && !sent) identify(speaker, meta.audio);
        const whoDir: Direction = who === "them" ? "to-en" : "from-en";
        for (const s of slots) {
          const w = workRef.current.get(s.id);
          if (!w) continue; // cleared meanwhile
          const sideChanged = w.who !== who;
          w.who = who;
          w.committed = true;
          updateTurn(s.id, { who, speaker, pending: undefined });
          if (s.claim) {
            // Already up: translate again only if the final words or the side differ.
            if (s.claim.changed || sideChanged) retranslate(s.id, s.text, !sideChanged);
            else speakWhenDue(s.id);
            continue;
          }
          const job = s.job?.dir === whoDir ? s.job : null;
          if (s.job && !job && !s.job.settled) s.job.ctrl.abort();
          if (sideChanged) updateTurn(s.id, { translation: "", draft: undefined });
          runTurn(s.id, s.text, job);
        }
      };
      turnQueue.current = turnQueue.current.then(() => decided).then(settle, () => {});
    },
    [updateTurn, resetDraft],
  );


  const handleFinalRef = useRef(handleFinal);
  handleFinalRef.current = handleFinal;
  const handleInterimRef = useRef(handleInterim);
  handleInterimRef.current = handleInterim;
  const handleCommittedRef = useRef(handleCommitted);
  handleCommittedRef.current = handleCommitted;
  const mergeSpeakersRef = useRef(mergeSpeakers);
  mergeSpeakersRef.current = mergeSpeakers;

  useEffect(() => {
    const l = new ScribeListener({
      onFinal: (text, lang, meta) => handleFinalRef.current(text, lang, meta),
      onSpeakersMerged: (session, from, to) => mergeSpeakersRef.current(session, from, to),
      onInterim: (text, lang) => handleInterimRef.current(text, lang),
      onCommitted: (mode) => handleCommittedRef.current(mode),
      onError: (msg) => setError(msg),
      onActive: (mode) => {
        setMicMode(mode);
        // Back up after a dropped connection: the "lost the connection" message no longer applies.
        if (mode) setError((e) => (e?.startsWith("Lost the connection to speech-to-text") ? null : e));
      },
    }, lang);
    listenerRef.current = l;
    return () => l.release();
  }, []);

  useEffect(() => {
    listenerRef.current?.setOnlyTwo(onlyTwo);
  }, [onlyTwo]);

  // Decide what the mic should be listening for.
  useEffect(() => {
    if (demoRef.current) return;
    const want: Mode | null = !on
      ? null
      : talking
        ? "en"
        : speaking
          ? null // don't transcribe our own voice coming out of the speakers
          : handsFree
            ? "auto"
            : "them";
    if (on) listenerRef.current?.set(want);
    else listenerRef.current?.release();
  }, [on, talking, speaking, handsFree]);

  // ---- push to talk ------------------------------------------------------
  const startTalking = useCallback(() => {
    if (!on) return;
    setError(null);
    unlockAudio(); // a press, so your reply can play when you let go
    interruptPlayback();
    resetDraft();
    setTalking(true);
  }, [on, interruptPlayback, resetDraft]);
  // The talk button works held (release to send) or tapped (tap again to send).
  const pressStart = useRef(0);
  const latched = useRef(false);
  const [tapped, setTapped] = useState(false);
  const lastKeyUp = useRef(0);
  const spaceHeld = useRef(false);
  const latch = () => {
    latched.current = true;
    setTapped(true);
  };
  const stopTalking = useCallback(() => {
    latched.current = false;
    setTapped(false);
    setTalking(false);
  }, []);

  // Hold Space to talk, unless Space belongs to whatever has focus (a switch, a menu, a field, a dialog).
  useEffect(() => {
    const ours = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (!el || el === document.body) return true;
      // The talk button, but not Stop playback (it shares the slot): Space there presses it.
      if (el.closest(".talk:not(.stop-playback)")) return true;
      return !el.closest("input, textarea, select, button, a, [contenteditable], [role], [data-slot]");
    };
    const down = (e: KeyboardEvent) => {
      // Not while reconnecting: the talk button is disabled then too.
      if (e.code !== "Space" || !on || !micModeRef.current || !ours(e)) return;
      e.preventDefault();
      if (e.repeat) return;
      spaceHeld.current = true;
      startTalking();
    };
    const up = (e: KeyboardEvent) => {
      if (e.code !== "Space" || !spaceHeld.current) return;
      spaceHeld.current = false;
      e.preventDefault();
      lastKeyUp.current = Date.now();
      stopTalking();
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", stopTalking);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", stopTalking);
    };
  }, [on, startTalking, stopTalking]);

  const toggleOn = (next: boolean) => {
    setError(null);
    focusAfter.current = next ? "talk" : "start";
    if (next) {
      setStarted(true);
      unlockAudio();
    }
    if (!next) {
      pauseCount.current++;
      interruptPlayback();
      resetDraft();
      setHeard(null);
      stopTalking();
    }
    setOn(next);
  };

  useEffect(() => {
    const target = focusAfter.current;
    focusAfter.current = null;
    if (target) document.querySelector<HTMLElement>(target === "talk" ? ".talk" : ".start")?.focus();
  }, [on]);

  // ---- render ------------------------------------------------------------
  const status: { tone: string; text: string; more?: string } = !on
    ? { tone: "off", text: started ? "Paused" : "Ready" }
    : talking
      ? { tone: "me", text: micMode === "en" ? "Listening to you" : "Connecting…" }
      : speaking
        ? { tone: "speak", text: playingId ? `Speaking ${lang.name}` : "Reading English aloud" }
        : !micMode
          ? { tone: "warn", text: error ? "Reconnecting…" : "Connecting…" }
          : micMode === "auto"
            ? { tone: "them", text: "Listening", more: " · both of you" }
            : { tone: "them", text: `Listening for ${lang.name}` };

  const talkLabel = talking ? (tapped ? "Tap to translate" : "Release to translate") : "Talk in English";
  const lastDone = [...turns].reverse().find((t) => t.status === "done");
  /** Archive this scene: it stays open, and leaves the main list until a new line is added. */
  const archiveThis = () => {
    setArchived(true);
    scene?.onArchive?.();
    toast("Scene archived", {
      description: "It's in Archived scenes. Add a line and it comes back.",
      action: { label: "Undo", onAction: () => setArchived(false) },
    });
  };
  const speakerOf = (t: Turn) => (t.speaker ? speakers[resolveSpeaker(t.speaker)] : undefined);
  // Lines in a row from the same person make one speech, under one name and time.
  const speeches = groupSpeeches(
    turns,
    (t) => (t.pending ? "pending" : t.who === "me" ? "me" : `them:${t.speaker ? resolveSpeaker(t.speaker) : ""}`),
    (t) => t.at,
  );

  return (
    <main className="app">
      <header className={cn("top", scene && "scene-top")}>
        {scene && title ? (
          <>
            <a
              href={scene.backHref}
              className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "back no-underline")}
              aria-label="All scenes"
            >
              <ChevronLeft aria-hidden />
            </a>
            <div className="scene-heading">
              <h1 className="m-0 min-w-0">
                <ButtonPrimitive
                  className={cn("scene-name", title.source === "none" && "untitled")}
                  aria-label={`${title.text}. Rename scene`}
                  onClick={() => setRenaming(true)}
                >
                  <span>{title.text}</span>
                  <Pencil aria-hidden />
                </ButtonPrimitive>
              </h1>
              <p className="scene-meta">
                <ActBadge act={sceneAct ?? scene.act} size="sm" />
                <span className="scene-meta-act">{(sceneAct ?? scene.act).name}</span>
                <span aria-hidden>·</span>
                <span className="whitespace-nowrap">{lang.name} ⇄ English</span>
                {(archived || actArchived) && <span className="archived-tag">Archived</span>}
              </p>
            </div>
          </>
        ) : (
          <LanguageMenu current={lang} hasConversation={turns.length > 0} />
        )}
        <Dialog presentation="auto" open={settingsOpen} onOpenChange={setSettingsOpen}>
          <DialogTrigger
            className={buttonVariants({ variant: "outline", size: "icon" })}
            aria-label={scene ? "Scene settings" : "Conversation settings"}
          >
            <Settings2 aria-hidden />
          </DialogTrigger>
          <DialogBackdrop className="dialog-backdrop" />
          <DialogContent className="dialog" initialFocus="content">
            <div className="dialog-head">
              <div className="flex flex-col gap-1.5">
                <DialogTitle className="dialog-title">{scene ? "Scene settings" : "Conversation settings"}</DialogTitle>
                <DialogDescription className="dialog-desc">
                  {scene ? "This scene, and the act it belongs to." : "How your replies sound and who you're talking to."}
                </DialogDescription>
              </div>
              <DialogClose className={buttonVariants({ variant: "ghost", size: "icon" })} aria-label="Close settings">
                <X aria-hidden />
              </DialogClose>
            </div>
            {scene ? (
              <>
                <div className="act-row">
                  <div className="act-row-top">
                  <ActBadge act={sceneAct ?? scene.act} />
                  <span className="act-row-text">
                    <span className="setting-label">{(sceneAct ?? scene.act).name}</span>
                    <small>{lang.name} ⇄ English</small>
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-11"
                    aria-label={`Edit ${(sceneAct ?? scene.act).name}`}
                    onClick={() => {
                      setSettingsOpen(false);
                      setEditingAct(true);
                    }}
                  >
                    <Pencil aria-hidden />
                    Edit act
                  </Button>
                  </div>
                  <p className="act-row-notes">{(sceneAct ?? scene.act).notes || "No notes yet."}</p>
                </div>
                <div className="scene-actions">
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-11"
                    onClick={() => {
                      setSettingsOpen(false);
                      setRenaming(true);
                    }}
                  >
                    <Pencil aria-hidden />
                    Rename
                  </Button>
                  {(scene.moveTargets?.length ?? 0) > 0 && !archived && !actArchived && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-11"
                      onClick={() => {
                        setSettingsOpen(false);
                        setMoving(true);
                      }}
                    >
                      <FolderInput aria-hidden />
                      Move…
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-11"
                    onClick={() => {
                      setSettingsOpen(false);
                      if (actArchived) {
                        setActArchived(false);
                        toast(`Unarchived ${(sceneAct ?? scene.act).name}`, { description: "Its scenes are back in the list." });
                      } else if (archived) setArchived(false);
                      else archiveThis();
                    }}
                  >
                    {archived || actArchived ? <ArchiveRestore aria-hidden /> : <Archive aria-hidden />}
                    {actArchived ? "Unarchive act" : archived ? "Unarchive" : "Archive"}
                  </Button>
                </div>
                <div className="settings-section">
                  <Button
                    variant="destructive"
                    className="self-start"
                    onClick={() => {
                      setSettingsOpen(false);
                      setDeleting(true);
                    }}
                  >
                    <Trash2 aria-hidden />
                    Delete scene…
                  </Button>
                </div>
                <div className="settings-section">
                  <div className="setting-row">
                    <span>
                      <span className="setting-label">App settings</span>
                      <small>Your voice, read-aloud and saved voices, for every act.</small>
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-11"
                      onClick={() => {
                        setSettingsOpen(false);
                        setAppOpen(true);
                      }}
                    >
                      <Settings aria-hidden />
                      Open
                    </Button>
                  </div>
                </div>
              </>
            ) : (
              <>
            <Field className="field">
              <FieldLabel>Voice for your replies</FieldLabel>
              <Select
                items={voices.map((v) => ({ value: v.id, label: v.name }))}
                value={voiceId}
                onValueChange={(value) => {
                  const id = (value as string | null) ?? null;
                  setVoiceId(id);
                  if (id) save(VOICE_KEY, id);
                }}
                placeholder={voices.length ? "Pick a voice" : "Loading voices…"}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {voices.map((v) => (
                    <SelectItem key={v.id} value={v.id}>
                      {v.name}
                      {v.category === "premade" ? <small> · stock</small> : null}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldDescription>Your replies are spoken in {lang.name} in this voice.</FieldDescription>
            </Field>
            <Field className="field switch-field">
              <FieldLabel>Read English to me</FieldLabel>
              <Switch
                checked={readEnglish}
                onCheckedChange={(next) => {
                  setReadEnglish(next);
                  save(READ_EN_KEY, next ? "1" : "0");
                }}
              >
                <SwitchThumb />
              </Switch>
              <FieldDescription>Also speak their words aloud once translated.</FieldDescription>
            </Field>
            <Field className="field switch-field">
              <FieldLabel>Only {lang.name} + English</FieldLabel>
              <Switch
                checked={onlyTwo}
                onCheckedChange={(next) => {
                  setOnlyTwo(next);
                  save(ONLY_TWO_KEY, next ? "1" : "0");
                }}
              >
                <SwitchThumb />
              </Switch>
              <FieldDescription>Stops speech-to-text guessing other languages. Turn off if someone switches to a third.</FieldDescription>
            </Field>
            <Field className="field">
              <FieldLabel>Who am I talking to?</FieldLabel>
              <Textarea
                value={notes}
                rows={2}
                placeholder={lang.notesPlaceholder}
                onValueChange={(value) => {
                  setNotes(value);
                  save(NOTES_KEY, value);
                }}
              />
              <FieldDescription>Helps the translator choose the right pronouns and politeness.</FieldDescription>
            </Field>
            {(myVoice || people.length > 0) && (
              <div className="settings-section">
                <MyVoiceStatus voice={myVoice} onForget={forgetMyVoice} />
                <SavedPeople people={people} onForget={forgetPerson} />
              </div>
            )}
            {turns.length > 0 && (
              <div className="settings-section">
                <ConfirmButton
                  title="Clear this conversation?"
                  description="Every message on screen is removed. Saved voices stay."
                  confirm="Clear conversation"
                  onConfirm={() => {
                    workRef.current.clear();
                    sentencesRef.current.clear();
                    setTurns([]);
                  }}
                  className="h-11 self-start"
                >
                  Clear conversation
                </ConfirmButton>
              </div>
            )}
              </>
            )}
          </DialogContent>
        </Dialog>
      </header>

      {scene && title && (
        <RenameDialog
          open={renaming}
          onOpenChange={setRenaming}
          title={title.text}
          source={title.source}
          onSave={(t) => setTitle(t ? { text: t, source: "user" } : { text: scene.title, source: "none" })}
        />
      )}
      {scene && (
        <>
          <MoveDialog
            open={moving}
            onOpenChange={setMoving}
            sceneTitle={title?.text ?? ""}
            from={sceneAct}
            targets={(scene.moveTargets ?? []).filter((a) => a.id !== sceneAct?.id).concat(sceneAct && sceneAct.id !== scene.act.id ? [scene.act] : [])}
            now={Date.now()}
            onMove={(actId) => {
              const before = sceneAct;
              const to = [scene.act, ...(scene.moveTargets ?? [])].find((a) => a.id === actId);
              setSceneAct(to);
              scene.onMove?.(actId);
              toast(`Moved to ${to?.name}`, {
                description: "New translations use that act's notes.",
                action: { label: "Undo", onAction: () => setSceneAct(before) },
              });
            }}
          />
          <ActSheet
            open={editingAct}
            onOpenChange={setEditingAct}
            act={sceneAct ?? scene.act}
            onSave={(d) => {
              setSceneAct({ ...(sceneAct ?? scene.act), ...d });
              toast("Act saved", { description: "New translations in this scene use it straight away." });
            }}
          />
          <DeleteSceneDialog
            open={deleting}
            onOpenChange={setDeleting}
            title={title?.text ?? ""}
            lineCount={scene.lineCount ?? turns.length}
            canArchive={!archived && !actArchived}
            onDelete={() => scene.onDelete?.()}
            onArchive={archiveThis}
          />
          <ToastRegion toaster={toast} className="toasts">
            {() => (
              <Toast className="toast">
                <div className="toast-text">
                  <ToastTitle className="toast-title" />
                  <ToastDescription className="toast-desc" />
                </div>
                <ToastAction className={cn(buttonVariants({ variant: "outline", size: "sm" }), "h-11")} />
              </Toast>
            )}
          </ToastRegion>
          <AppSettingsSheet
            open={appOpen}
            onOpenChange={setAppOpen}
            voices={voices}
            voiceId={voiceId}
            onVoice={(id) => {
              setVoiceId(id);
              save(VOICE_KEY, id);
            }}
            readEnglish={readEnglish}
            onReadEnglish={(next) => {
              setReadEnglish(next);
              save(READ_EN_KEY, next ? "1" : "0");
            }}
            myVoice={myVoice}
            people={people}
            onForgetMe={forgetMyVoice}
            onForgetPerson={forgetPerson}
            backupHref="/api/backup"
          />
        </>
      )}

      <SpeakerDialog
        speakerKey={editing ? resolveSpeaker(editing) : null}
        examples={{ name: lang.nameExample, notes: lang.notesPlaceholder }}
        speaker={editing ? (speakers[resolveSpeaker(editing)] ?? null) : null}
        onSave={(edit) => saveSpeaker(editing!, edit)}
        onNotThem={() => {
          if (editing) notThem(editing);
        }}
        onClose={() => setEditing(null)}
      />

      <ScrollArea stickToEnd className="transcript">
        <ScrollAreaViewport role="region" aria-label="Conversation" tabIndex={0}>
          <ScrollAreaContent>
            {turns.length === 0 && !heard && (
              <div className="empty">
                <span className="empty-icon" aria-hidden>
                  {on ? <Ear /> : <Mic />}
                </span>
                {on ? (
                  <>
                    <strong>{handsFree ? "Listening to both of you" : `Listening for ${lang.name}`}</strong>
                    <p className="m-0">
                      {handsFree
                        ? "Just talk. The app works out who is speaking."
                        : `Their ${lang.name} appears here in English. Hold the button to answer.`}
                    </p>
                  </>
                ) : (
                  <>
                    <strong>Ready when you are</strong>
                    <p className="m-0">
                      Tap Start and let them talk. Their {lang.name} appears here in English, and your replies are
                      spoken in {lang.name} in your voice.
                    </p>
                  </>
                )}
              </div>
            )}
            {speeches.map((g, gi) => {
              const first = g[0];
              const prev = gi > 0 ? speeches[gi - 1][speeches[gi - 1].length - 1] : undefined;
              const newDay = first.at !== undefined && (prev?.at === undefined || daysAgo(prev.at, first.at) !== 0);
              const sp = speakerOf(first);
              return (
                <Fragment key={first.id}>
                  {newDay && (
                    <p className="day-sep">
                      <span>{dayLabel(first.at!, Date.now())}</span>
                    </p>
                  )}
                  <section className={`speech ${first.who}`}>
                    <div className="speech-head">
                      {first.pending ? (
                        <span className="who-tag">Someone</span>
                      ) : first.who === "me" ? (
                        <span className="who-tag">You</span>
                      ) : sp ? (
                        <ButtonPrimitive
                          className={`speaker spk-${(sp.n - 1) % SPEAKER_COLORS}`}
                          aria-label={
                            sp.name
                              ? `${sp.name}${sp.auto ? ", recognised by voice" : ""}. Edit speaker`
                              : `Speaker ${sp.n}. Name this speaker`
                          }
                          onClick={() => setEditing(resolveSpeaker(first.speaker!))}
                        >
                          {sp.auto && <AudioLines aria-hidden />}
                          <span className="speaker-name">{sp.name || `Speaker ${sp.n}`}</span>
                          <Pencil aria-hidden />
                        </ButtonPrimitive>
                      ) : (
                        <span className="who-tag">Them</span>
                      )}
                      {first.at !== undefined && (
                        <time className="speech-time" dateTime={new Date(first.at).toISOString()} title={fullTime(first.at)}>
                          {clockTime(first.at)}
                        </time>
                      )}
                    </div>
                    {g.map((t) => {
                      const playing = playingId === t.id;
                      const readingThis = reading?.id === t.id && t.status === "done";
                      const mainLang = t.who === "them" ? "en" : lang.code;
                      const sourceLang = t.who === "them" ? lang.code : "en";
                      const hasHead = t.status === "translating";
                      const canPlay = t.who === "me" && t.status === "done";
                      return (
                        <article
                          key={t.id}
                          className={cn("turn line", t.who, t.status === "error" && "error")}
                          title={t.at !== undefined ? fullTime(t.at) : undefined}
                        >
                          {hasHead && (
                            <div className="line-head">
                              {t.status === "translating" && (
                                <span className="phase translating">
                                  <Progress value={null} className="phase-progress" aria-hidden>
                                    <ProgressTrack>
                                      <ProgressIndicator />
                                    </ProgressTrack>
                                  </Progress>
                                  Translating…
                                </span>
                              )}
                            </div>
                          )}
                          {t.status === "error" ? (
                            <div className="turn-error" title={t.error} role="alert">
                              <strong>
                                <AlertCircle aria-hidden />
                                Couldn&apos;t translate this.
                              </strong>
                              <small>{plainError(t.error ?? "")}</small>
                            </div>
                          ) : t.status === "translating" && t.draft && t.translation.length < t.draft.length ? (
                            <p className="main draft" lang={mainLang}>
                              {t.draft}
                            </p>
                          ) : t.translation ? (
                            <p className={cn("main", readingThis && "reading")} lang={mainLang}>
                              {readingThis ? <ReadAlong text={t.translation} char={reading.char} /> : t.translation}
                            </p>
                          ) : null}
                          {/* Until the translation arrives, what was said is the thing to read. */}
                          {canPlay ? (
                            <div className="line-foot">
                              <p className="source" lang={sourceLang}>
                                {t.source}
                              </p>
                              <Button
                                variant="outline"
                                size="sm"
                                className={cn("turn-play", playing && "playing")}
                                aria-label={playing ? "Stop" : `Play again: ${t.translation}`}
                                onClick={() => {
                                  unlockAudio();
                                  interruptPlayback();
                                  if (!playing) speakTheirs(t.translation, t.id);
                                }}
                              >
                                {playing ? <Square aria-hidden /> : <Volume2 aria-hidden />}
                                {playing ? "Stop" : "Play"}
                              </Button>
                            </div>
                          ) : (
                            <p
                              className={t.status === "translating" && !t.translation && !t.draft ? "main" : "source"}
                              lang={sourceLang}
                            >
                              {t.source}
                            </p>
                          )}
                          {t.status === "error" ? (
                            <div className="turn-foot">
                              <Button variant="outline" size="sm" className="h-11" onClick={() => retryTurn(t)}>
                                <RotateCcw aria-hidden />
                                Try again
                              </Button>
                            </div>
                          ) : null}
                        </article>
                      );
                    })}
                  </section>
                </Fragment>
              );
            })}
            {heard && (
              <section className={`speech ${heard.lang === "en" ? "me" : "them"}`}>
                <div className="speech-head">
                  <span className="who-tag">
                    {/* In hands-free, who's talking isn't settled until the sentence ends. */}
                    {micMode === "auto" && !talking ? "Someone" : heard.lang === "en" ? "You" : "Them"}
                  </span>
                  <span className="phase listening">
                    <span className="phase-dot" aria-hidden />
                    Listening…
                  </span>
                </div>
                <article className={`turn line ${heard.lang === "en" ? "me" : "them"} live`}>
                  {heard.lang && draft?.text && draft.dir === dirOf(heard.lang) ? (
                    <>
                      <p className="main" lang={draft.dir === "to-en" ? "en" : lang.code}>
                        {draft.text}
                      </p>
                      <p className="source" lang={heard.lang === "en" ? "en" : lang.code}>
                        {heard.text}
                      </p>
                    </>
                  ) : (
                    <p className="main" lang={heard.lang === "en" ? "en" : lang.code}>
                      {heard.text}
                    </p>
                  )}
                </article>
              </section>
            )}
          </ScrollAreaContent>
        </ScrollAreaViewport>
        <ScrollAreaScrollbar orientation="vertical">
          <ScrollAreaThumb />
        </ScrollAreaScrollbar>
        <ScrollAreaScrollToEnd className={cn(buttonVariants({ variant: "outline", size: "sm" }), "jump")}>
          <ArrowDown aria-hidden />
          Latest
        </ScrollAreaScrollToEnd>
      </ScrollArea>

      <footer className="dock">
        {!supported && (
          <Alert variant="destructive">
            <AlertCircle aria-hidden />
            <p className="m-0 flex-1">This browser can&apos;t stream the microphone. Try a current Chrome, Edge, Firefox or Safari.</p>
          </Alert>
        )}
        {error && !/^Lost the connection to speech-to-text/i.test(error) && (
          <Alert variant="destructive">
            <AlertCircle aria-hidden />
            <p className="m-0 flex-1" title={error}>
              {plainError(error)}
            </p>
            <Button
              variant="ghost"
              size="icon"
              className="-my-2.5 -mr-3 text-destructive"
              aria-label="Dismiss"
              onClick={() => setError(null)}
            >
              <X aria-hidden />
            </Button>
          </Alert>
        )}
        <div className="status-row">
          <p className={`status ${status.tone}`} role="status">
            <span className="dot" aria-hidden />
            <span>
              {status.text}
              {status.more && <span className="status-more">{status.more}</span>}
            </span>
          </p>
          <Label className="hands-free">
            Hands-free
            <Switch
              checked={handsFree}
              onCheckedChange={(next) => {
                setHandsFree(next);
                save(HANDS_FREE_KEY, next ? "1" : "0");
              }}
            >
              <SwitchThumb />
            </Switch>
          </Label>
        </div>
        <div className="actions">
          {!on ? (
            <Button size="lg" className="start flex-1" onClick={() => toggleOn(true)}>
              <Mic aria-hidden />
              {started ? "Resume translating" : "Start translating"}
            </Button>
          ) : (
            <>
              <Button
                variant="outline"
                size="lg"
                className="pause"
                aria-label="Pause translating"
                title="Pause translating: stop listening until you resume"
                onClick={() => toggleOn(false)}
              >
                <Pause aria-hidden fill="currentColor" />
                Pause
              </Button>
              {speaking && !talking ? (
                <Button size="lg" className="talk stop-playback" onClick={interruptPlayback}>
                  <Square aria-hidden />
                  Stop playback
                </Button>
              ) : (
                <Button
                  size="lg"
                  className="talk"
                  disabled={!micMode && !talking}
                  data-talking={talking ? "" : undefined}
                  aria-pressed={talking}
                  onPointerDown={(e) => {
                    if (talkingRef.current && latched.current) {
                      // Second tap of tap-to-talk: send.
                      pressStart.current = 0;
                      return stopTalking();
                    }
                    e.currentTarget.setPointerCapture(e.pointerId);
                    pressStart.current = Date.now();
                    startTalking();
                  }}
                  onPointerUp={() => {
                    if (!pressStart.current) return;
                    const quick = Date.now() - pressStart.current < 350;
                    pressStart.current = 0;
                    // A quick tap keeps listening until the next tap; a hold sends on release.
                    if (quick && talkingRef.current) latch();
                    else stopTalking();
                  }}
                  onPointerCancel={() => {
                    pressStart.current = 0;
                    stopTalking();
                  }}
                  onClick={(e) => {
                    // Keyboard and assistive-tech presses (no pointer): each press toggles.
                    if (e.detail !== 0 || Date.now() - lastKeyUp.current < 300) return;
                    if (talkingRef.current) {
                      stopTalking();
                    } else {
                      startTalking();
                      latch();
                    }
                  }}
                  onContextMenu={(e) => e.preventDefault()}
                >
                  <Mic aria-hidden />
                  <span className="talk-text">
                    {talkLabel}
                    {!talking && <small>{!micMode ? "Waiting to reconnect" : "Tap or hold"}</small>}
                  </span>
                </Button>
              )}
            </>
          )}
        </div>
      </footer>

      <div className="sr-only" aria-live="polite">
        {lastDone && (
          <p key={lastDone.id} lang={lastDone.who === "them" ? "en" : lang.code}>
            {lastDone.who === "me" ? "You" : (speakerLabel(lastDone.speaker) ?? "Them")}: {lastDone.translation}
          </p>
        )}
      </div>
    </main>
  );
}
