"use client";

import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Archive,
  ArchiveRestore,
  ArrowDown,
  AudioLines,
  ChevronLeft,
  Download,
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
import {
  createScrollAreaController,
  ScrollArea,
  ScrollAreaContent,
  ScrollAreaScrollbar,
  ScrollAreaScrollToEnd,
  ScrollAreaThumb,
  ScrollAreaViewport,
} from "@ui-sdk/react/scroll-area";
import { Button, buttonVariants } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { cn } from "@/lib/utils";
import { ScribeListener, micSupported, type Final, type FinalMeta, type Mode, type Segment, type SpokenLang } from "@/lib/scribe";
import { playSpeech, unlockAudio } from "@/lib/speech-out";
import { SentenceTracker, claimSentence, norm, splitSentences, type Locked } from "@/lib/sentences";
import type { ContextLine, Direction, TranslationResult } from "@/lib/prompt";
import { DEFAULT_LANGUAGE, languageByCode } from "@/lib/languages";
import {
  SpeakerDialog,
  fetchMyVoice,
  fetchPeople,
  type MeVerdict,
  type MyVoice,
  type Person,
  type Speaker,
  type SpeakerEdit,
} from "./people";
import { ActBadge } from "./act-badge";
import { DeleteSceneDialog, MoveDialog, RenameDialog } from "./scene-dialogs";
import { Toast, ToastAction, ToastDescription, ToastRegion, ToastTitle, createToaster } from "@ui-sdk/react/toast";
import { AppSettingsSheet } from "./app-settings";
import { useInstall } from "./install";
import { ActSheet } from "./act-sheet";
import { LineDialog } from "./line-dialog";
import {
  clockTime,
  dayLabel,
  daysAgo,
  fullTime,
  groupSpeeches,
  sceneTitle,
  type Act,
  type LineInput,
  type SavedLine,
  type SavedSpeaker,
  type StoredSettings,
} from "@/lib/history";
import { createSceneStore, exportHref, newId, saveSettings, withLegacySettings, type SceneStore } from "@/lib/client-store";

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

/** A real scene (not a design preview): what to load, and where its lines and settings are saved. */
export type SceneData = {
  id: string;
  /** Already saved. A new scene is created on the server with its first line. */
  exists: boolean;
  lines: SavedLine[];
  /** Their speakers as last saved: names, notes and numbers, by speaker key. */
  speakers?: Record<string, SavedSpeaker>;
  settings: StoredSettings;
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
  /** Orders bubbles by when their stretch of speech started. */
  order?: number;
  /** Still being said: shown, but not saved. */
  live?: boolean;
  /** Interpreter note: recognition doubts and the like, kept out of the translation. */
  note?: string;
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
  promise: Promise<TranslationResult>;
  /** Where its text goes as it streams: the live bubble, or the turn that took it over. */
  sink: ((soFar: string) => void) | null;
};

type DraftState = {
  jobs: DraftJob[]; // the last few requests, newest last; only the newest can still be running
  shown: { src: string; text: string; dir: Direction } | null;
  pending: { text: string; dir: Direction } | null; // newest interim text waiting for a draft
  startedAt: number;
  timer: ReturnType<typeof setTimeout> | null;
};

type Speech = {
  order: number;
  /** When it started being said: its lines are dated from here, so they stay in order when reopened. */
  startedAt: number;
  generation: number;
  tracker: SentenceTracker;
  draft: DraftState;
  live: (Locked & { dir: Direction }) | null;
};

/**
 * Bookkeeping for a turn outside React state. `rev` goes up whenever its words change, so a translation
 * of the old words still streaming can't overwrite the new one. `committed`: its words are final (a
 * sentence put up while they're still talking isn't, yet). `out`: its finished translation.
 */
type TurnWork = {
  rev: number;
  who: "them" | "me";
  committed: boolean;
  spoken: boolean;
  out: string | null;
  cancel?: () => void;
};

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
  shown: null,
  pending: null,
  startedAt: 0,
  timer: null,
});

/** The direction to translate a transcript in, from the language it was heard in. */
const dirOf = (lang: SpokenLang): Direction => (lang === "en" ? "from-en" : "to-en");
const whoOf = (lang: SpokenLang) => (lang === "en" ? "me" : "them");
const segmentKey = ({ session, segment }: Segment) => `${session}:${segment}`;

/**
 * The words of a text with where each starts. Thai has no spaces between words, so words come from the
 * browser's word segmenter where there is one; punctuation stays with its word.
 */
function wordsOf(text: string, lang: string): { index: number; text: string }[] {
  const spaced = () => [...text.matchAll(/\S+/g)].map((m) => ({ index: m.index!, text: m[0] }));
  if (typeof Intl === "undefined" || !("Segmenter" in Intl)) return spaced();
  let segmenter: Intl.Segmenter;
  try {
    segmenter = new Intl.Segmenter(lang, { granularity: "word" });
  } catch {
    return spaced();
  }
  const out: { index: number; text: string }[] = [];
  for (const run of spaced()) {
    let word: { index: number; text: string } | null = null;
    let lead = ""; // punctuation before the run's first word, e.g. an opening quote
    for (const s of segmenter.segment(run.text)) {
      if (s.isWordLike) {
        if (word) out.push(word);
        word = { index: run.index + s.index - lead.length, text: lead + s.segment };
        lead = "";
      } else if (word) word.text += s.segment;
      else lead += s.segment;
    }
    out.push(word ?? run);
  }
  return out;
}

/** A translation being read aloud: words already spoken, the one being spoken, and the ones to come. */
function ReadAlong({ text, char, lang }: { text: string; char: number; lang: string }) {
  const words = useMemo(() => wordsOf(text, lang), [text, lang]);
  let now = -1;
  if (char >= 0) for (let i = 0; i < words.length && words[i].index <= char; i++) now = i;
  const out: React.ReactNode[] = [];
  let pos = 0;
  words.forEach((w, i) => {
    const start = w.index;
    if (start > pos) out.push(text.slice(pos, start));
    out.push(
      <span key={i} className={now < 0 ? undefined : i < now ? "said" : i === now ? "now" : "ahead"}>
        {w.text}
      </span>,
    );
    pos = start + w.text.length;
  });
  if (pos < text.length) out.push(text.slice(pos));
  return <>{out}</>;
}

/** Stream translated speech and receive any interpreter note with the finished text. */
async function streamTranslation(
  body: { lang: string; text: string; direction: Direction; context: ContextLine[]; notes: string; partial?: boolean },
  onText: (soFar: string) => void,
  signal?: AbortSignal,
): Promise<TranslationResult> {
  const res = await fetch("/api/translate", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/x-ndjson" },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok || !res.body) {
    const data = await res.json().catch(() => null);
    throw new Error(data?.error ?? `Translation failed (HTTP ${res.status})`);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let result: TranslationResult = { translation: "" };
  for (;;) {
    const { done, value } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });
    const lines = buffer.split("\n");
    buffer = done ? "" : lines.pop()!;
    for (const line of lines) {
      if (!line) continue;
      const next = JSON.parse(line) as TranslationResult;
      if (next.translation !== result.translation) onText(next.translation);
      result = next;
    }
    if (done) break;
  }
  return result;
}

type Voice = { id: string; name: string; category: string };

/** Error text for people: no vendor names or socket codes (the full message stays in a tooltip). */
function plainError(msg: string): string {
  if (/rate limit|429|overloaded|too many/i.test(msg)) return "Too many requests right now. Try again in a moment.";
  if (/^Lost the connection to speech-to-text/i.test(msg)) return "Connection lost. Reconnecting…";
  return msg;
}

/**
 * The translator, as one scene of an act. `language` is the act's language code. With `data` it's a
 * real scene: saved lines are loaded, and finished lines and changes are saved as they happen.
 * Without it (the /design previews) nothing is saved.
 */
export function Translator({ language, scene, data }: { language: string; scene: SceneChrome; data?: SceneData }) {
  const lang = languageByCode(language) ?? DEFAULT_LANGUAGE;
  const install = useInstall();
  const [title, setTitle] = useState({ text: scene.title, source: scene.titleSource });
  const [renaming, setRenaming] = useState(scene.renaming ?? false);
  const [settingsOpen, setSettingsOpen] = useState(scene.settingsOpen ?? false);
  const [moving, setMoving] = useState(false);
  const [appOpen, setAppOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [sceneAct, setSceneAct] = useState(scene.act);
  const [archived, setArchived] = useState(scene.archived ?? false);
  const [actArchived, setActArchived] = useState(scene.actArchived ?? false);
  const [editingAct, setEditingAct] = useState(false);
  /** On the server (a new scene is, once its first line is saved): it can be exported. */
  const [saved, setSaved] = useState(data?.exists ?? false);
  const [toast] = useState(() => createToaster());
  useEffect(() => () => toast.dismiss(), [toast]);
  const act = sceneAct;
  const [on, setOn] = useState(false);
  /** Started at least once on this screen: off reads "Paused" rather than "Ready". */
  const [started, setStarted] = useState(false);
  const [talking, setTalking] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  /** The turn whose translation is playing, if it's one of yours. */
  const [playingId, setPlayingId] = useState<number | null>(null);
  const [micMode, setMicMode] = useState<Mode | null>(null);
  const [reading, setReading] = useState<Reading | null>(null);
  const [speakers, setSpeakers] = useState<Record<string, Speaker>>({});
  const [people, setPeople] = useState<Person[]>([]);
  const [myVoice, setMyVoice] = useState<MyVoice | null>(null);
  const [editing, setEditing] = useState<string | null>(null); // speaker key in the dialog
  const [editingLine, setEditingLine] = useState<number | null>(null); // turn id in the line dialog
  const [turns, setTurns] = useState<Turn[]>([]);
  const [voices, setVoices] = useState<Voice[]>([]);
  const [voiceId, setVoiceId] = useState<string | null>(null);
  const [readEnglish, setReadEnglish] = useState(data?.settings.readEnglish ?? false);
  const [handsFree, setHandsFree] = useState(data?.settings.handsFree ?? false);
  const [error, setError] = useState<string | null>(null);
  const [supported, setSupported] = useState(true);

  const transcriptRef = useRef<HTMLDivElement>(null);
  const bubblePositions = useRef(new Map<HTMLElement, { top: number; height: number; motion?: Animation }>());
  const [scroller] = useState(createScrollAreaController);
  /** When the user last touched, wheeled, pressed or keyed in the transcript. */
  const userScrollAt = useRef(-Infinity);

  const turnsRef = useRef<Turn[]>([]);
  const voiceIdRef = useRef<string | null>(null);
  const notesRef = useRef("");
  const readEnglishRef = useRef(false);
  const listenerRef = useRef<ScribeListener | null>(null);
  const playQueue = useRef<Promise<void>>(Promise.resolve());
  const playGeneration = useRef(0);
  const stopCurrent = useRef<(() => void) | null>(null);
  const nextId = useRef(1);
  const speechesRef = useRef(new Map<string, Speech>());
  // Per-turn bookkeeping, by turn id (see TurnWork).
  const workRef = useRef(new Map<number, TurnWork>());
  const micModeRef = useRef<Mode | null>(null);
  const talkingRef = useRef(false);
  const speakersRef = useRef<Record<string, Speaker>>({});
  const aliasRef = useRef<Record<string, string>>({}); // merged speaker keys -> surviving key
  // Keys sent to the voiceprint server are unique to this page load.
  const pageIdRef = useRef(Math.random().toString(36).slice(2, 10));
  const myVoiceRef = useRef<MyVoice | null>(null);
  // Hands-free: speaker keys whose voice has been settled as you (true) or not you (false).
  const meKeysRef = useRef<Record<string, boolean>>({});
  // Settle voice checks in speech order so a later check can't trigger playback first.
  const turnQueue = useRef<Promise<void>>(Promise.resolve());
  // Bumped on every pause, so translations still in flight don't start playing afterwards.
  const pauseCount = useRef(0);
  // Where focus goes after Start or Pause replaces the button that was pressed.
  const focusAfter = useRef<"talk" | "start" | null>(null);
  // Development only: `?demo=<state>` shows canned data instead of a live session (see demo.ts).
  const demoRef = useRef(false);
  // Saving: each turn's line id, what was last sent for it, and speaker keys that came from saved lines.
  const lineIds = useRef(new Map<number, string>());
  const savedSig = useRef(new Map<number, string>());
  const loadedKeys = useRef(new Set<string>());
  // Lines just loaded from a saved scene, until they're in `turns` (the save effect waits for them).
  const loadingRef = useRef<Turn[] | null>(null);
  const [store] = useState<SceneStore | null>(() =>
    data
      ? createSceneStore({
          sceneId: data.id,
          exists: data.exists,
          actId: scene.act.id,
          onSaved: (s, byLine) => {
            setSaved(true);
            setArchived(s.archivedAt !== null);
            // A new line brings the scene and its act back from Archived.
            if (byLine) {
              setActArchived(false);
              maybeTitleRef.current(s.lineCount);
              saveSpeakersRef.current();
            }
          },
          onError: (msg) => setError(msg),
        })
      : null,
  );

  // ---- auto-title -------------------------------------------------------------
  // A scene names itself once it's a real back-and-forth (6 lines across 2 speeches), or when you
  // leave it untitled. The server decides whether it still needs one and allows two tries.
  const titleRef = useRef(title);
  titleRef.current = title;
  const titleAsked = useRef(false); // at the 6-line mark, once per visit
  const leaveAsked = useRef(false); // on the way out
  const applyTitle = (s: { title: string | null; titleSource: string } | null) => {
    if (s?.title && s.titleSource === "auto" && titleRef.current.source === "none") {
      setTitle({ text: s.title, source: "auto" });
    }
  };
  const speechCount = () =>
    groupSpeeches(
      turnsRef.current.filter((t) => t.status !== "translating" && !t.pending),
      (t) => (t.who === "me" ? "me" : `them:${t.speaker ? resolveSpeaker(t.speaker) : ""}`),
      () => undefined,
    ).length;
  const maybeTitleRef = useRef((_lineCount: number) => {});
  maybeTitleRef.current = (lineCount) => {
    if (!store || titleAsked.current || titleRef.current.source !== "none") return;
    if (lineCount < 6 || speechCount() < 2) return;
    titleAsked.current = true;
    store.requestTitle().then(applyTitle, () => {});
  };
  useEffect(() => {
    if (!store) return;
    const leave = () => {
      if (!leaveAsked.current && titleRef.current.source === "none" && turnsRef.current.length > 0) {
        leaveAsked.current = true;
        store.titleOnLeave();
      }
    };
    window.addEventListener("pagehide", leave);
    return () => window.removeEventListener("pagehide", leave);
  }, [store]);

  turnsRef.current = turns;
  voiceIdRef.current = voiceId;
  // The act's notes, as they are now: editing the act mid-scene changes the next translation.
  notesRef.current = act.notes;
  readEnglishRef.current = readEnglish;
  talkingRef.current = talking;
  micModeRef.current = micMode;
  speakersRef.current = speakers;
  myVoiceRef.current = myVoice;

  useLayoutEffect(() => {
    const content = transcriptRef.current;
    const viewport = content?.parentElement;
    const follow = viewport?.closest(".transcript")?.hasAttribute("data-sticking");
    const previous = bubblePositions.current;
    const current = new Map<HTMLElement, { top: number; height: number; motion?: Animation }>();
    bubblePositions.current = current;
    if (!content || !viewport || !follow || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      previous.forEach(({ motion }) => motion?.cancel());
      return;
    }
    // Measure where the bubbles will be after the scroll area follows the new bottom.
    const bottom = Math.max(0, content.offsetHeight - viewport.clientHeight);
    // Lines sit inside speech sections, so measure from the content box (offsets ignore running transforms).
    const pageTop = (el: HTMLElement) => {
      let y = 0;
      for (let at: HTMLElement | null = el; at; at = at.offsetParent as HTMLElement | null) y += at.offsetTop;
      return y;
    };
    const origin = pageTop(content);
    const nodes = content.querySelectorAll<HTMLElement>("[data-flip]");
    for (let i = nodes.length - 1; i >= 0; i--) {
      const node = nodes[i];
      const top = pageTop(node) - origin - bottom;
      const height = node.offsetHeight;
      if (top + height < -viewport.clientHeight) break;
      current.set(node, { top, height });
    }
    for (const [node, position] of current) {
      const old = previous.get(node);
      if (!old || old.top === position.top) {
        position.motion = old?.motion;
        continue;
      }
      const transform = old.motion?.playState === "running" ? getComputedStyle(node).transform : "none";
      const offset = transform === "none" ? 0 : new DOMMatrixReadOnly(transform).m42;
      old.motion?.cancel();
      // Let the active line resize in place while older bubbles make room for it.
      if (old.height !== position.height) continue;
      position.motion = node.animate(
        [{ transform: `translateY(${old.top + offset - position.top}px)` }, { transform: "translateY(0)" }],
        { duration: 170, easing: "ease-out" },
      );
    }
  }, [turns]);

  // A line's speaker label can merge it into the speech above, so the transcript briefly gets
  // shorter. If more lands before the browser's clamped scroll is handled, the scroll area takes it
  // for the user scrolling up and stops following. Only the user lets go: follow again otherwise.
  const markUserScroll = () => {
    userScrollAt.current = performance.now();
  };
  useEffect(() => {
    const root = transcriptRef.current?.closest<HTMLElement>(".transcript");
    if (!root) return;
    const timers = new Set<ReturnType<typeof setTimeout>>();
    // Wait out the scroll event that let go, then follow again unless the user has stepped in since.
    const refollow = (delay: number) => {
      const t = setTimeout(() => {
        timers.delete(t);
        if (root.hasAttribute("data-sticking") || performance.now() - userScrollAt.current < 1000) return;
        scroller.scrollToEnd();
        if (delay < 200) refollow(200);
      }, delay);
      timers.add(t);
    };
    let was = root.hasAttribute("data-sticking");
    const watch = new MutationObserver(() => {
      const now = root.hasAttribute("data-sticking");
      if (was && !now) refollow(16);
      was = now;
    });
    watch.observe(root, { attributes: true, attributeFilter: ["data-sticking"] });
    return () => {
      watch.disconnect();
      timers.forEach(clearTimeout);
    };
  }, [scroller]);

  // ---- setup -------------------------------------------------------------
  useEffect(() => {
    setSupported(micSupported());
    // Settings the old screens kept in this browser, if the server has none yet.
    const prefs = data ? withLegacySettings(data.settings) : null;
    if (prefs) {
      setReadEnglish(prefs.readEnglish);
      setHandsFree(prefs.handsFree);
    }
    if (data?.lines.length) loadLines(data.lines, data.speakers ?? {});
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
        setReading(d.reading);
        const id = Math.max(0, ...d.turns.map((t) => t.id)) + 1;
        nextId.current = id + 1;
        setTurns(d.heard ? [...d.turns, {
          id, who: whoOf(d.heard.lang ?? "them"), source: d.heard.text, translation: d.draft,
          status: "translating", live: true, pending: d.micMode === "auto",
        }] : d.turns);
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
        const pick =
          [prefs?.voiceId, defaultVoiceId].find((id) => id && voices.some((v) => v.id === id)) ??
          voices[0]?.id ??
          null;
        setVoiceId(pick);
      })
      .catch((err: Error) => setError(err.message));
    // Leaving the scene unmounts this screen; don't keep talking over the next one.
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
    // After the highest number so far: a reopened scene's speakers keep theirs.
    const n = Math.max(0, ...Object.values(speakersRef.current).map((x) => x.n)) + 1;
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

  // ---- saving ----------------------------------------------------------------
  /** A turn's line id: made the first time it's saved, or the saved line's when reopened. */
  const lineIdOf = (id: number) => {
    let lid = lineIds.current.get(id);
    if (!lid) lineIds.current.set(id, (lid = newId()));
    return lid;
  };

  /** What gets saved for a turn. Speaker keys only mean something within one page load, so they're prefixed with it. */
  const lineOf = (t: Turn): LineInput => {
    const k = t.who === "them" && t.speaker ? resolveSpeaker(t.speaker) : null;
    return {
      seq: t.id,
      who: t.who,
      speakerKey: k ? (loadedKeys.current.has(k) ? k : `${pageIdRef.current}:${k}`) : null,
      speakerName: k ? (speakerLabel(k) ?? null) : null,
      personId: k ? (speakersRef.current[k]?.personId ?? null) : null,
      sourceText: t.source,
      translation: t.status === "error" ? null : t.translation,
      status: t.status === "error" ? "error" : "done",
      heardAt: t.at ?? 0,
    };
  };

  /** Reopening a scene: its lines become turns again, so they show and feed the translation context. */
  const loadLines = (lines: SavedLine[], saved: Record<string, SavedSpeaker>) => {
    const sp: Record<string, Speaker> = {};
    const loaded: Turn[] = lines.map((l) => {
      const key = l.who === "them" && l.speakerKey ? l.speakerKey : undefined;
      if (key && !sp[key]) {
        // The scene's saved speakers keep their numbers and notes; older scenes go by the lines' labels.
        const named = l.speakerName && !/^Speaker \d+$/.test(l.speakerName) ? l.speakerName : undefined;
        const n = Math.max(0, ...Object.values(sp).map((x) => x.n)) + 1;
        sp[key] = saved[key] ? { ...saved[key] } : { n, name: named, personId: l.personId ?? undefined };
        loadedKeys.current.add(key);
      }
      lineIds.current.set(l.seq, l.id);
      workRef.current.set(l.seq, { rev: 0, who: l.who, committed: true, spoken: true, out: l.translation });
      return {
        id: l.seq,
        who: l.who,
        source: l.sourceText,
        translation: l.translation ?? "",
        status: l.status,
        error: l.status === "error" ? "It wasn't translated when this was said." : undefined,
        speaker: key,
        at: l.heardAt,
      };
    });
    speakersRef.current = sp;
    setSpeakers(sp);
    nextId.current = Math.max(nextId.current, ...lines.map((l) => l.seq + 1));
    for (const t of loaded) savedSig.current.set(t.id, JSON.stringify(lineOf(t)));
    loadingRef.current = loaded;
    turnsRef.current = loaded;
    setTurns(loaded);
  };

  // Save each line once it's finished (theirs when its sentence is locked or committed, yours when
  // the talk button is let go), and again whenever its words, translation or speaker change. Live
  // drafts and lines still waiting for the voice check aren't saved; a line taken off screen is deleted.
  useEffect(() => {
    if (!store || demoRef.current) return;
    // The loaded lines aren't in `turns` yet: comparing now would delete them all as "removed".
    if (loadingRef.current) {
      if (turns !== loadingRef.current) return;
      loadingRef.current = null;
    }
    const live = new Set<number>();
    for (const t of turns) {
      live.add(t.id);
      if (t.pending || t.status === "translating" || !t.at) continue;
      const line = lineOf(t);
      const sig = JSON.stringify(line);
      if (savedSig.current.get(t.id) === sig) continue;
      savedSig.current.set(t.id, sig);
      store.saveLine(lineIdOf(t.id), line).catch(() => {
        // Try again the next time anything changes.
        if (savedSig.current.get(t.id) === sig) savedSig.current.delete(t.id);
      });
    }
    for (const id of [...savedSig.current.keys()]) {
      if (live.has(id)) continue;
      savedSig.current.delete(id);
      store.deleteLine(lineIdOf(id)).catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turns, speakers, store]);

  // Save their speakers (names, notes, numbers) with the scene, so a reopened scene still knows
  // who Cô Lan is and what the user noted about her. Only speakers of lines already saved.
  const savedSpeakersSig = useRef(JSON.stringify(data?.speakers ?? {}));
  const saveSpeakersRef = useRef(() => {});
  saveSpeakersRef.current = () => {
    if (!store?.exists) return;
    const out: Record<string, SavedSpeaker> = {};
    for (const t of turnsRef.current) {
      if (t.who !== "them" || !t.speaker || !savedSig.current.has(t.id)) continue;
      const line = lineOf(t);
      const k = resolveSpeaker(t.speaker);
      const sp = speakersRef.current[k];
      if (!line.speakerKey || !sp || out[line.speakerKey]) continue;
      out[line.speakerKey] = {
        n: sp.n,
        ...(sp.name ? { name: sp.name } : {}),
        ...(sp.notes ? { notes: sp.notes } : {}),
        ...(sp.personId ? { personId: sp.personId } : {}),
      };
    }
    const sig = JSON.stringify(out);
    if (sig === savedSpeakersSig.current || !Object.keys(out).length) return;
    savedSpeakersSig.current = sig;
    store.patchScene({ speakers: out }).catch(() => {
      if (savedSpeakersSig.current === sig) savedSpeakersSig.current = "";
    });
  };
  useEffect(() => {
    if (!loadingRef.current) saveSpeakersRef.current();
  }, [speakers, turns]);

  // Opened from a search result (/scenes/<id>#line-<seq>): show that line, highlighted for a moment.
  const [foundLine, setFoundLine] = useState<number | null>(null);
  const foundDone = useRef(false);
  useEffect(() => {
    if (foundDone.current || !turns.length) return;
    const m = /^#line-(\d+)$/.exec(window.location.hash);
    foundDone.current = true;
    if (!m) return;
    const seq = Number(m[1]);
    // After the list has drawn (and stuck to the end once), bring the line into view.
    const t = setTimeout(() => {
      userScrollAt.current = performance.now(); // a jump the user asked for: don't follow the bottom back
      document.getElementById(`line-${seq}`)?.scrollIntoView({ block: "center" });
      setFoundLine(seq);
    }, 150);
    const off = setTimeout(() => setFoundLine(null), 4000);
    return () => {
      clearTimeout(t);
      clearTimeout(off);
    };
  }, [turns.length]);

  /** Save an app-wide preference (voice, Read English, hands-free). */
  const persistSetting = (patch: Parameters<typeof saveSettings>[0]) => {
    if (data) saveSettings(patch).catch((err: Error) => setError(`Couldn't save the setting: ${err.message}`));
  };

  // ---- live drafts ---------------------------------------------------------
  // While anyone is still talking (them, or you holding the button), keep translating the partial
  // transcript so it can be read as it's said, and corrected as the transcript firms up. One request
  // at a time: when it finishes, the newest partial (if it changed) gets the next one.
  const resetDraft = (speech: Speech) => {
    const d = speech.draft;
    for (const j of d.jobs) if (!j.settled) j.ctrl.abort();
    if (d.timer) clearTimeout(d.timer);
    speech.draft = emptyDraft();
  };

  const startDraftJob = (text: string, dir: Direction): DraftJob => {
    const ctrl = new AbortController();
    const job: DraftJob = { dir, src: text, out: "", settled: false, failed: false, ctrl, sink: null, promise: null! };
    job.promise = streamTranslation(
      { lang: lang.code, text, direction: dir, context: contextFor(), notes: notesRef.current, partial: true },
      (soFar) => {
        job.out = soFar;
        job.sink?.(soFar);
      },
      ctrl.signal,
    ).then(
      (out) => {
        job.out = out.translation;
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

  const pumpDraft = (speech: Speech) => {
    const d = speech.draft;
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
        if (speech.draft === d) pumpDraft(speech);
      }, wait);
      return;
    }
    d.pending = null;
    d.startedAt = Date.now();
    const job = startDraftJob(p.text, p.dir);
    d.jobs = [...d.jobs.slice(-2), job];
    // Keep showing the previous draft until the new one is at least as long, so the text doesn't flicker.
    const show = (t: string, force = false) => {
      if (speech.draft !== d || d.jobs.at(-1) !== job || speech.live?.dir !== job.dir) return;
      if (force || !d.shown || t.length >= d.shown.text.length) {
        d.shown = { src: job.src, text: t, dir: job.dir };
        updateTurn(speech.live.id, { translation: t });
      }
    };
    job.sink = (t) => show(t);
    job.promise
      .then(
        (out) => show(out.translation, true),
        () => {
          /* aborted or failed: a draft is best-effort, the final translation reports errors */
        },
      )
      .finally(() => {
        if (speech.draft === d) pumpDraft(speech);
      });
  };

  /** Detach a draft made from these words so the finished bubble can take it over. */
  const claimDraft = (speech: Speech, text: string, dir: Direction): DraftJob | null => {
    const d = speech.draft;
    const job =
      [...d.jobs].reverse().find((j) => !j.failed && j.dir === dir && norm(j.src) === norm(text)) ?? null;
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
        const playback = playSpeech({ lang: lang.code, voiceId: voice, text }, (char) => {
          if (turnId) setReading({ id: turnId, char });
        });
        stopCurrent.current = playback.stop;
        await playback.done.catch((err: Error) => setError(err.message));
      }, turnId);
    },
    [enqueuePlay, lang.code],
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
  /** Keep bubbles in the order speech started, even when late labels split an earlier stretch. */
  const putTurn = (next: Turn) => {
    setTurns((ts) => {
      const old = ts.find((t) => t.id === next.id);
      // A line is dated from when it started being said, not when its words settled.
      const turn = { ...next, at: next.at ?? old?.at ?? Date.now() };
      if (old) return ts.map((t) => (t.id === turn.id ? turn : t));
      const i = ts.findIndex((t) => (t.order ?? t.id) > (turn.order ?? turn.id));
      return i < 0 ? [...ts, turn] : [...ts.slice(0, i), turn, ...ts.slice(i)];
    });
  };

  const addTurn = (turn: Turn, spoken: boolean) => {
    workRef.current.set(turn.id, { rev: 0, who: turn.who, committed: false, spoken, out: null });
    putTurn(turn);
  };

  const stopTurn = (id: number) => {
    const work = workRef.current.get(id);
    if (!work) return;
    work.rev++;
    work.cancel?.();
    workRef.current.delete(id);
  };

  const removeTurns = (ids: number[]) => {
    if (!ids.length) return;
    for (const id of ids) stopTurn(id);
    setTurns((ts) => ts.filter((t) => !ids.includes(t.id)));
  };

  /** Let a turn take over a live draft (finished or still streaming); it becomes the turn's translation. */
  function adoptDraft(job: DraftJob, onText: (soFar: string) => void): Promise<TranslationResult> {
    job.sink = onText;
    if (job.out) onText(job.out);
    return job.promise.then((out) => {
      if (!out.translation && !out.note) throw new Error("Empty draft");
      return out;
    });
  }

  /** Translate a turn (or finish the draft it took over), then speak it once it's due. */
  function runTurn(id: number, text: string, job?: DraftJob | null) {
    const w = workRef.current.get(id);
    if (!w) return;
    const rev = ++w.rev;
    w.cancel?.();
    const ctrl = new AbortController();
    w.cancel = () => {
      ctrl.abort();
      if (job && !job.settled) job.ctrl.abort();
    };
    w.out = null;
    const session = pauseCount.current;
    const direction: Direction = w.who === "them" ? "to-en" : "from-en";
    const onText = (soFar: string) => {
      if (w.rev === rev) updateTurn(id, { translation: soFar });
    };
    const fresh = () =>
      streamTranslation({ lang: lang.code, text, direction, context: contextFor(id), notes: notesRef.current }, onText, ctrl.signal);
    // If the draft fails, translate the sentence afresh.
    (job ? adoptDraft(job, onText).catch(fresh) : fresh())
      .then(({ translation, note }) => {
        if (w.rev !== rev) return; // its words changed meanwhile
        w.cancel = undefined;
        updateTurn(id, { translation, note, status: "done", draft: undefined });
        w.out = translation;
        // Paused while it was translating: keep the text, don't start talking.
        if (session !== pauseCount.current) w.spoken = true;
        speakWhenDue(id);
      })
      .catch((err: Error) => {
        if (w.rev !== rev) return;
        w.cancel = undefined;
        updateTurn(id, { status: "error", error: err.message });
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
              note: undefined,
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

  /**
   * Finished: no longer being said, translated, or waiting for the voice check, so nothing that is
   * still listening will change it. Only these can be edited or deleted.
   */
  const settledTurn = (t: Turn) =>
    !t.live && !t.pending && t.status !== "translating" && t.at !== undefined && (workRef.current.get(t.id)?.committed ?? true);

  /** Correct what was heard in a finished line, and translate it again (without reading it aloud). */
  const editLine = (id: number, text: string) => {
    const t = turnsRef.current.find((x) => x.id === id);
    if (!t || !settledTurn(t) || text === t.source) return;
    let w = workRef.current.get(id);
    if (!w) workRef.current.set(id, (w = { rev: 0, who: t.who, committed: true, spoken: true, out: null }));
    w.spoken = true;
    if (playingId === id) interruptPlayback();
    retranslate(id, text, true);
  };

  /** Take a finished line out of the scene (it was noise, or nothing to do with it). It can be put back. */
  const deleteLine = (id: number) => {
    const t = turnsRef.current.find((x) => x.id === id);
    if (!t || !settledTurn(t)) return;
    if (playingId === id) interruptPlayback();
    removeTurns([id]);
    const words = t.source.length > 60 ? `${t.source.slice(0, 57).trimEnd()}…` : t.source;
    toast("Line deleted", {
      description: `“${words}”`,
      action: {
        label: "Undo",
        onAction: () => {
          if (turnsRef.current.some((x) => x.id === id)) return;
          workRef.current.set(id, { rev: 0, who: t.who, committed: true, spoken: true, out: t.status === "done" ? t.translation : null });
          putTurn(t);
        },
      },
    });
  };

  const retryTurn = (t: Turn) => {
    const w = workRef.current.get(t.id);
    if (w) w.spoken = false;
    else workRef.current.set(t.id, { rev: 0, who: t.who, committed: true, spoken: false, out: null });
    updateTurn(t.id, { status: "translating", error: undefined, note: undefined, translation: "" });
    runTurn(t.id, t.source);
  };

  // ---- speech in ---------------------------------------------------------
  const speechFor = (segment: Segment) => {
    const key = segmentKey(segment);
    let speech = speechesRef.current.get(key);
    if (!speech) {
      speech = {
        order: nextId.current,
        startedAt: Date.now(),
        generation: pauseCount.current,
        tracker: new SentenceTracker(),
        draft: emptyDraft(),
        live: null,
      };
      speechesRef.current.set(key, speech);
    }
    return speech;
  };

  const showInterim = (speech: Speech, text: string, lang: SpokenLang, mode: Mode, live: boolean) => {
    const dir = dirOf(lang);
    if (!speech.live || speech.live.dir !== dir) {
      const id = speech.live?.id ?? nextId.current++;
      resetDraft(speech);
      speech.live = { id, text, dir };
      // Hands-free speaker identification comes with the committed audio.
      putTurn({
        id, order: speech.order, at: speech.startedAt, who: whoOf(lang), source: text, translation: "",
        status: "translating", live, pending: mode === "auto",
      });
    } else {
      speech.live.text = text;
      updateTurn(speech.live.id, { source: text, live });
    }
    if (!live) return;
    speech.draft.pending = { text, dir };
    pumpDraft(speech);
  };

  const handleInterim = (text: string, lang: SpokenLang, segment: Segment) => {
    const speech = speechFor(segment);
    if (segment.mode === "en") {
      showInterim(speech, text, lang, segment.mode, true);
      return;
    }
    const update = speech.tracker.update(text);
    if (!update) return;
    const [reopened, ...discarded] = update.reopen;
    if (reopened) {
      removeTurns([...discarded.map((l) => l.id), ...(speech.live ? [speech.live.id] : [])]);
      stopTurn(reopened.id);
      resetDraft(speech);
      speech.live = { ...reopened, dir: dirOf(lang) };
      updateTurn(reopened.id, {
        live: true, status: "translating", translation: "", draft: undefined,
        error: undefined, note: undefined,
      });
    }
    for (const line of update.revise) retranslate(line.id, line.text, true);
    for (const sentence of update.lock) {
      const id = speech.live?.id ?? nextId.current++;
      const job = claimDraft(speech, sentence, dirOf(lang));
      resetDraft(speech);
      speech.live = null;
      addTurn({
        id, order: speech.order, at: speech.startedAt, who: whoOf(lang), source: sentence, translation: job?.out ?? "",
        status: "translating", pending: segment.mode === "auto",
      }, false);
      speech.tracker.add(id, sentence);
      runTurn(id, sentence, job);
    }
    showInterim(speech, update.rest, lang, segment.mode, true);
  };

  const handleCommitted = (text: string, lang: SpokenLang, segment: Segment) => {
    if (!text) return;
    const speech = speechFor(segment);
    // The speaker labels can arrive after the next person has started talking.
    // Keep this bubble and its in-flight translation attached to the old segment.
    speech.draft.pending = null;
    if (speech.live) updateTurn(speech.live.id, { live: false });
    else showInterim(speech, text, lang, segment.mode, false);
  };

  const handleFinal = (runs: Final[], segment: Segment) => {
    const key = segmentKey(segment);
    const speech = speechesRef.current.get(key);
    if (!speech) return;
    speechesRef.current.delete(key);
    const bubbles = speech.tracker.bubbles();
    if (speech.live) bubbles.push(speech.live);

    for (const { text, lang, meta } of runs) {
      if (meta.mode === "en" && meta.audio) learnMyVoice(meta.audio);
      const guess = whoOf(lang);
      const dir = dirOf(lang);
      const voiceCheck = meta.mode === "auto" && !!myVoiceRef.current?.ready;
      const sentences = meta.mode === "en" ? [text] : splitSentences(text);
      const slots = sentences.map((source) => {
        const claim = claimSentence(bubbles, source);
        removeTurns(claim?.absorbed ?? []);
        const id = claim?.id ?? nextId.current++;
        const work = workRef.current.get(id);
        const spoken = speech.generation !== pauseCount.current;

        if (work) {
          const sameSide = work.who === guess;
          work.who = guess;
          work.spoken = spoken;
          updateTurn(id, { source, who: guess, pending: voiceCheck });
          if (claim?.changed || !sameSide) retranslate(id, source, sameSide);
        } else {
          const job = claimDraft(speech, source, dir);
          const shown = speech.draft.shown;
          const carried = id === speech.live?.id && shown?.dir === dir &&
            (norm(source) === norm(shown.src) || norm(source).startsWith(norm(shown.src) + " "))
            ? shown.text
            : undefined;
          addTurn({
            id, order: speech.order, at: speech.startedAt, who: guess, source, translation: job?.out ?? "",
            status: "translating", draft: carried, pending: voiceCheck,
          }, spoken);
          runTurn(id, source, job);
        }
        return { id, source };
      });

      const settle = ({ who, voice, sent }: Decided) => {
        if (!slots.some(({ id }) => workRef.current.has(id))) return;
        const speaker = who === "them" && meta.speaker
          ? registerSpeaker(`${meta.session}:${meta.speaker}`)
          : undefined;
        if (speaker && voice) applyVoice(speaker, voice);
        else if (speaker && meta.audio && !sent) identify(speaker, meta.audio);
        for (const { id, source } of slots) {
          const work = workRef.current.get(id);
          if (!work) continue;
          const sideChanged = work.who !== who;
          work.who = who;
          work.committed = true;
          if (speech.generation !== pauseCount.current) work.spoken = true;
          updateTurn(id, { who, speaker, pending: undefined });
          if (sideChanged) retranslate(id, source, false);
          else speakWhenDue(id);
        }
      };
      if (voiceCheck) {
        const decision = whoByVoice(lang, meta);
        turnQueue.current = turnQueue.current.then(() => decision).then(settle, () => {});
      } else {
        settle({ who: guess, voice: null, sent: false });
      }
    }
    removeTurns(bubbles.map((line) => line.id));
    resetDraft(speech);
  };

  const handleClosed = (session: number) => {
    for (const [key, speech] of speechesRef.current) {
      if (!key.startsWith(`${session}:`)) continue;
      resetDraft(speech);
      removeTurns([...speech.tracker.bubbles().map((l) => l.id), ...(speech.live ? [speech.live.id] : [])]);
      speechesRef.current.delete(key);
    }
  };

  const handleFinalRef = useRef(handleFinal);
  handleFinalRef.current = handleFinal;
  const handleInterimRef = useRef(handleInterim);
  handleInterimRef.current = handleInterim;
  const handleCommittedRef = useRef(handleCommitted);
  handleCommittedRef.current = handleCommitted;
  const handleClosedRef = useRef(handleClosed);
  handleClosedRef.current = handleClosed;
  const mergeSpeakersRef = useRef(mergeSpeakers);
  mergeSpeakersRef.current = mergeSpeakers;

  useEffect(() => {
    const l = new ScribeListener({
      onFinal: (runs, segment) => handleFinalRef.current(runs, segment),
      onSpeakersMerged: (session, from, to) => mergeSpeakersRef.current(session, from, to),
      onInterim: (text, lang, segment) => handleInterimRef.current(text, lang, segment),
      onCommitted: (text, lang, segment) => handleCommittedRef.current(text, lang, segment),
      onClosed: (session) => handleClosedRef.current(session),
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

  // "Only <language> + English" is the act's.
  useEffect(() => {
    listenerRef.current?.setOnlyTwo(act.onlyTwo);
  }, [act.onlyTwo]);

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
    setTalking(true);
  }, [on, interruptPlayback]);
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
  // Until it has a title, a scene is called after its first line (in English).
  const first = turns.find((t) => t.status === "done" && !t.pending);
  const firstEnglish = first ? (first.who === "them" ? first.translation : first.source) : null;
  const shownTitle = title.source === "none" && firstEnglish ? sceneTitle({ title: null, firstLine: firstEnglish }) : title.text;

  /** Archive or bring back this scene. It stays open either way; archived, it leaves the main list until a new line is added. */
  const setSceneArchived = (next: boolean) => {
    setArchived(next);
    if (next) scene.onArchive?.();
    store?.patchScene({ archived: next }).catch(() => {});
  };
  const archiveThis = () => {
    setSceneArchived(true);
    toast("Scene archived", {
      description: "It's in Archived scenes. Add a line and it comes back.",
      action: { label: "Undo", onAction: () => setSceneArchived(false) },
    });
  };
  const unarchiveAct = () => {
    setActArchived(false);
    store?.patchAct(act.id, { archived: false }).catch(() => {});
    toast(`Unarchived ${act.name}`, { description: "Its scenes are back in the list." });
  };
  const moveTo = (to: Act) => {
    setSceneAct(to);
    scene.onMove?.(to.id);
    store?.patchScene({ actId: to.id }).catch(() => {});
  };
  const deleteThis = () => {
    if (!store) return scene.onDelete?.();
    store.deleteScene().then(
      () => window.location.assign(scene.backHref),
      () => {},
    );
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
      <header className="top scene-top">
        <a
          href={scene.backHref}
          className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "back no-underline")}
          aria-label="All scenes"
          onClick={(e) => {
            // Leaving an untitled scene names it; wait a moment so the list shows the new title.
            if (!store?.exists || leaveAsked.current || title.source !== "none" || turns.length === 0) return;
            e.preventDefault();
            leaveAsked.current = true;
            Promise.race([store.requestTitle(), new Promise((r) => setTimeout(r, 2500))]).finally(() =>
              window.location.assign(scene.backHref),
            );
          }}
        >
          <ChevronLeft aria-hidden />
        </a>
        <div className="scene-heading">
          <h1 className="m-0 min-w-0">
            <ButtonPrimitive
              className={cn("scene-name", title.source === "none" && "untitled")}
              aria-label={`${shownTitle}. Rename scene`}
              onClick={() => setRenaming(true)}
            >
              <span>{shownTitle}</span>
              <Pencil aria-hidden />
            </ButtonPrimitive>
          </h1>
          <p className="scene-meta">
            <ActBadge act={act} size="sm" />
            <span className="scene-meta-act">{act.name}</span>
            <span aria-hidden>·</span>
            <span className="whitespace-nowrap">{lang.name} ⇄ English</span>
            {(archived || actArchived) && <span className="archived-tag">Archived</span>}
          </p>
        </div>
        <Dialog presentation="auto" open={settingsOpen} onOpenChange={setSettingsOpen}>
          <DialogTrigger className={buttonVariants({ variant: "outline", size: "icon" })} aria-label="Scene settings">
            <Settings2 aria-hidden />
          </DialogTrigger>
          <DialogBackdrop className="dialog-backdrop" />
          <DialogContent className="dialog" initialFocus="content">
            <div className="dialog-head">
              <div className="flex flex-col gap-1.5">
                <DialogTitle className="dialog-title">Scene settings</DialogTitle>
                <DialogDescription className="dialog-desc">This scene, and the act it belongs to.</DialogDescription>
              </div>
              <DialogClose className={buttonVariants({ variant: "ghost", size: "icon" })} aria-label="Close settings">
                <X aria-hidden />
              </DialogClose>
            </div>
            <div className="act-row">
              <div className="act-row-top">
                <ActBadge act={act} />
                <span className="act-row-text">
                  <span className="setting-label">{act.name}</span>
                  <small>{lang.name} ⇄ English</small>
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-11"
                  aria-label={`Edit ${act.name}`}
                  onClick={() => {
                    setSettingsOpen(false);
                    setEditingAct(true);
                  }}
                >
                  <Pencil aria-hidden />
                  Edit act
                </Button>
              </div>
              <p className="act-row-notes">{act.notes || "No notes yet."}</p>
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
                  if (actArchived) unarchiveAct();
                  else if (archived) setSceneArchived(false);
                  else archiveThis();
                }}
              >
                {archived || actArchived ? <ArchiveRestore aria-hidden /> : <Archive aria-hidden />}
                {actArchived ? "Unarchive act" : archived ? "Unarchive" : "Archive"}
              </Button>
              {data && saved && (
                <a
                  href={exportHref(data.id)}
                  download
                  className={cn(buttonVariants({ variant: "outline", size: "sm" }), "h-11 no-underline")}
                >
                  <Download aria-hidden />
                  Export
                </a>
              )}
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
          </DialogContent>
        </Dialog>
      </header>

      <RenameDialog
        open={renaming}
        onOpenChange={setRenaming}
        title={shownTitle}
        source={title.source}
        onSave={(t) => {
          setTitle(t ? { text: t, source: "user" } : { text: scene.title, source: "none" });
          store?.patchScene({ title: t || null }).catch(() => {});
        }}
      />
      <MoveDialog
        open={moving}
        onOpenChange={setMoving}
        sceneTitle={shownTitle}
        from={act}
        targets={(scene.moveTargets ?? []).filter((a) => a.id !== act.id).concat(act.id !== scene.act.id ? [scene.act] : [])}
        now={Date.now()}
        onMove={(actId) => {
          const before = act;
          const to = [scene.act, ...(scene.moveTargets ?? [])].find((a) => a.id === actId);
          if (!to) return;
          moveTo(to);
          toast(`Moved to ${to.name}`, {
            description: "New translations use that act's notes.",
            action: { label: "Undo", onAction: () => moveTo(before) },
          });
        }}
      />
      <ActSheet
        open={editingAct}
        onOpenChange={setEditingAct}
        // A scene is under way, so the language stays as it is even before its first line is saved.
        act={{ ...act, sceneCount: Math.max(act.sceneCount, 1) }}
        onSave={(d) => {
          setSceneAct({ ...act, ...d });
          store?.patchAct(act.id, { name: d.name, emoji: d.emoji, color: d.color, notes: d.notes, onlyTwo: d.onlyTwo }).catch(() => {});
          toast("Act saved", { description: "New translations in this scene use it straight away." });
        }}
      />
      <DeleteSceneDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={shownTitle}
        lineCount={Math.max(scene.lineCount ?? 0, turns.length)}
        canArchive={!archived && !actArchived}
        onDelete={deleteThis}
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
          persistSetting({ voiceId: id });
        }}
        readEnglish={readEnglish}
        onReadEnglish={(next) => {
          setReadEnglish(next);
          persistSetting({ readEnglish: next });
        }}
        myVoice={myVoice}
        people={people}
        onForgetMe={forgetMyVoice}
        onForgetPerson={forgetPerson}
        backupHref="/api/backup"
        install={install}
      />

      <LineDialog
        line={(() => {
          const t = editingLine === null ? undefined : turns.find((x) => x.id === editingLine);
          if (!t) return null;
          return {
            who: t.who,
            label: t.who === "me" ? "You" : (speakerLabel(t.speaker) ?? "Them"),
            time: t.at !== undefined ? fullTime(t.at) : undefined,
            source: t.source,
            lang: t.who === "me" ? "en" : lang.code,
            langName: t.who === "me" ? "English" : lang.name,
          };
        })()}
        onSave={(text) => editingLine !== null && editLine(editingLine, text)}
        onDelete={() => editingLine !== null && deleteLine(editingLine)}
        onClose={() => setEditingLine(null)}
      />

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

      <ScrollArea
        stickToEnd
        controller={scroller}
        className="transcript"
        onWheel={markUserScroll}
        onTouchStart={markUserScroll}
        onTouchMove={markUserScroll}
        onPointerDown={markUserScroll}
        onKeyDown={markUserScroll}
      >
        <ScrollAreaViewport role="region" aria-label="Conversation" tabIndex={0}>
          <ScrollAreaContent ref={transcriptRef}>
            {turns.length === 0 && (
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
                    <p className="day-sep" data-flip>
                      <span>{dayLabel(first.at!, Date.now())}</span>
                    </p>
                  )}
                  <section className={`speech ${first.who}`}>
                    <div className="speech-head" data-flip>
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
                      const hasTranslation = !!(t.translation || t.draft);
                      const hasHead = t.live || t.status === "translating";
                      const canPlay = t.who === "me" && t.status === "done" && !!t.translation;
                      const canEdit = settledTurn(t);
                      return (
                        <article
                          key={t.id}
                          id={`line-${t.id}`}
                          data-turn-id={t.id}
                          data-flip
                          className={cn(
                            "turn line",
                            t.who,
                            t.status === "error" && "error",
                            t.live && "live",
                            foundLine === t.id && "found",
                            canEdit && "editable",
                          )}
                          title={t.at !== undefined ? fullTime(t.at) : undefined}
                          onClick={(e) => {
                            // Tap a finished line to fix or delete it; not its buttons, or after selecting text.
                            if (!canEdit || (e.target as HTMLElement).closest("button, a, summary, details")) return;
                            if (window.getSelection()?.isCollapsed === false) return;
                            setEditingLine(t.id);
                          }}
                        >
                          {canEdit && (
                            <ButtonPrimitive
                              className="line-edit"
                              aria-label={`Edit or delete: ${t.source}`}
                              title="Edit or delete this line"
                              onClick={() => setEditingLine(t.id)}
                            >
                              <Pencil aria-hidden />
                            </ButtonPrimitive>
                          )}
                          {hasHead && (
                            <div className="line-head">
                              {t.live ? (
                                <span className="phase listening">
                                  <span className="phase-dot" aria-hidden />
                                  Listening…
                                </span>
                              ) : (
                                t.status === "translating" && (
                                <span className="phase translating">
                                  <Progress value={null} className="phase-progress" aria-hidden>
                                    <ProgressTrack>
                                      <ProgressIndicator />
                                    </ProgressTrack>
                                  </Progress>
                                  Translating…
                                </span>
                                )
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
                              {readingThis ? <ReadAlong text={t.translation} char={reading.char} lang={mainLang} /> : t.translation}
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
                            <p className={!hasTranslation && t.status !== "error" ? "main" : "source"} lang={sourceLang}>
                              {t.source}
                            </p>
                          )}
                          {t.note && (
                            <details className="turn-note">
                              <summary>Interpreter note</summary>
                              <p>{t.note}</p>
                            </details>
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
                persistSetting({ handsFree: next });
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
