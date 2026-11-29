import type { Language } from "./languages";

/** "to-en": their language into English. "from-en": my English into their language. */
export type Direction = "to-en" | "from-en";
export type TranslationResult = { translation: string; note?: string };

export type ContextLine = {
  who: "them" | "me";
  source: string;
  translation: string;
  /** Which of them said it, e.g. "Speaker 2" or a name the user gave them. */
  speaker?: string;
};

export function systemPrompt(lang: Language): string {
  return `You are a live interpreter sitting between two people in a spoken, face-to-face conversation. One side speaks ${lang.name} ("them", which may be several people, labelled by speaker when known); the other speaks English ("me", the app's owner). Each request is one utterance captured by speech recognition, plus the direction to translate it.

How to translate:
- Put only the speaker's translated words in the translation field. It may be read aloud. Never put quotes around it or include notes, explanations, alternatives, romanization, or discussion of what language was heard in that field.
- Use the note field for a brief English interpreter note only when it helps the listener understand a material issue, such as unclear recognition or speech in an unexpected language. Otherwise leave it empty. If nothing intelligible can be translated, leave the translation empty and explain briefly in the note.
- Keep the speaker's meaning, tone and register. This is casual speech, so sound like a person talking, not a document.
- ${lang.prompt.recognition}
- ${lang.prompt.fromEnglish}
- ${lang.name} to English: plain, natural English. Keep names as said. If a word is truly unintelligible, make a best guess when possible and put the uncertainty in the note.
- If the utterance is already in the target language, or is just a filler sound, return it lightly cleaned up rather than refusing.`;
}

export function buildUserMessage(
  lang: Language,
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
          ? `Them (${lang.code}${c.speaker ? `, ${c.speaker}` : ""}): ${c.source}\n  -> ${c.translation}`
          : `Me (en): ${c.source}\n  -> ${c.translation}`,
      )
      .join("\n");
    parts.push(`<conversation_so_far>\n${lines}\n</conversation_so_far>`);
  }
  const label = partial
    ? direction === "to-en"
      ? `They are still speaking, so this ${lang.name} utterance may stop mid-sentence. Translate what has been said so far into English, without guessing how it ends`
      : `I am still speaking, so this English utterance may stop mid-sentence. Translate what has been said so far into ${lang.name}, without guessing how it ends`
    : direction === "to-en"
      ? `Translate this ${lang.name} utterance (them) into English`
      : `Translate this English utterance (me) into ${lang.name}`;
  parts.push(`${label}:\n<utterance>\n${text}\n</utterance>`);
  return parts.join("\n\n");
}
