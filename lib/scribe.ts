// Live speech-to-text with ElevenLabs Scribe over its realtime WebSocket.
//
// The mic stays open while translate mode is on and is streamed as 16 kHz PCM to one
// Scribe session at a time. Each session has a fixed mode:
//   "vi"   - expect Vietnamese (them)
//   "en"   - expect English (you, while holding the talk button)
//   "auto" - hands-free: Scribe detects the language of each sentence
// Switching mode finishes the old session (its last sentence still comes through) and
// opens a new one. Audio captured while the new socket connects is queued, not lost.

export type Mode = "vi" | "en" | "auto";
export type SpokenLang = "vi" | "en";

type Handlers = {
  onFinal: (text: string, lang: SpokenLang) => void;
  onInterim: (text: string, lang: SpokenLang | null) => void;
  onError: (message: string) => void;
  onActive: (mode: Mode | null) => void;
};

const SAMPLE_RATE = 16000;
const CHUNK_SAMPLES = 1600; // 100 ms
const MAX_QUEUED_CHUNKS = 150; // 15 s of audio while a socket connects
const WS_URL = "wss://api.elevenlabs.io/v1/speech-to-text/realtime";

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

const VI_CHARS = /[ăâđêôơưàáạảãằắặẳẵầấậẩẫèéẹẻẽềếệểễìíịỉĩòóọỏõồốộổỗờớợởỡùúụủũừứựửữỳýỵỷỹ]/i;

/** Best guess at a transcript's language from Scribe's tag, falling back to the text itself. */
function pickLang(code: string | null | undefined, text: string): SpokenLang {
  const c = (code ?? "").toLowerCase();
  if (c.startsWith("vi")) return "vi";
  if (c.startsWith("en")) return "en";
  return VI_CHARS.test(text) ? "vi" : "en";
}

/** Drops empty results and sound tags like "(laughs)" or "[music]". */
function clean(text: string | undefined) {
  const t = (text ?? "").trim();
  if (!t || /^[\s([].*[)\]]\s*$/.test(t) || !/[\p{L}\p{N}]/u.test(t)) return "";
  return t;
}

type Token = { token: string; model: string; at: number };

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
    return { token: data.token, model: data.model, at: Date.now() };
  }
}

class Session {
  private ws: WebSocket | null = null;
  private queue: string[] = [];
  private open = false;
  private finishing = false;
  private closed = false;
  private sentAudio = false;

  constructor(
    readonly mode: Mode,
    private tokens: TokenPool,
    private h: Handlers,
    private onDead: (s: Session) => void,
  ) {
    void this.connect();
  }

  private lang(text: string, code?: string | null): SpokenLang {
    return this.mode === "auto" ? pickLang(code, text) : this.mode;
  }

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
    if (this.mode === "auto") {
      q.set("include_language_detection", "true");
      q.set("include_timestamps", "true");
    } else {
      q.set("language_code", this.mode);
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
      if (!this.finishing && !this.closed && ev.code !== 1000) {
        this.h.onError(`Speech-to-text connection closed (${ev.code}${ev.reason ? `: ${ev.reason}` : ""}).`);
      }
      this.die();
    };
  }

  private onMessage(raw: unknown) {
    if (typeof raw !== "string") return;
    let msg: { message_type?: string; text?: string; language_code?: string | null; error?: string };
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    const type = msg.message_type;
    if (type === "partial_transcript") {
      const t = (msg.text ?? "").trim();
      this.h.onInterim(t, t ? this.lang(t, msg.language_code) : null);
    } else if (type === "committed_transcript" && this.mode !== "auto") {
      const t = clean(msg.text);
      this.h.onInterim("", null);
      if (t) this.h.onFinal(t, this.lang(t));
      if (this.finishing) this.close();
    } else if (type === "committed_transcript_with_timestamps" && this.mode === "auto") {
      const t = clean(msg.text);
      this.h.onInterim("", null);
      if (t) this.h.onFinal(t, this.lang(t, msg.language_code));
      if (this.finishing) this.close();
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

  private sendNow(audio: string, commit: boolean) {
    this.ws?.send(
      JSON.stringify({
        message_type: "input_audio_chunk",
        audio_base_64: audio,
        commit,
        sample_rate: SAMPLE_RATE,
      }),
    );
    this.sentAudio = true;
  }

  send(audio: string) {
    if (this.finishing || this.closed) return;
    if (this.open) this.sendNow(audio, false);
    else if (this.queue.length < MAX_QUEUED_CHUNKS) this.queue.push(audio);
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
    // A short burst of silence carrying commit=true forces the last sentence out.
    this.sendNow(toBase64(new Int16Array(SAMPLE_RATE / 10).buffer), true);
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
    this.closed = true;
    this.onDead(this);
  }
}

export class ScribeListener {
  private tokens = new TokenPool();
  private session: Session | null = null;
  private desired: Mode | null = null;
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private micStarting: Promise<void> | null = null;
  private micGeneration = 0;
  private retries = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private h: Handlers) {}

  /** Which language to listen for, or null to pause. */
  set(mode: Mode | null) {
    this.desired = mode;
    if (this.session?.mode === mode) return;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    this.session?.finish();
    this.session = null;
    this.h.onActive(null);
    if (!mode) return;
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
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    void this.ctx?.close();
    this.ctx = null;
    this.micStarting = null;
    this.micGeneration++;
  }

  private startSession(mode: Mode) {
    const s = new Session(mode, this.tokens, this.h, (dead) => {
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
      node.port.onmessage = (e: MessageEvent<ArrayBuffer>) => this.session?.send(toBase64(e.data));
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
