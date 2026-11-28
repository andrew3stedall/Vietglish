"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@ui-sdk/react/button";
import { Switch, SwitchThumb } from "@ui-sdk/react/switch";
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
  const [talking, setTalking] = useState(false);
  const [speaking, setSpeaking] = useState(false);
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
  const [handsFree, setHandsFree] = useState(false);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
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
  const bottomRef = useRef<HTMLDivElement | null>(null);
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
        setMicMode(d.micMode);
        setHeard(d.heard);
        setDraft(d.draft);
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

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns, heard, draft]);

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
      await fetch(`/api/voiceprints/${personId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: edit.name, notes: edit.notes }),
      });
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
  /** Queue something to be spoken. The mic pauses while it plays so it doesn't hear itself. */
  const enqueuePlay = useCallback((play: () => Promise<void>) => {
    const gen = playGeneration.current;
    playQueue.current = playQueue.current.then(async () => {
      if (gen !== playGeneration.current) return; // interrupted since queued
      setSpeaking(true);
      try {
        await play();
      } finally {
        stopCurrent.current = null;
        setSpeaking(false);
      }
    });
  }, []);

  /** Speak a translation in their language, in your ElevenLabs voice. */
  const speakTheirs = useCallback(
    (text: string) => {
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
          if (readEnglishRef.current) speakEnglish(reuse);
          return;
        }
        setTurns((ts) => [
          ...ts,
          { id, who, source: text, translation: "", status: "translating", draft: carried, speaker },
        ]);
        translate(id, text, who === "them" ? "to-en" : "from-en")
          .then((out) => {
            if (!out || !turnsRef.current.some((t) => t.id === id)) return;
            if (who === "me") speakTheirs(out);
            else if (readEnglishRef.current) speakEnglish(out);
          })
          .catch((err: Error) => updateTurn(id, { status: "error", error: err.message }));
      };
      turnQueue.current = turnQueue.current.then(() => decided).then(add, () => {});
    },
    [translate, speakTheirs, speakEnglish, updateTurn, resetDraft],
  );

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
      onError: (msg) => setError(msg),
      onActive: setMicMode,
    }, lang);
    listenerRef.current = l;
    return () => l.release();
  }, []);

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
    interruptPlayback();
    resetDraft();
    setTalking(true);
  }, [on, interruptPlayback, resetDraft]);
  const stopTalking = useCallback(() => setTalking(false), []);

  useEffect(() => {
    const typing = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable);
    };
    const down = (e: KeyboardEvent) => {
      if (e.code !== "Space" || typing(e) || !on) return;
      e.preventDefault();
      if (!e.repeat) startTalking();
    };
    const up = (e: KeyboardEvent) => {
      if (e.code !== "Space" || typing(e)) return;
      e.preventDefault();
      stopTalking();
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, [on, startTalking, stopTalking]);

  const toggleOn = (next: boolean) => {
    setError(null);
    if (!next) {
      interruptPlayback();
      resetDraft();
      setHeard(null);
      setTalking(false);
    }
    setOn(next);
  };

  // ---- render ------------------------------------------------------------
  const status = !on
    ? { tone: "off", text: "Translate mode is off" }
    : talking
      ? { tone: "me", text: micMode === "en" ? "Listening to you (English)…" : "Connecting…" }
      : speaking
        ? { tone: "speak", text: "Speaking…" }
        : !micMode
          ? { tone: "them", text: "Connecting…" }
          : micMode === "auto"
            ? {
                tone: "them",
                text: myVoice?.ready
                  ? `Listening hands-free (${lang.name} or English, knows your voice)…`
                  : `Listening hands-free (${lang.name} or English)…`,
              }
            : { tone: "them", text: `Listening for ${lang.name}…` };

  return (
    <main className="app">
      <header className="top">
        <LanguageMenu current={lang} />
        <label data-slot="label" className="power">
          Translate mode
          <Switch checked={on} onCheckedChange={(next) => toggleOn(next)}>
            <SwitchThumb />
          </Switch>
        </label>
      </header>

      <section className="settings">
        <div className="setting">
          <span className="setting-label">My voice</span>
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
            <SelectTrigger className="voice-trigger">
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
        </div>
        <label data-slot="label" className="setting" title="Works out who is talking, so you don't need to hold the button: by your voice once the app knows it, otherwise by language">
          <span className="setting-label">Hands-free</span>
          <Switch
            checked={handsFree}
            onCheckedChange={(next) => {
              setHandsFree(next);
              save(HANDS_FREE_KEY, next ? "1" : "0");
            }}
          >
            <SwitchThumb />
          </Switch>
        </label>
        <label data-slot="label" className="setting">
          <span className="setting-label">Read English to me</span>
          <Switch
            checked={readEnglish}
            onCheckedChange={(next) => {
              setReadEnglish(next);
              save(READ_EN_KEY, next ? "1" : "0");
            }}
          >
            <SwitchThumb />
          </Switch>
        </label>
        <label className="setting notes">
          <span className="setting-label">Who am I talking to?</span>
          <input
            value={notes}
            placeholder={lang.notesPlaceholder}
            onChange={(e) => {
              setNotes(e.target.value);
              save(NOTES_KEY, e.target.value);
            }}
          />
        </label>
        <MyVoiceStatus voice={myVoice} onForget={forgetMyVoice} />
        <SavedPeople people={people} onForget={forgetPerson} />
      </section>

      <SpeakerDialog
        speaker={editing ? (speakers[resolveSpeaker(editing)] ?? null) : null}
        onSave={(edit) => saveSpeaker(editing!, edit)}
        onNotThem={() => editing && notThem(editing)}
        onClose={() => setEditing(null)}
      />

      {!supported && (
        <p className="banner">This browser can't stream the microphone. Try a current Chrome, Edge, Firefox or Safari.</p>
      )}
      {error && (
        <p className="banner" role="alert">
          {error}
          <button type="button" onClick={() => setError(null)} aria-label="Dismiss">
            ×
          </button>
        </p>
      )}

      <section className="transcript" aria-live="polite">
        {turns.length === 0 && !heard && (
          <div className="empty">
            <p>Turn on translate mode and let them talk. Their {lang.name} shows up here in English.</p>
            <p>
              To answer, hold the button below (or hold <kbd>Space</kbd>), speak English, and let go. It is
              spoken back in {lang.name} with your voice.
            </p>
            <p>With Hands-free on, just talk: the app works out who is speaking from the language.</p>
          </div>
        )}
        {turns.map((t) => (
          <article key={t.id} className={`turn ${t.who}`}>
            <div className="who">
              {t.who === "me" ? (
                "You"
              ) : t.speaker && speakers[resolveSpeaker(t.speaker)] ? (
                <button
                  type="button"
                  className={`speaker spk-${(speakers[resolveSpeaker(t.speaker)].n - 1) % SPEAKER_COLORS}`}
                  title="Tap to name this person"
                  onClick={() => setEditing(resolveSpeaker(t.speaker!))}
                >
                  {speakerLabel(t.speaker)}
                  {speakers[resolveSpeaker(t.speaker)].auto ? " ◉" : ""}
                </button>
              ) : (
                "Them"
              )}
            </div>
            {t.status === "error" ? (
              <p className="main err">{t.error}</p>
            ) : t.who === "me" ? (
              <button
                type="button"
                className="main replay"
                title="Play again"
                disabled={!t.translation || t.status !== "done"}
                onClick={() => {
                  interruptPlayback();
                  speakTheirs(t.translation);
                }}
              >
                {t.translation || "…"}
              </button>
            ) : t.status === "translating" && t.draft && t.translation.length < t.draft.length ? (
              <p className="main draft">{t.draft}</p>
            ) : (
              <p className="main">{t.translation || "…"}</p>
            )}
            <p className="source">{t.source}</p>
          </article>
        ))}
        {heard && (
          <article className={`turn ${heard.lang === "en" ? "me" : "them"} live`}>
            <div className="who">
              {heard.lang === "en" ? "You" : heard.lang === "them" ? "Them" : "…"} · hearing
            </div>
            {heard.lang !== "en" && draft && !talking && <p className="main draft">{draft}</p>}
            <p className="source">{heard.text}</p>
          </article>
        )}
        <div ref={bottomRef} />
      </section>

      <footer className="bottom">
        <p className={`status ${status.tone}`}>
          <span className="dot" />
          {status.text}
        </p>
        <Button
          className="talk"
          data-talking={talking ? "" : undefined}
          disabled={!on}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            startTalking();
          }}
          onPointerUp={stopTalking}
          onPointerCancel={stopTalking}
          onContextMenu={(e) => e.preventDefault()}
        >
          {talking ? "Release to translate" : handsFree ? "Hold to force English" : "Hold to talk"}
        </Button>
        {turns.length > 0 && (
          <button type="button" className="clear" onClick={() => setTurns([])}>
            Clear conversation
          </button>
        )}
      </footer>
    </main>
  );
}
