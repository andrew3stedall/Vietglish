// Their speech, one sentence at a time.
//
// Speech-to-text only finalises a stretch of speech when the speaker pauses, which can be several
// sentences later; until then each partial transcript is the whole stretch so far. So while they talk,
// each sentence that's clearly finished (more words have followed it, and it read the same in the
// previous update) gets its own bubble straight away, and the live bubble shows only the sentence
// still being said. If a later update shows a finished sentence was wrong, its bubble is fixed (words
// revised) or taken back into the live bubble (it ran on after all). When the stretch is finalised,
// its sentences are lined up with those bubbles.
//
// SentenceTracker only decides; the screen (app/translator.tsx) makes and changes the bubbles.

/** For comparing transcripts: ignore case, spacing and punctuation. */
export const norm = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

// Sentence-ending punctuation (Hindi uses the danda), any closing quotes or brackets, then a space.
const SENTENCE_END = /[.?!…।]+["'”’)\]]*\s+/gu;
const ABBREVIATION = /(?:^|\s)(?:mr|mrs|ms|dr|st|jr|sr|vs|etc|e\.g|i\.e)\.$/i;

/**
 * Split a transcript into sentences. Only punctuation followed by more words splits: speech-to-text
 * often puts a full stop after the last word heard so far and moves it once more words come.
 */
export function splitSentences(text: string): string[] {
  const out: string[] = [];
  let from = 0;
  for (const m of text.matchAll(SENTENCE_END)) {
    const end = m.index + m[0].length;
    const sentence = text.slice(from, end).trim();
    if (ABBREVIATION.test(sentence)) continue;
    out.push(sentence);
    from = end;
  }
  const rest = text.slice(from).trim();
  if (rest) out.push(rest);
  return out;
}

/** A sentence that has its own bubble (`id` is the bubble's turn id). */
export type Locked = { id: number; text: string };

export type Update = {
  /** Bubbles to take down: their sentence ran on, so their words are back in the live bubble. */
  reopen: Locked[];
  /** Bubbles whose words were revised (`text` is already the new words). */
  revise: Locked[];
  /** Newly finished sentences that need a bubble, in order: call add() for each. */
  lock: string[];
  /** What the live bubble should show: the sentence still being said. */
  rest: string;
};

export type Claim = {
  /** The bubble for this sentence. */
  id: number;
  /** Its words differ from the bubble's. */
  changed: boolean;
  /** Later bubbles this sentence turned out to run into: take them down. */
  absorbed: number[];
};

export class SentenceTracker {
  /** Bubbles of the stretch being spoken, in order. */
  private locked: Locked[] = [];
  /** Bubbles of finalised stretches, waiting for their finals. */
  private committing: Locked[] = [];
  /** The finished sentences in the previous partial transcript. */
  private prevDone: string[] = [];
  private last = "";

  /** A new partial transcript of the current stretch. Null if it's a repeat (Scribe sends most twice). */
  update(text: string): Update | null {
    if (text === this.last) return null;
    this.last = text;
    const parts = splitSentences(text);
    const done = parts.slice(0, -1); // the last one is still being said
    const reopen = done.length < this.locked.length ? this.locked.splice(done.length) : [];
    const revise: Locked[] = [];
    this.locked.forEach((l, i) => {
      if (norm(done[i]) === norm(l.text)) return;
      l.text = done[i];
      revise.push(l);
    });
    const lock: string[] = [];
    for (let i = this.locked.length; i < done.length; i++) {
      const before = this.prevDone[i];
      if (before === undefined || norm(before) !== norm(done[i])) break;
      lock.push(done[i]);
    }
    this.prevDone = done;
    return { reopen, revise, lock, rest: parts.slice(this.locked.length + lock.length).join(" ") };
  }

  /** Record the bubble made for a sentence from `lock`. */
  add(id: number, text: string) {
    this.locked.push({ id, text });
  }

  /** The stretch was finalised: its bubbles wait for its finals, and the next stretch starts afresh. */
  commit() {
    this.committing.push(...this.locked);
    this.locked = [];
    this.prevDone = [];
    this.last = "";
  }

  /** A sentence of a finalised stretch, in order: the bubble already up for it, if any. */
  claim(sentence: string): Claim | null {
    const first = this.committing.shift();
    if (!first) return null;
    const whole = norm(sentence);
    const head = norm(first.text);
    const absorbed: number[] = [];
    if (whole !== head && whole.startsWith(head)) {
      let rest = whole.slice(head.length).trim();
      while (this.committing[0] && rest && rest.startsWith(norm(this.committing[0].text))) {
        rest = rest.slice(norm(this.committing[0].text).length).trim();
        absorbed.push(this.committing.shift()!.id);
      }
    }
    return { id: first.id, changed: whole !== head, absorbed };
  }

  /** After a finalised stretch's last final: bubbles that matched no sentence in it. */
  leftovers(): Locked[] {
    const out = this.committing;
    this.committing = [];
    return out;
  }

  clear() {
    this.locked = [];
    this.committing = [];
    this.prevDone = [];
    this.last = "";
  }
}
