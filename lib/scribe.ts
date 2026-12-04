// Live speech-to-text with ElevenLabs Scribe over its realtime WebSocket.
//
// The mic stays open while translate mode is on and is streamed as 16 kHz PCM to one
// Scribe session at a time. Each session has a fixed mode:
//   "them" - expect their language (Vietnamese, Hindi...: the act's language)
//   "en"   - expect English (you, while holding the talk button)
//   "auto" - hands-free: Scribe detects the language of each sentence
// Switching mode finishes the old session (its last sentence still comes through) and
// opens a new one.
//
// "Only <language> + English" (onlyTwo, on by default) narrows Scribe's language guess to those
// two through secondary_languages. language_code alone is only a hint: with it set to Vietnamese,
// Scribe still writes out other languages it thinks it hears. Within those two, Scribe's tag is
// unreliable on short English ("Ok, sure." comes back tagged vi), so hands-free then decides the
// side from the text instead, except for a language written in the same letters as English
// (Mauritian Creole, Filipino), where the tag is all there is. Audio captured while the new socket connects is queued, not lost.
//
// Exception: the session listening to *them* ("them" or "auto") is parked rather than closed
// while you hold the talk button or while the voice plays. A parked session is fed silence
// (Scribe drops a socket after ~15 s with no audio at all) so it stays connected, and its
// speaker labels (speaker_0, speaker_1...) keep meaning the same people across your replies.
//
// Their sessions run with diarize=true. Scribe then sends a diarized_transcript (words with
// speaker_id) for every commit. A commit can hold several people talking back to back, so it
// is split into speaker runs before it is delivered to the screen.

import { speechCode, type Language } from "./languages";

export type Mode = "them" | "en" | "auto";
/** "them": their language. "en": English (you). */
export type SpokenLang = "them" | "en";

export type Segment = {
  /** Unique per WebSocket session; speaker ids only mean something within one session. */
  session: number;
  segment: number;
  mode: Mode;
};

export type FinalMeta = Segment & {
  /** Scribe's speaker id (e.g. "speaker_1"), or null if unknown. */
  speaker: string | null;
  /** This speaker's audio for this text (16 kHz mono PCM), when it could be cut out. */
  audio: Int16Array | null;
};

export type Final = { text: string; lang: SpokenLang; meta: FinalMeta };

type Handlers = {
  onFinal: (runs: Final[], segment: Segment) => void;
  onInterim: (text: string, lang: SpokenLang, segment: Segment) => void;
  onError: (message: string) => void;
  onActive: (mode: Mode | null) => void;
  /** A stretch of speech was finalised; its finals follow (after speaker labels, if diarizing). */
  onCommitted: (text: string, lang: SpokenLang, segment: Segment) => void;
  onClosed: (session: number) => void;
  /** Scribe decided two speaker ids are the same person. */
  onSpeakersMerged?: (session: number, from: string, to: string) => void;
};

const SAMPLE_RATE = 16000;
const CHUNK_SAMPLES = 1600; // 100 ms
const MAX_QUEUED_CHUNKS = 150; // 15 s of audio while a socket connects
const WS_URL = "wss://api.elevenlabs.io/v1/speech-to-text/realtime";
// How long to hold a commit waiting for its speaker labels before giving up on them.
const DIARIZE_WAIT_MS = 1200;
// Audio sent to a session is kept this long so a sentence's words can be cut back out of it.
const KEEP_AUDIO_SECONDS = 120;
const CLIP_PAD_SECONDS = 0.1;

// Runs on the audio thread: downmixes to mono, resamples to 16 kHz and posts 100 ms Int16 chunks.
const WORKLET = `
class PcmChunker extends AudioWorkletProcessor {
  constructor() {
    super();
    this.step = sampleRate / ${SAMPLE_RATE};
    this.t = 0;
    this.prev = 0;
    this.out = new Int16Array(${CHUNK_SAMPLES});
    this.n = 0;
  }
  process(inputs) {
    const x = inputs[0] && inputs[0][0];
    if (!x) return true;
    const len = x.length;
    let t = this.t;
    while (t < len - 1) {
      const i = Math.floor(t);
      const f = t - i;
      const a = i < 0 ? this.prev : x[i];
      const b = x[i + 1];
      const s = Math.max(-1, Math.min(1, a + (b - a) * f));
      this.out[this.n++] = s < 0 ? s * 0x8000 : s * 0x7fff;
      if (this.n === this.out.length) {
        this.port.postMessage(this.out.buffer, [this.out.buffer]);
        this.out = new Int16Array(${CHUNK_SAMPLES});
        this.n = 0;
      }
      t += this.step;
    }
    this.t = t - len;
    this.prev = x[len - 1];
    return true;
  }
}
registerProcessor("pcm-chunker", PcmChunker);
`;

export function micSupported() {
  return (
    typeof window !== "undefined" &&
    !!navigator.mediaDevices?.getUserMedia &&
    typeof AudioWorkletNode !== "undefined" &&
    typeof WebSocket !== "undefined"
  );
}

function toBase64(buf: ArrayBuffer) {
  const bytes = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(s);
}

type Lang = Pick<Language, "code" | "speech" | "scribeTag" | "letters">;

/** Best guess at a transcript's language from Scribe's tag (when given), falling back to the text itself. */
function pickLang(lang: Lang, code: string | null | undefined, text: string): SpokenLang {
  // Scribe sends ISO 639-3 ("vie", "hin", "eng"), which starts with the 639-1 code
  // (Mauritian Creole is heard as French: "fra"; Mandarin is "zho", set as scribeTag).
  const c = (code ?? "").toLowerCase();
  if (c.startsWith(lang.scribeTag ?? speechCode(lang))) return "them";
  if (c.startsWith("en")) return "en";
  if (lang.letters?.test(text)) return "them";
  // Written in some other script (e.g. Hindi heard as Urdu): still them, since only you speak English.
  return /(?!\p{Script=Latin})\p{L}/u.test(text) ? "them" : "en";
}

/** Drops empty results and sound tags like "(laughs)" or "[music]". */
function clean(text: string | undefined) {
  const t = (text ?? "").trim();
  if (!t || /^[\s([].*[)\]]\s*$/.test(t) || !/[\p{L}\p{N}]/u.test(t)) return "";
  return t;
}

type Token = { token: string; model: string; diarize?: boolean; at: number };

type Word = { text?: string; type?: string; speaker_id?: string | null; start?: number; end?: number };
type Run = { speaker: string | null; words: string[]; start: number; end: number };

/** Groups words into consecutive same-speaker runs, smoothing isolated label changes within a sentence. */
function speakerRuns(words: Word[]): { speaker: string | null; text: string; start: number; end: number }[] {
  const runs: Run[] = [];
  for (const w of words) {
    if (w.type && w.type !== "word") continue;
    const t = (w.text ?? "").trim();
    if (!t) continue;
    const spk = w.speaker_id ?? null;
    const start = typeof w.start === "number" ? w.start : NaN;
    const end = typeof w.end === "number" ? w.end : start;
    const last = runs[runs.length - 1];
    if (last && (last.speaker === spk || spk === null)) {
      last.words.push(t);
      last.start = Math.min(last.start, start);
      last.end = Math.max(last.end, end);
    } else runs.push({ speaker: spk, words: [t], start, end });
  }
  // Absorb one-word blips mid-sentence (diarization jitter at boundaries).
  const out: Run[] = [];
  for (const [i, r] of runs.entries()) {
    const prev = out[out.length - 1];
    const prevOpen = prev && !/[.?!…]$/.test(prev.words[prev.words.length - 1]);
    const blip = r.words.length === 1 && prevOpen && runs[i + 1]?.speaker === prev.speaker &&
      !/[.?!…]$/.test(r.words[0]) && r.start - prev.end < 0.15 && runs[i + 1].start - r.end < 0.15;
    if (prev && (prev.speaker === r.speaker || blip)) {
      prev.words.push(...r.words);
      prev.start = Math.min(prev.start, r.start);
      prev.end = Math.max(prev.end, r.end);
    } else out.push({ ...r, words: [...r.words] });
  }
  return out.map((r) => ({ speaker: r.speaker, text: r.words.join(" "), start: r.start, end: r.end }));
}

let sessionCounter = 0;

class TokenPool {
  private spare: Promise<Token> | null = null;

  async take(): Promise<Token> {
    const spare = this.spare;
    this.spare = null;
    let tok: Token | null = null;
    if (spare) {
      tok = await spare.catch(() => null);
      // Tokens last 15 minutes; don't use one that's close to expiring.
      if (tok && Date.now() - tok.at > 10 * 60_000) tok = null;
    }
    tok ??= await this.fetch();
    this.prefetch();
    return tok;
  }

  prefetch() {
    if (this.spare) return;
    const p = this.fetch();
    p.catch(() => {
      if (this.spare === p) this.spare = null;
    });
    this.spare = p;
  }

  private async fetch(): Promise<Token> {
    const res = await fetch("/api/scribe-token", { cache: "no-store" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.token) throw new Error(data.error ?? `Token request failed (HTTP ${res.status})`);
    return { token: data.token, model: data.model, diarize: data.diarize, at: Date.now() };
  }
}

type Pending = {
  text?: string; // cleaned commit text, once known
  code?: string | null; // Scribe's language tag (auto mode)
  needsLang: boolean; // auto mode: wait for committed_transcript_with_timestamps
  words?: Word[]; // from diarized_transcript
  tsWords?: Word[]; // from committed_transcript_with_timestamps (auto mode): timings without speakers
  timer?: ReturnType<typeof setTimeout>;
  timedOut?: boolean;
};

class Session {
  readonly id = ++sessionCounter;
  /** Parked: fed silence, errors suppressed. */
  quiet = false;
  private ws: WebSocket | null = null;
  private queue: ArrayBuffer[] = [];
  // Everything sent so far, as chunks; recStart is the sample index of rec[0]. Scribe's word
  // timestamps count seconds of audio received, so they index straight into this.
  private rec: Int16Array[] = [];
  private recStart = 0;
  private recEnd = 0;
  /** Sample index where the last emitted sentence's audio ended. */
  private lastCut = 0;
  private open = false;
  private finishing = false;
  private closed = false;
  private sentAudio = false;
  private diarize = false;
  private dead = false;
  private pending = new Map<number, Pending>();
  private nextSegment = 0;
  private lastSegment = -1;
  private lastEmitted = -1;
  private flushSegment = -1;

  constructor(
    readonly mode: Mode,
    private language: Lang,
    /** Only their language and English (see the top of this file). */
    private onlyTwo: boolean,
    private tokens: TokenPool,
    private h: Handlers,
    private onDead: (s: Session) => void,
  ) {
    void this.connect();
  }

  private lang(text: string, code?: string | null): SpokenLang {
    if (this.mode !== "auto") return this.mode;
    return pickLang(this.language, this.restricted ? this.textOnly(code) : code, text);
  }

  /**
   * With "Only … + English", the tag is dropped and the text decides, except for a language written in the same
   * letters as English (Mauritian Creole, Filipino): there the text can't tell, so the tag is the only guess.
   */
  private textOnly(code: string | null | undefined) {
    return this.language.letters ? null : code;
  }

  /** Whether this socket was opened with secondary_languages (Scribe v3 only). */
  private restricted = false;

  private async connect() {
    let tok: Token;
    try {
      tok = await this.tokens.take();
    } catch (err) {
      this.h.onError((err as Error).message);
      return this.die();
    }
    if (this.closed) return;

    const q = new URLSearchParams({
      model_id: tok.model,
      token: tok.token,
      audio_format: `pcm_${SAMPLE_RATE}`,
      commit_strategy: "vad",
    });
    if (this.mode !== "en") q.set("vad_silence_threshold_secs", "0.7");
    // Speaker labels for their side. Only scribe_v3_live supports it; other models reject the socket.
    this.diarize = this.mode !== "en" && tok.diarize !== false && tok.model.startsWith("scribe_v3");
    if (this.diarize) q.set("diarize", "true");
    // secondary_languages is a Scribe v3 option; don't risk other models rejecting the socket.
    this.restricted = this.onlyTwo && this.mode !== "en" && tok.model.startsWith("scribe_v3");
    if (this.mode === "auto") {
      q.set("include_language_detection", "true");
      q.set("include_timestamps", "true");
      // Neither one primary: with a primary, noisy short English gets bent toward it ("Ok, cho").
      if (this.restricted) {
        q.append("secondary_languages", speechCode(this.language));
        q.append("secondary_languages", "en");
      }
    } else {
      q.set("language_code", this.mode === "en" ? "en" : speechCode(this.language));
      if (this.restricted) q.append("secondary_languages", "en");
    }

    const ws = new WebSocket(`${WS_URL}?${q}`);
    this.ws = ws;
    ws.onopen = () => {
      this.open = true;
      for (const chunk of this.queue) this.sendNow(chunk, false);
      this.queue = [];
      if (this.finishing) this.commitAndClose();
    };
    ws.onmessage = (ev) => this.onMessage(ev.data);
    ws.onerror = () => {
      /* onclose follows */
    };
    ws.onclose = (ev) => {
      if (!this.finishing && !this.closed && !this.quiet && ev.code !== 1000) {
        this.h.onError(
          `Lost the connection to speech-to-text (${ev.code}${ev.reason ? `: ${ev.reason}` : ""}). Reconnecting…`,
        );
      }
      this.die();
    };
  }

  private onMessage(raw: unknown) {
    if (this.closed || typeof raw !== "string") return;
    let msg: {
      message_type?: string;
      text?: string;
      language_code?: string | null;
      error?: string;
      segment_index?: number;
      words?: Word[];
      from_speaker_id?: string;
      to_speaker_id?: string;
    };
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    const type = msg.message_type;
    if (type === "partial_transcript") {
      const t = clean(msg.text);
      if (t && !this.quiet) this.h.onInterim(t, this.lang(t, msg.language_code), this.segment(this.nextSegment));
    } else if (type === "committed_transcript") {
      const seg = msg.segment_index ?? this.nextSegment;
      if (seg <= this.lastSegment) return;
      this.nextSegment = seg + 1;
      this.lastSegment = seg;
      const p = this.slot(seg);
      p.text = clean(msg.text);
      p.needsLang = this.mode === "auto";
      this.h.onCommitted(p.text, this.lang(p.text, msg.language_code), this.segment(seg));
      p.timer = setTimeout(() => {
        p.timedOut = true;
        this.emitReady();
      }, DIARIZE_WAIT_MS);
      this.emitReady();
    } else if (type === "committed_transcript_with_timestamps" && this.mode === "auto") {
      // Carries the language tag; it has no segment_index, and arrives after its committed_transcript.
      const seg = msg.segment_index ?? this.lastSegment;
      if (seg <= this.lastEmitted) return;
      const p = this.slot(seg);
      p.text ??= clean(msg.text);
      p.code = msg.language_code;
      p.tsWords = msg.words;
      p.needsLang = false;
      this.emitReady();
    } else if (type === "diarized_transcript") {
      if (typeof msg.segment_index !== "number" || msg.segment_index <= this.lastEmitted) return;
      this.slot(msg.segment_index).words = msg.words ?? [];
      this.emitReady();
    } else if (type === "speakers_merged") {
      if (msg.from_speaker_id && msg.to_speaker_id) {
        this.h.onSpeakersMerged?.(this.id, msg.from_speaker_id, msg.to_speaker_id);
      }
    } else if (
      type === "insufficient_audio_activity" ||
      type === "commit_throttled" ||
      type === "session_started" ||
      type === "warning"
    ) {
      if (this.finishing && type === "insufficient_audio_activity") this.close();
    } else if (type && (msg.error || type.endsWith("error") || type.endsWith("exceeded"))) {
      this.h.onError(`Speech-to-text: ${msg.error ?? type}`);
    }
  }

  private slot(seg: number): Pending {
    let p = this.pending.get(seg);
    if (!p) this.pending.set(seg, (p = { needsLang: false }));
    return p;
  }

  private segment(segment: number): Segment {
    return { session: this.id, segment, mode: this.mode };
  }

  /** Keep commits in speech order even when labels for a later commit arrive first. */
  private emitReady() {
    for (const seg of [...this.pending.keys()].sort((a, b) => a - b)) {
      const p = this.pending.get(seg)!;
      if (seg > this.lastSegment || p.text === undefined) break;
      if (p.text && !p.timedOut && (p.needsLang || (this.diarize && !p.words))) break;
      this.emit(seg, p);
    }
    if (this.flushSegment >= 0 && this.lastEmitted >= this.flushSegment) this.close();
  }

  private emit(seg: number, p: Pending) {
    if (p.timer) clearTimeout(p.timer);
    this.pending.delete(seg);
    if (seg > this.lastSegment) return;
    this.lastEmitted = seg;
    const segment = this.segment(seg);
    const text = p.text;
    if (!text) return this.h.onFinal([], segment);
    const runs = p.words?.length ? speakerRuns(p.words) : [];
    const said = runs.map((r) => ({ ...r, text: clean(r.text) })).filter((r) => r.text);
    if (said.length <= 1) {
      const r = said[0];
      this.h.onFinal([{ text, lang: this.lang(text, p.code), meta: {
        ...segment, speaker: r?.speaker ?? null, audio: r ? this.clip(r.start, r.end) : this.wholeClip(p),
      } }], segment);
    } else {
      this.h.onFinal(said.map((r) => ({
        text: r.text,
        // A single language tag cannot cover several speakers.
        lang: this.mode === "auto" ? pickLang(this.language, this.textOnly(p.code), r.text) : this.mode,
        meta: { ...segment, speaker: r.speaker, audio: this.clip(r.start, r.end) },
      })), segment);
    }
    this.lastCut = this.recEnd;
  }

  /** A sentence's audio without speaker labels: from its word timings, or (talk button) everything since the last sentence. */
  private wholeClip(p: Pending): Int16Array | null {
    const timed = (p.tsWords ?? []).filter(
      (w) => (!w.type || w.type === "word") && typeof w.start === "number" && typeof w.end === "number",
    );
    if (timed.length) {
      return this.clip(Math.min(...timed.map((w) => w.start!)), Math.max(...timed.map((w) => w.end!)));
    }
    if (this.mode !== "en") return null;
    // The voiceprint server takes at most 30 s.
    return this.clipSamples(Math.max(this.lastCut, this.recEnd - 30 * SAMPLE_RATE), this.recEnd);
  }

  /** The audio between two of Scribe's timestamps (seconds since the session's first chunk). */
  private clip(startSec: number, endSec: number): Int16Array | null {
    if (!Number.isFinite(startSec) || !Number.isFinite(endSec) || endSec <= startSec) return null;
    return this.clipSamples(
      Math.floor((startSec - CLIP_PAD_SECONDS) * SAMPLE_RATE),
      Math.ceil((endSec + CLIP_PAD_SECONDS) * SAMPLE_RATE),
    );
  }

  /** Recorded audio between two sample indexes, clamped to what is still kept. */
  private clipSamples(start: number, end: number): Int16Array | null {
    const a = Math.max(this.recStart, start);
    const b = Math.min(this.recEnd, end);
    if (b <= a) return null;
    const out = new Int16Array(b - a);
    let pos = this.recStart;
    for (const c of this.rec) {
      const from = Math.max(a, pos);
      const to = Math.min(b, pos + c.length);
      if (to > from) out.set(c.subarray(from - pos, to - pos), from - a);
      pos += c.length;
      if (pos >= b) break;
    }
    return out;
  }

  private flushPending() {
    for (const seg of [...this.pending.keys()].sort((a, b) => a - b)) {
      this.emit(seg, this.pending.get(seg)!);
    }
  }

  private sendNow(chunk: ArrayBuffer, commit: boolean) {
    const pcm = new Int16Array(chunk);
    this.rec.push(pcm);
    this.recEnd += pcm.length;
    while (this.rec.length && this.recEnd - this.recStart - this.rec[0].length > KEEP_AUDIO_SECONDS * SAMPLE_RATE) {
      this.recStart += this.rec.shift()!.length;
    }
    this.ws?.send(
      JSON.stringify({
        message_type: "input_audio_chunk",
        audio_base_64: toBase64(chunk),
        commit,
        sample_rate: SAMPLE_RATE,
      }),
    );
    this.sentAudio = true;
  }

  get alive() {
    return !this.finishing && !this.closed;
  }

  send(chunk: ArrayBuffer) {
    if (this.finishing || this.closed) return;
    if (this.open) this.sendNow(chunk, false);
    else if (this.queue.length < MAX_QUEUED_CHUNKS) this.queue.push(chunk);
  }

  /** Stop taking audio, flush whatever was being said, then close. */
  finish() {
    if (this.finishing || this.closed) return;
    this.finishing = true;
    if (this.open) this.commitAndClose();
    else if (!this.queue.length) this.close();
    // Otherwise onopen flushes the queue and commits.
  }

  private commitAndClose() {
    if (!this.sentAudio) return this.close();
    this.flushSegment = this.nextSegment;
    // A short burst of silence carrying commit=true forces the last sentence out.
    this.sendNow(new Int16Array(SAMPLE_RATE / 10).buffer, true);
    setTimeout(() => this.close(), 2500); // in case the commit never comes back
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    try {
      this.ws?.close(1000);
    } catch {
      /* already closed */
    }
    this.die();
  }

  private die() {
    const first = !this.dead;
    this.dead = true;
    this.closed = true;
    if (!first) return;
    this.flushPending();
    this.h.onClosed(this.id);
    this.onDead(this);
  }
}

const SILENCE_CHUNK = new Int16Array(CHUNK_SAMPLES).buffer;

export class ScribeListener {
  private tokens = new TokenPool();
  /** The session the mic feeds. */
  private session: Session | null = null;
  /** Their session, kept connected on silence while you talk or the voice plays. */
  private parked: Session | null = null;
  private desired: Mode | null = null;
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private micStarting: Promise<void> | null = null;
  private micGeneration = 0;
  private retries = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private h: Handlers,
    /** Their language; you always speak English. */
    private language: Lang,
    /** Only listen for their language and English. */
    private onlyTwo = true,
  ) {}

  /** Switch "only their language + English" on or off; reconnects whatever is listening. */
  setOnlyTwo(onlyTwo: boolean) {
    if (this.onlyTwo === onlyTwo) return;
    this.onlyTwo = onlyTwo;
    this.parked?.finish();
    this.parked = null;
    const s = this.session;
    if (!s) return; // a session still being set up reads the new value when it starts
    this.session = null;
    s.finish();
    this.h.onActive(null);
    if (this.desired) this.startSession(this.desired);
  }

  /** Which language to listen for, or null to pause. */
  set(mode: Mode | null) {
    this.desired = mode;
    if (this.session?.mode === mode) return;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    const prev = this.session;
    this.session = null;
    if (prev && prev.mode !== "en" && prev.alive) {
      // Their session: park it (silence keeps it connected and its speaker labels stable).
      if (this.parked !== prev) this.parked?.finish();
      prev.quiet = true;
      this.parked = prev;
    } else {
      prev?.finish();
    }
    this.h.onActive(null);
    if (!mode) return;
    if (mode !== "en" && this.parked) {
      const p = this.parked;
      this.parked = null;
      if (p.mode === mode && p.alive) {
        p.quiet = false;
        this.session = p;
        this.h.onActive(mode);
        return;
      }
      p.finish();
    }
    this.tokens.prefetch();
    void this.ensureMic().then(
      () => {
        if (this.desired === mode && !this.session) this.startSession(mode);
      },
      (err: Error) => {
        if (err.name === "AbortError") return;
        this.desired = null;
        this.h.onError(
          err.name === "NotAllowedError"
            ? "Microphone access was blocked. Allow the mic for this page and try again."
            : `Couldn't open the microphone: ${err.message}`,
        );
      },
    );
  }

  /** Turn the mic off completely (translate mode off). */
  release() {
    this.set(null);
    this.parked?.finish();
    this.parked = null;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    void this.ctx?.close();
    this.ctx = null;
    this.micStarting = null;
    this.micGeneration++;
  }

  private startSession(mode: Mode) {
    const s = new Session(mode, this.language, this.onlyTwo, this.tokens, this.h, (dead) => {
      if (this.parked === dead) this.parked = null; // reconnect fresh when it's needed again
      if (this.session !== dead) return;
      // The current session dropped on its own: reconnect with backoff.
      this.session = null;
      this.h.onActive(null);
      if (this.desired !== mode) return;
      this.retries++;
      const delay = Math.min(8000, 500 * 2 ** (this.retries - 1));
      this.retryTimer = setTimeout(() => {
        this.retryTimer = null;
        if (this.desired === mode && !this.session) this.startSession(mode);
      }, delay);
    });
    this.session = s;
    this.h.onActive(mode);
    // Reset backoff once a session has stayed up for a while.
    setTimeout(() => {
      if (this.session === s) this.retries = 0;
    }, 10_000);
  }

  private ensureMic(): Promise<void> {
    const gen = this.micGeneration;
    this.micStarting ??= (async () => {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      const ctx = new AudioContext();
      const url = URL.createObjectURL(new Blob([WORKLET], { type: "application/javascript" }));
      try {
        await ctx.audioWorklet.addModule(url);
      } finally {
        URL.revokeObjectURL(url);
      }
      const src = ctx.createMediaStreamSource(stream);
      const node = new AudioWorkletNode(ctx, "pcm-chunker");
      node.port.onmessage = (e: MessageEvent<ArrayBuffer>) => {
        this.session?.send(e.data);
        this.parked?.send(SILENCE_CHUNK);
      };
      src.connect(node);
      // Some browsers only run nodes that reach the output. The node writes nothing, so this is silent.
      node.connect(ctx.destination);
      if (ctx.state === "suspended") await ctx.resume();
      if (gen !== this.micGeneration) {
        // Translate mode was switched off while the mic was starting.
        stream.getTracks().forEach((t) => t.stop());
        void ctx.close();
        throw Object.assign(new Error("cancelled"), { name: "AbortError" });
      }
      this.stream = stream;
      this.ctx = ctx;
    })().catch((err) => {
      this.micStarting = null;
      throw err;
    });
    return this.micStarting;
  }
}
