// Every language the app can interpret to and from English: the catalogue an act picks its
// language from. Adding a language means adding an entry here.
//
// Shared by the browser and the server, so keep it free of server-only imports.

export type Language = {
  /** Old screen name and localStorage prefix, e.g. "hinglish" ("hinglish.notes" prefills a new act's notes). */
  slug: string;
  /** Screen name, split where the accent colour starts: ["Viet", "glish"]. */
  brand: [string, string];
  /** The language's English name. */
  name: string;
  /** ISO 639-1 code: stored on acts and scenes, sent to /api/translate and /api/tts and to ElevenLabs. */
  code: string;
  /** Matches letters that this language uses and English doesn't. Tells the two apart when speech-to-text gives no language tag. */
  letters: RegExp;
  /** Example for the "Who am I talking to?" box and a person's notes. */
  notesPlaceholder: string;
  /** Example name for someone you'd talk to, shown when naming a voice. */
  nameExample: string;
  /** Language-specific lines of the translation prompt. */
  prompt: {
    /** What speech recognition tends to get wrong in this language. */
    recognition: string;
    /** How to write English -> this language. */
    fromEnglish: string;
  };
};

export const LANGUAGES: Language[] = [
  {
    slug: "vietglish",
    brand: ["Viet", "glish"],
    name: "Vietnamese",
    code: "vi",
    letters: /[ăâđêôơưàáạảãằắặẳẵầấậẩẫèéẹẻẽềếệểễìíịỉĩòóọỏõồốộổỗờớợởỡùúụủũừứựửữỳýỵỷỹ]/i,
    notesPlaceholder: "e.g. my girlfriend's mum, call her cô, I'm cháu",
    nameExample: "Cô Lan",
    prompt: {
      recognition:
        "Speech recognition makes mistakes, especially missing Vietnamese tone marks, homophones and run-on sentences. Infer what was most likely said from the conversation so far and translate that.",
      fromEnglish:
        "English to Vietnamese: write natural spoken Vietnamese with full diacritics. Choose pronouns and particles (anh/chị/em/cô/chú/bác/bạn, ạ, nhé...) that fit the relationship described in the speaker notes and earlier turns, addressing whoever spoke to me last unless I say otherwise; with no other signal, be warm and polite. Spell out numbers, times and amounts the way someone would say them aloud.",
    },
  },
  {
    slug: "hinglish",
    brand: ["Hin", "glish"],
    name: "Hindi",
    code: "hi",
    letters: /[ऀ-ॿ]/,
    notesPlaceholder: "e.g. my partner's grandmother, call her Dadi ji; I'm a man",
    nameExample: "Dadi ji",
    prompt: {
      recognition:
        "Speech recognition makes mistakes, especially homophones, run-on sentences, and English words mixed into Hindi, which may come out in Devanagari or in Latin letters. Hindi speakers often switch into English mid-sentence; treat the whole utterance as one thought. Infer what was most likely said from the conversation so far and translate that.",
      fromEnglish:
        "English to Hindi: write natural spoken Hindi in Devanagari: the everyday Hindustani people actually speak, keeping common English words (phone, office, ticket, okay...) where a Hindi speaker would use them, not formal Sanskritised Hindi. Choose the level of respect (आप/तुम, -जी, and the matching verb forms) that fits the relationship described in the speaker notes and earlier turns, addressing whoever spoke to me last unless I say otherwise; with no other signal, use आप and be warm and polite. Hindi verbs agree with gender: follow the speaker notes for mine and for whoever I'm addressing, and if they don't say, use masculine forms for me. Spell out numbers, times and amounts the way someone would say them aloud.",
    },
  },
];

export const DEFAULT_LANGUAGE = LANGUAGES[0];

export function languageByCode(code: string | null | undefined): Language | undefined {
  return LANGUAGES.find((l) => l.code === code);
}
