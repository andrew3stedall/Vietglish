"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, ArrowDown, AudioLines, Ear, Mic, Pause, Pencil, RotateCcw, Settings2, Square, Volume2, X } from "lucide-react";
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
};

const SPEAKER_COLORS = 6;

type DraftState = {
  src: string; // text the current/last draft was made from
  out: string; // that draft's translation so far
  shown: string; // what the live bubble currently shows
  done: boolean;
  ctrl: AbortController | null;
  pending: string | null; // newest interim text waiting for a draft
  startedAt: number;
  timer: ReturnType<typeof setTimeout> | null;
};

const DRAFT_MIN_GAP_MS = 300;
/** In hands-free, how long to wait for the voice check before going by language instead. */
const VOICE_CHECK_TIMEOUT_MS = 2000;

type Match = { id: string; name: string; notes: string; score: number };
type VoiceResult = { seconds: number; match: Match | null; me: MeVerdict | null };
/** Who said a sentence, plus what the voice check returned and whether its audio was already sent. */
type Decided = { who: "them" | "me"; voice: VoiceResult | null; sent: boolean };

const emptyDraft = (): DraftState => ({
  src: "",
  out: "",
  shown: "",
  done: false,
  ctrl: null,
  pending: null,
  startedAt: 0,
  timer: null,
});

/** For deciding whether a draft already covers the final text: ignore case, spacing and punctuation. */
const norm = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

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

/** Service errors in words that say what to do; anything else is shown as it came. */
function friendlyError(msg?: string) {
  if (msg && /rate.?limit|overloaded|\b(429|529)\b/i.test(msg)) return "The translator is busy, try again in a moment.";
  return msg;
}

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

export function Translator({ slug }: { slug: string }) {
  const lang = getLanguage(slug) ?? DEFAULT_LANGUAGE;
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
  const [draft, setDraft] = useState("");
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
  // The turn screen readers hear next: the one that most recently finished, failed or not.
  const [announceId, setAnnounceId] = useState<number | null>(null);
  // A dropped speech-to-text socket reconnects by itself: say so in the status, not as an error.
  const [reconnecting, setReconnecting] = useState(false);
  // The mic was refused or failed to open; nothing retries until the user asks.
  const [micBlocked, setMicBlocked] = useState(false);
  const [micRetry, setMicRetry] = useState(0);
  const [supported, setSupported] = useState(true);

  const turnsRef = useRef<Turn[]>([]);
  const voiceIdRef = useRef<string | null>(null);
  const notesRef = useRef("");
  const readEnglishRef = useRef(false);
  const listenerRef = useRef<ScribeListener | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const playQueue = useRef<Promise<void>>(Promise.resolve());
  const playGeneration = useRef(0);
  const stopCurrent = useRef<(() => void) | null>(null);
  const nextId = useRef(1);
  const draftRef = useRef<DraftState>(emptyDraft());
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
  speakersRef.current = speakers;
  myVoiceRef.current = myVoice;

  // ---- setup -------------------------------------------------------------
  useEffect(() => {
    setSupported(micSupported());
    setNotes(load(NOTES_KEY) ?? "");
    setReadEnglish(load(READ_EN_KEY) === "1");
    setHandsFree(load(HANDS_FREE_KEY) === "1");
    setOnlyTwo(load(ONLY_TWO_KEY) !== "0");
    audioRef.current = new Audio();
    const audio = audioRef.current;
    const stopAudio = () => {
      playGeneration.current++;
      audio.pause();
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
        setDraft(d.draft);
        nextId.current = d.turns.length + 1;
        setTurns(d.turns);
        setEditing(d.editing);
        setError(d.error);
        setReconnecting(!!d.reconnecting);
        setMicBlocked(!!d.micBlocked);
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
    const cur = speakersRef.current[k];
    if (!cur) return;
    // "Wrong person?": save as if unlinked, and only unlink once the save has worked.
    const sp: Speaker = edit.notThem
      ? { ...cur, name: undefined, notes: undefined, personId: undefined, auto: false, score: undefined }
      : cur;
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
    if (edit.notThem) notThem(k);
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

  const translate = useCallback(
    async (id: number, text: string, direction: Direction): Promise<string> => {
      const out = await streamTranslation(
        { lang: lang.slug, text, direction, context: contextFor(id), notes: notesRef.current },
        (soFar) => updateTurn(id, { translation: soFar }),
      );
      updateTurn(id, { translation: out, status: "done", draft: undefined });
      return out;
    },
    [updateTurn, lang.slug],
  );

  // ---- live drafts of their side -----------------------------------------
  // While they're still talking, keep translating the partial transcript so you can read along.
  // One request at a time: when it finishes, the newest partial (if it changed) gets the next one.
  const resetDraft = useCallback(() => {
    const d = draftRef.current;
    d.ctrl?.abort();
    if (d.timer) clearTimeout(d.timer);
    draftRef.current = emptyDraft();
    setDraft("");
  }, []);

  const pumpDraft = useCallback(() => {
    const d = draftRef.current;
    const text = d.pending;
    if (d.ctrl || d.timer || !text || norm(text) === norm(d.src)) return;
    const wait = d.startedAt + DRAFT_MIN_GAP_MS - Date.now();
    if (wait > 0) {
      d.timer = setTimeout(() => {
        d.timer = null;
        if (draftRef.current === d) pumpDraft();
      }, wait);
      return;
    }
    const ctrl = new AbortController();
    Object.assign(d, { src: text, out: "", done: false, ctrl, pending: null, startedAt: Date.now() });
    // Keep showing the previous draft until the new one is at least as long, so the text doesn't flicker.
    const show = (t: string, force = false) => {
      if (force || t.length >= d.shown.length) {
        d.shown = t;
        setDraft(t);
      }
    };
    streamTranslation(
      { lang: lang.slug, text, direction: "to-en", context: contextFor(), notes: notesRef.current, partial: true },
      (soFar) => {
        if (draftRef.current !== d || d.ctrl !== ctrl) return;
        d.out = soFar;
        show(soFar);
      },
      ctrl.signal,
    )
      .then((out) => {
        if (draftRef.current !== d || d.ctrl !== ctrl) return;
        d.out = out;
        d.done = true;
        show(out, true);
      })
      .catch(() => {
        /* aborted or failed: a draft is best-effort, the final translation reports errors */
      })
      .finally(() => {
        if (draftRef.current !== d || d.ctrl !== ctrl) return;
        d.ctrl = null;
        pumpDraft();
      });
  }, [lang.slug]);

  const requestDraft = useCallback(
    (text: string) => {
      draftRef.current.pending = text;
      pumpDraft();
    },
    [pumpDraft],
  );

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
      }
    });
  }, []);

  /** Speak a translation in their language, in your ElevenLabs voice. */
  const speakTheirs = useCallback(
    (text: string, turnId?: number) => {
      enqueuePlay(
        () =>
          new Promise<void>((resolve) => {
            const audio = audioRef.current!;
            const voice = voiceIdRef.current;
            if (!voice) {
              setError("Pick one of your ElevenLabs voices first.");
              return resolve();
            }
            const q = new URLSearchParams({ lang: lang.slug, voiceId: voice, text });
            const url = `/api/tts?${q}`;
            const finish = () => {
              audio.onended = audio.onerror = null;
              resolve();
            };
            stopCurrent.current = () => {
              audio.pause();
              finish();
            };
            audio.onended = finish;
            audio.onerror = () => {
              // The <audio> element can't show the server's message, so ask for it.
              fetch(url)
                .then((r) => r.json())
                .then((d) => setError(d.error ?? "Couldn't play the voice."))
                .catch(() => setError("Couldn't play the voice."));
              finish();
            };
            audio.src = url;
            audio.play().catch(finish);
          }),
        turnId,
      );
    },
    [enqueuePlay, lang.slug],
  );

  const speakEnglish = useCallback(
    (text: string) => {
      if (typeof speechSynthesis === "undefined") return;
      enqueuePlay(
        () =>
          new Promise<void>((resolve) => {
            const u = new SpeechSynthesisUtterance(text);
            u.lang = "en-US";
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

  // ---- speech in ---------------------------------------------------------
  const handleFinal = useCallback(
    (text: string, lang: SpokenLang, meta: FinalMeta) => {
      const id = nextId.current++;
      // Anything said while holding the button is you: it teaches the app your voice.
      if (meta.mode === "en" && meta.audio) learnMyVoice(meta.audio);
      // Take the draft now; the next sentence's draft may start while this one's speaker is checked.
      const d = draftRef.current;
      const draft = { src: d.src, out: d.done ? d.out : "", shown: d.shown };
      resetDraft();
      setHeard(null);

      const decided =
        meta.mode === "auto" && myVoiceRef.current?.ready
          ? whoByVoice(lang, meta)
          : Promise.resolve<Decided>({ who: lang === "them" ? "them" : "me", voice: null, sent: false });

      const add = ({ who, voice, sent }: Decided) => {
        const speaker =
          who === "them" && meta.speaker ? registerSpeaker(`${meta.session}:${meta.speaker}`) : undefined;
        // The voice check already sent this audio for their speaker; otherwise send it now.
        if (speaker && voice) applyVoice(speaker, voice);
        else if (speaker && meta.audio && !sent) identify(speaker, meta.audio);
        // If the last finished draft was made from exactly this sentence, it *is* the translation.
        const reuse = who === "them" && draft.out && norm(draft.src) === norm(text) ? draft.out : null;
        // Otherwise show the draft meanwhile, but only if it doesn't run past this sentence
        // (a commit split between speakers would otherwise show the next person's words here).
        const carried =
          who === "them" && !reuse && draft.shown && norm(text).startsWith(norm(draft.src)) ? draft.shown : undefined;
        if (reuse) {
          setTurns((ts) => [...ts, { id, who, source: text, translation: reuse, status: "done", speaker }]);
          setAnnounceId(id);
          if (readEnglishRef.current) speakEnglish(reuse);
          return;
        }
        setTurns((ts) => [
          ...ts,
          { id, who, source: text, translation: "", status: "translating", draft: carried, speaker },
        ]);
        runTurn(id, text, who);
      };
      turnQueue.current = turnQueue.current.then(() => decided).then(add, () => {});
    },
    [translate, speakTheirs, speakEnglish, updateTurn, resetDraft],
  );

  /** Translate a turn and speak the result: yours in their language, theirs in English if asked. */
  function runTurn(id: number, text: string, who: "them" | "me") {
    const session = pauseCount.current;
    translate(id, text, who === "them" ? "to-en" : "from-en")
      .then((out) => {
        if (!out || !turnsRef.current.some((t) => t.id === id)) return;
        setAnnounceId(id);
        // Paused while it was translating: keep the text, don't start talking.
        if (session !== pauseCount.current) return;
        if (who === "me") speakTheirs(out, id);
        else if (readEnglishRef.current) speakEnglish(out);
      })
      .catch((err: Error) => {
        updateTurn(id, { status: "error", error: err.message });
        setAnnounceId(id);
      });
  }

  const retryTurn = (t: Turn) => {
    // The Try again button goes away while it translates: keep focus in the conversation.
    document.querySelector<HTMLElement>(".transcript [data-slot='scroll-area-viewport']")?.focus();
    updateTurn(t.id, { status: "translating", error: undefined, translation: "" });
    runTurn(t.id, t.source, t.who);
  };

  const handleFinalRef = useRef(handleFinal);
  handleFinalRef.current = handleFinal;
  const requestDraftRef = useRef(requestDraft);
  requestDraftRef.current = requestDraft;
  const mergeSpeakersRef = useRef(mergeSpeakers);
  mergeSpeakersRef.current = mergeSpeakers;

  useEffect(() => {
    const l = new ScribeListener({
      onFinal: (text, lang, meta) => handleFinalRef.current(text, lang, meta),
      onSpeakersMerged: (session, from, to) => mergeSpeakersRef.current(session, from, to),
      onInterim: (text, lang) => {
        setHeard(text ? { text, lang } : null);
        if (text && lang !== "en" && !talkingRef.current) requestDraftRef.current(text);
      },
      onError: (msg) => {
        if (msg.startsWith("Lost the connection to speech-to-text")) return setReconnecting(true);
        if (msg.startsWith("Microphone blocked") || msg.startsWith("Couldn't open the microphone"))
          setMicBlocked(true);
        setError(msg);
      },
      onActive: (mode) => setMicMode(mode),
      // Only an open socket means speech is getting through again.
      onConnected: () => setReconnecting(false),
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
  }, [on, talking, speaking, handsFree, micRetry]);

  const retryMic = () => {
    setError(null);
    setMicBlocked(false);
    setMicRetry((n) => n + 1);
  };

  // ---- push to talk ------------------------------------------------------
  const startTalking = useCallback(() => {
    if (!on || micBlocked || reconnecting) return;
    setError(null);
    interruptPlayback();
    resetDraft();
    setTalking(true);
  }, [on, micBlocked, reconnecting, interruptPlayback, resetDraft]);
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
      if (el.closest("[data-record]")) return true;
      return !el.closest("input, textarea, select, button, a, [contenteditable], [role], [data-slot]");
    };
    const down = (e: KeyboardEvent) => {
      if (e.code !== "Space" || !on || !ours(e)) return;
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
    setMicBlocked(false);
    setReconnecting(false);
    focusAfter.current = next ? "talk" : "start";
    if (next) setStarted(true);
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
        : micBlocked
          ? { tone: "off", text: "Microphone off" }
          : reconnecting
            ? { tone: "off", text: "Reconnecting…" }
            : !micMode
              ? { tone: "off", text: "Connecting…" }
              : micMode === "auto"
                ? { tone: "them", text: "Listening", more: " to both of you" }
                : { tone: "them", text: `Listening for ${lang.name}` };

  const talkLabel = talking ? (tapped ? "Tap to translate" : "Release to translate") : "Reply in English";
  const announced = turns.find((t) => t.id === announceId && t.status !== "translating");
  const speakerOf = (t: Turn) => (t.speaker ? speakers[resolveSpeaker(t.speaker)] : undefined);

  return (
    <main className="app">
      <header className="top">
        <LanguageMenu current={lang} hasConversation={turns.length > 0} />
        <Dialog presentation="auto">
          <DialogTrigger className={buttonVariants({ variant: "outline", size: "icon" })} aria-label="Conversation settings">
            <Settings2 aria-hidden />
          </DialogTrigger>
          <DialogBackdrop className="dialog-backdrop" />
          <DialogContent className="dialog" initialFocus="content">
            <div className="dialog-head">
              <div className="flex flex-col gap-1.5">
                <DialogTitle className="dialog-title">Conversation settings</DialogTitle>
                <DialogDescription className="dialog-desc">
                  How your replies sound and who you&apos;re talking to.
                </DialogDescription>
              </div>
              <DialogClose className={buttonVariants({ variant: "ghost", size: "icon" })} aria-label="Close settings">
                <X aria-hidden />
              </DialogClose>
            </div>
            <Field className="field">
              <FieldLabel>Voice for spoken replies</FieldLabel>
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
              <FieldLabel>Read English aloud</FieldLabel>
              <Switch
                checked={readEnglish}
                onCheckedChange={(next) => {
                  setReadEnglish(next);
                  save(READ_EN_KEY, next ? "1" : "0");
                }}
              >
                <SwitchThumb />
              </Switch>
              <FieldDescription>Speaks their words to you in English once translated.</FieldDescription>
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
              <FieldDescription>Turn off if someone speaks a third language.</FieldDescription>
            </Field>
            <Field className="field">
              <FieldLabel>Conversation context</FieldLabel>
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
                  onConfirm={() => setTurns([])}
                  className="h-11 self-start"
                >
                  Clear conversation
                </ConfirmButton>
              </div>
            )}
          </DialogContent>
        </Dialog>
      </header>

      <SpeakerDialog
        speakerKey={editing ? resolveSpeaker(editing) : null}
        examples={{ name: lang.nameExample, notes: lang.notesPlaceholder }}
        speaker={editing ? (speakers[resolveSpeaker(editing)] ?? null) : null}
        onSave={(edit) => saveSpeaker(editing!, edit)}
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
                    <strong>
                      {status.text}
                      {status.more}
                    </strong>
                    <p className="m-0">
                      {handsFree
                        ? "Just talk. The app works out who is speaking."
                        : `Their ${lang.name} appears here in English. Hold the button to answer.`}
                    </p>
                  </>
                ) : (
                  <>
                    <strong>Their {lang.name} appears here in English</strong>
                    <p className="m-0">Reply in English and they hear you in {lang.name}, in your own voice.</p>
                  </>
                )}
              </div>
            )}
            {turns.map((t) => {
              const sp = speakerOf(t);
              const playing = playingId === t.id;
              const mainLang = t.who === "them" ? "en" : lang.code;
              const sourceLang = t.who === "them" ? lang.code : "en";
              return (
                <article key={t.id} className={cn("turn", t.who, t.status === "error" && "failed")}>
                  <div className="turn-head">
                    {t.who === "me" ? (
                      <span className="who">You</span>
                    ) : sp ? (
                      <ButtonPrimitive
                        className={`speaker spk-${(sp.n - 1) % SPEAKER_COLORS}`}
                        aria-label={
                          sp.name
                            ? `${sp.name}${sp.auto ? ", recognised by voice" : ""}. Edit speaker`
                            : `Speaker ${sp.n}. Name this speaker`
                        }
                        onClick={() => setEditing(resolveSpeaker(t.speaker!))}
                      >
                        {sp.auto && <AudioLines aria-hidden />}
                        <span className="speaker-name">{sp.name || `Speaker ${sp.n}`}</span>
                        <Pencil aria-hidden />
                      </ButtonPrimitive>
                    ) : (
                      <span className="who">Them</span>
                    )}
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
                    {t.who === "me" && t.status === "done" && playing && (
                      <span className="phase speaking">
                        <Volume2 aria-hidden />
                        Playing
                      </span>
                    )}
                    {t.who === "me" && t.status === "done" && !playing && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="turn-play"
                        onClick={() => {
                          interruptPlayback();
                          speakTheirs(t.translation, t.id);
                        }}
                      >
                        <Volume2 aria-hidden />
                        Play
                      </Button>
                    )}
                  </div>
                  {t.status === "error" ? (
                    <>
                      <p className="main" lang={sourceLang}>
                        {t.source}
                      </p>
                      <p className="turn-error">
                        <AlertCircle aria-hidden />
                        <span>Couldn&apos;t translate. {friendlyError(t.error)}</span>
                      </p>
                    </>
                  ) : t.status === "translating" && t.draft && t.translation.length < t.draft.length ? (
                    <p className="main draft" lang={mainLang}>
                      {t.draft}
                    </p>
                  ) : t.translation ? (
                    <p className="main" lang={mainLang}>
                      {t.translation}
                    </p>
                  ) : null}
                  {/* Until the translation arrives, what was said is the thing to read. */}
                  {t.status !== "error" && (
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
                        Retry translation
                      </Button>
                    </div>
                  ) : null}
                </article>
              );
            })}
            {heard && (
              <article className={`turn ${heard.lang === "en" ? "me" : "them"} live`}>
                <div className="turn-head">
                  <span className="who">
                    {/* In hands-free, who's talking isn't settled until the sentence ends. */}
                    {micMode === "auto" && !talking
                      ? "Someone"
                      : heard.lang === "en"
                        ? "You"
                        : "Them"}
                  </span>
                  <span className={cn("phase", talking ? "recording" : "listening")}>
                    <span className="phase-dot" aria-hidden />
                    {talking ? "Recording" : heard.lang !== "en" && draft ? "Live draft" : "Listening…"}
                  </span>
                </div>
                {heard.lang !== "en" && draft && !talking ? (
                  <>
                    <p className="main" lang="en">
                      {draft}
                    </p>
                    <p className="source" lang={lang.code}>
                      {heard.text}
                    </p>
                  </>
                ) : (
                  <p className="main" lang={heard.lang === "en" ? "en" : lang.code}>
                    {heard.text}
                  </p>
                )}
              </article>
            )}
          </ScrollAreaContent>
        </ScrollAreaViewport>
        <ScrollAreaScrollbar orientation="vertical">
          <ScrollAreaThumb />
        </ScrollAreaScrollbar>
        <ScrollAreaScrollToEnd className={cn(buttonVariants({ variant: "outline", size: "sm" }), "jump h-11")}>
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
        {error && (
          <Alert variant="destructive">
            <AlertCircle aria-hidden />
            <p className="m-0 flex-1">{error}</p>
            {!micBlocked && (
              <Button
                variant="ghost"
                size="icon"
                className="-my-2.5 -mr-3 text-destructive"
                aria-label="Dismiss"
                onClick={() => setError(null)}
              >
                <X aria-hidden />
              </Button>
            )}
          </Alert>
        )}
        <div className="status-row">
          {/* Before the first start the Start button says it all; the status stays for screen readers. */}
          <p
            className={cn("status", status.tone, ((!on && !started) || (micBlocked && error)) && "sr-only")}
            role="status"
          >
            <span className="dot" aria-hidden />
            <span>
              {status.text}
              {status.more && <span className="status-more">{status.more}</span>}
            </span>
          </p>
          {!on && !started && <p className="status-hint">Works out who&apos;s talking</p>}
          <Label className="hands-free ml-auto">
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
              <Button variant="outline" size="icon-lg" aria-label="Pause translating" onClick={() => toggleOn(false)}>
                <Pause aria-hidden />
              </Button>
              {micBlocked ? (
                <Button size="lg" className="talk" onClick={retryMic}>
                  <RotateCcw aria-hidden />
                  Try microphone again
                </Button>
              ) : reconnecting && !talking ? (
                <Button size="lg" className="talk" disabled focusableWhenDisabled>
                  <Mic aria-hidden />
                  <span className="talk-text">
                    Reply in English
                    <small>When reconnected</small>
                  </span>
                </Button>
              ) : speaking && !talking ? (
                <Button size="lg" className="talk stop-playback" onClick={interruptPlayback}>
                  <Square aria-hidden />
                  Stop playback
                </Button>
              ) : (
                <Button
                  size="lg"
                  className="talk"
                  data-record=""
                  aria-keyshortcuts="Space"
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
                    {!talking && (
                      <small>
                        <span className="hint-touch">Tap or hold</span>
                        <span className="hint-fine">Click, or hold Space</span>
                      </small>
                    )}
                  </span>
                </Button>
              )}
            </>
          )}
        </div>
      </footer>

      <div className="sr-only" aria-live="polite">
        {announced && (
          <p key={`${announced.id}-${announced.status}`}>
            {announced.who === "me" ? "You" : (speakerLabel(announced.speaker) ?? "Them")}:{" "}
            {announced.status === "error" ? (
              "Couldn't translate this. Retry translation is on the message."
            ) : (
              <span lang={announced.who === "them" ? "en" : lang.code}>{announced.translation}</span>
            )}
          </p>
        )}
      </div>
    </main>
  );
}
