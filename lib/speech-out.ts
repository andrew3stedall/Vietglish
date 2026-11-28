// Plays /api/tts as it streams in and reports which character is being spoken, so the screen can
// light up each word in time with the voice.
//
// The stream is newline-delimited JSON: 24 kHz 16-bit PCM in `audio_base64`, plus `alignment` with
// the start time of each character of the text, counted from the start of the whole clip. Chunks
// are scheduled back to back on an AudioContext. If the network falls behind, the next chunk starts
// a little later, so the clock is mapped back to clip time piece by piece.

const RATE = 24000;
/** Head start for the first chunk, so it isn't scheduled in the past. */
const LEAD_S = 0.05;

let ctx: AudioContext | null = null;

/** Make (or wake) the playback context. Call it from a tap or key press: browsers only let audio start after one. */
export function unlockAudio(): AudioContext | null {
  if (typeof AudioContext === "undefined") return null;
  ctx ??= new AudioContext();
  if (ctx.state === "suspended") void ctx.resume().catch(() => {});
  return ctx;
}

export type Playback = {
  /** Resolves when the clip has finished or was stopped; rejects with the server's message if it failed. */
  done: Promise<void>;
  stop: () => void;
};

type Piece = { at: number; ctxAt: number; dur: number };

/**
 * Speak `text` in a voice, playing it as it arrives. `onChar` gets the index in `text` of the
 * character being spoken (-1 before the voice starts), each time it moves on.
 */
export function playSpeech(
  body: { text: string; voiceId: string; lang: string },
  onChar: (index: number) => void,
): Playback {
  const ac = unlockAudio();
  const ctrl = new AbortController();
  const sources: AudioBufferSourceNode[] = [];
  const pieces: Piece[] = [];
  const starts: number[] = []; // start time of each character, in seconds of clip
  let clipEnd = 0; // seconds of clip scheduled so far
  let ctxEnd = 0; // when the last scheduled chunk ends, on the context clock
  let odd: number | null = null; // a byte left over when a chunk splits a sample
  let stopped = false;
  let raf = 0;
  let last = -2;
  let wake: () => void = () => {};
  const stoppedSignal = new Promise<void>((resolve) => (wake = resolve));

  const tick = () => {
    if (stopped || !ac) return;
    const now = ac.currentTime;
    let t = -1;
    for (const p of pieces) {
      if (p.ctxAt > now) break;
      t = p.at + Math.min(now - p.ctxAt, p.dur);
    }
    let ch = -1;
    if (t >= 0) {
      // The last character that has started.
      let lo = 0;
      let hi = starts.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (starts[mid] <= t) lo = mid + 1;
        else hi = mid;
      }
      ch = lo - 1;
    }
    if (ch !== last) {
      last = ch;
      onChar(ch);
    }
    raf = requestAnimationFrame(tick);
  };

  const schedule = (b64: string) => {
    if (!ac || stopped) return;
    let bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    if (odd !== null) {
      const joined = new Uint8Array(bytes.length + 1);
      joined[0] = odd;
      joined.set(bytes, 1);
      bytes = joined;
      odd = null;
    }
    if (bytes.length % 2) {
      odd = bytes[bytes.length - 1];
      bytes = bytes.subarray(0, bytes.length - 1);
    }
    const n = bytes.length / 2;
    if (!n) return;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
    const buf = ac.createBuffer(1, n, RATE);
    const data = buf.getChannelData(0);
    for (let i = 0; i < n; i++) data[i] = view.getInt16(i * 2, true) / 32768;
    const src = ac.createBufferSource();
    src.buffer = buf;
    src.connect(ac.destination);
    const at = Math.max(ctxEnd, ac.currentTime + LEAD_S);
    src.start(at);
    sources.push(src);
    pieces.push({ at: clipEnd, ctxAt: at, dur: buf.duration });
    clipEnd += buf.duration;
    ctxEnd = at + buf.duration;
    raf ||= requestAnimationFrame(tick);
  };

  const line = (l: string) => {
    if (!l.trim()) return;
    const msg = JSON.parse(l) as {
      audio_base64?: string;
      alignment?: { character_start_times_seconds?: number[] } | null;
    };
    const times = msg.alignment?.character_start_times_seconds;
    if (times) for (const s of times) starts.push(s);
    if (msg.audio_base64) schedule(msg.audio_base64);
  };

  const stop = () => {
    if (stopped) return;
    stopped = true;
    ctrl.abort();
    cancelAnimationFrame(raf);
    for (const s of sources) {
      try {
        s.stop();
      } catch {
        /* not started */
      }
    }
    wake();
  };

  const run = async () => {
    if (!ac) throw new Error("This browser can't play audio.");
    const res = await fetch("/api/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    if (!res.ok || !res.body) {
      const data = await res.json().catch(() => null);
      throw new Error(data?.error ?? `Couldn't play the voice (HTTP ${res.status}).`);
    }
    if (ac.state === "suspended") await ac.resume().catch(() => {});
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffered = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffered += decoder.decode(value, { stream: true });
      for (let i = buffered.indexOf("\n"); i >= 0; i = buffered.indexOf("\n")) {
        line(buffered.slice(0, i));
        buffered = buffered.slice(i + 1);
      }
    }
    line(buffered + decoder.decode());
    // Let the last chunk finish playing.
    const left = ctxEnd - ac.currentTime;
    if (left > 0) {
      await Promise.race([new Promise((resolve) => setTimeout(resolve, left * 1000 + 30)), stoppedSignal]);
    }
  };

  const done = run().then(stop, (err: Error) => {
    const wasStopped = stopped;
    stop(); // silence anything already scheduled
    if (!wasStopped) throw err;
  });

  return { done, stop };
}
