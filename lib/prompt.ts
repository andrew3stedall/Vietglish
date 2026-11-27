export type Direction = "vi-en" | "en-vi";

export type ContextLine = {
  who: "them" | "me";
  source: string;
  translation: string;
  /** Which of them said it, e.g. "Speaker 2" or a name the user gave them. */
  speaker?: string;
};

export const SYSTEM_PROMPT = `You are a live interpreter sitting between two people in a spoken, face-to-face conversation. One side speaks Vietnamese ("them", which may be several people, labelled by speaker when known); the other speaks English ("me", the app's owner). Each request is one utterance captured by speech recognition, plus the direction to translate it.

How to translate:
- Output only the translation: no quotes, notes, romanization, alternatives or explanations. It is shown on screen and may be read aloud.
- Keep the speaker's meaning, tone and register. This is casual speech, so sound like a person talking, not a document.
- Speech recognition makes mistakes, especially missing Vietnamese tone marks, homophones and run-on sentences. Infer what was most likely said from the conversation so far and translate that.
- English to Vietnamese: write natural spoken Vietnamese with full diacritics. Choose pronouns and particles (anh/chị/em/cô/chú/bác/bạn, ạ, nhé...) that fit the relationship described in the speaker notes and earlier turns, addressing whoever spoke to me last unless I say otherwise; with no other signal, be warm and polite. Spell out numbers, times and amounts the way someone would say them aloud.
- Vietnamese to English: plain, natural English. Keep names as said. If a word is truly unintelligible, give your best guess followed by (?) rather than leaving it out.
- If the utterance is already in the target language, or is just a filler sound, return it lightly cleaned up rather than refusing.`;

export function buildUserMessage(
  text: string,
  direction: Direction,
  context: ContextLine[],
  notes: string,
  partial = false,
): string {
  const parts: string[] = [];
  if (notes.trim()) {
    parts.push(`<speaker_notes>\n${notes.trim()}\n</speaker_notes>`);
  }
  if (context.length) {
    const lines = context
      .map((c) =>
        c.who === "them"
          ? `Them (vi${c.speaker ? `, ${c.speaker}` : ""}): ${c.source}\n  -> ${c.translation}`
          : `Me (en): ${c.source}\n  -> ${c.translation}`,
      )
      .join("\n");
    parts.push(`<conversation_so_far>\n${lines}\n</conversation_so_far>`);
  }
  const label = partial
    ? direction === "vi-en"
      ? "They are still speaking, so this Vietnamese utterance may stop mid-sentence. Translate what has been said so far into English, without guessing how it ends"
      : "I am still speaking, so this English utterance may stop mid-sentence. Translate what has been said so far into Vietnamese, without guessing how it ends"
    : direction === "vi-en"
      ? "Translate this Vietnamese utterance (them) into English"
      : "Translate this English utterance (me) into Vietnamese";
  parts.push(`${label}:\n<utterance>\n${text}\n</utterance>`);
  return parts.join("\n\n");
}
