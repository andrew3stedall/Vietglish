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
  /** ISO 639-1 code, or ISO 639-3 when the language has no two-letter one ("mfe", "fil"). Stored on acts and scenes, sent to /api/translate and /api/tts. */
  code: string;
  /**
   * ISO 639-1 code that ElevenLabs hears and speaks this language as, when it doesn't support the
   * language itself (Mauritian Creole goes through French). Leave out to use `code`. See speechCode().
   */
  speech?: string;
  /**
   * The ISO 639-3 code Scribe tags this language with, when it doesn't start with `speech` ("zho" for
   * Mandarin, where "zh" is the 639-1 code). Leave out when Scribe's tag starts with the code. See pickLang().
   */
  scribeTag?: string;
  /**
   * Matches letters that this language uses and English doesn't. Tells the two apart when speech-to-text gives no
   * language tag. null when it's written in the same plain Latin letters as English: then only the tag can tell.
   */
  letters: RegExp | null;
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
  {
    slug: "thaiglish",
    brand: ["Thai", "glish"],
    name: "Thai",
    code: "th",
    letters: /[\u0E00-\u0E7F]/,
    notesPlaceholder: "e.g. my girlfriend's mum, call her khun mae; I'm a man",
    nameExample: "Pa Noi",
    prompt: {
      recognition:
        "Speech recognition makes mistakes, especially wrong tones or vowel lengths that turn into different words, homophones, and English loanwords written in Thai script. Thai is written without spaces between words and often without punctuation, so sentence boundaries may be missing. Infer what was most likely said from the conversation so far and translate that.",
      fromEnglish:
        "English to Thai: write natural spoken Thai in Thai script: the everyday register people actually speak, not formal written Thai. Thai marks the speaker's gender: use ผม and ครับ if I'm a man, ฉัน and ค่ะ (คะ in questions) if I'm a woman; follow the speaker notes, and if they don't say, use masculine forms for me. Choose kin terms and titles (พี่/น้อง/ป้า/ลุง/น้า/คุณ/แม่...) that fit the relationship described in the speaker notes and earlier turns, addressing whoever spoke to me last unless I say otherwise; with no other signal, be warm and polite, with polite particles. Leave out pronouns where a Thai speaker would. Spell out numbers, times and amounts the way someone would say them aloud.",
    },
  },
  {
    slug: "kreolglish",
    brand: ["Kreol", "glish"],
    name: "Mauritian Creole",
    code: "mfe",
    // ElevenLabs has no Mauritian Creole for speech-to-text or the voice. It is French-based, so it is
    // heard and spoken as French: the prompt warns Claude about French spellings, and the voice has a French accent.
    speech: "fr",
    letters: null,
    notesPlaceholder: "e.g. my partner's aunt, call her Tantine; she mixes in French",
    nameExample: "Tantine Marie",
    prompt: {
      recognition:
        "Speech recognition has no Mauritian Creole and hears it as French, so expect Creole written in French spelling or bent into similar-sounding French words (\"mo pa kone\" as \"moi pas connais\"), plus homophones and run-on sentences. Mauritians also switch into French and English mid-sentence; treat the whole utterance as one thought. Infer what was most likely said from the conversation so far and translate that.",
      fromEnglish:
        "English to Mauritian Creole: write natural spoken Mauritian Creole (Kreol Morisien), not French and not Réunion or Seychelles Creole, in the standard spelling (Lortograf Kreol Morisien: mo, to, li, nou, zot, pe, pou, finn, ki manyer). Keep the French and English words Mauritians actually use. Use ou with elders and people I don't know well and to with family and friends my own age, following the relationship described in the speaker notes and earlier turns, addressing whoever spoke to me last unless I say otherwise; with no other signal, use ou and be warm and polite. Spell out numbers, times and amounts the way someone would say them aloud.",
    },
  },
  {
    slug: "mandaglish",
    brand: ["Manda", "glish"],
    name: "Mandarin",
    code: "zh",
    // Scribe tags Mandarin "zho" (checked 2026-12-04 with synthesised speech), not "zh".
    scribeTag: "zho",
    letters: /[㐀-䶿一-鿿]/,
    notesPlaceholder: "e.g. my partner's grandmother, call her Nǎinai; she's older",
    nameExample: "Nǎinai Li",
    prompt: {
      recognition:
        "Speech recognition makes mistakes, especially homophones (Mandarin has very few sounds, so many characters sound alike), tone errors, words split or joined in the wrong place, and English words written as Chinese transliterations. Mandarin has no spaces between words, and speech-to-text may drop punctuation. Speakers often mix in English words mid-sentence; treat the whole utterance as one thought. Infer what was most likely said from the conversation so far and translate that.",
      fromEnglish:
        "English to Mandarin: write casual, everyday spoken Mandarin (Putonghua) in Simplified characters, the way friends and family actually chat: short, relaxed sentences, colloquial particles (吧, 啊, 呀, 嘛, 啦, 哦) and contractions like 咱们 or 这儿, not formal or written Chinese. Use 你 by default, and drop 您 entirely. Keep English words Chinese speakers would use directly (OK, WiFi, Uber...). Use the kin terms and nicknames people use at home (奶奶, 叔叔, 姐, 哥...) that fit the relationship described in the speaker notes and earlier turns, addressing whoever spoke to me last unless I say otherwise; with no other signal, stay friendly and relaxed. Use normal Chinese punctuation (，。？！), no pinyin. Spell out numbers, times and amounts the way someone would say them aloud.",
    },
  },
  {
    slug: "taglish",
    brand: ["Ta", "glish"],
    name: "Filipino",
    code: "fil",
    // Filipino (standard Tagalog) is written in the same letters as English, so hands-free goes by Scribe's tag.
    letters: null,
    notesPlaceholder: "e.g. my partner's grandmother, call her Lola; use po",
    nameExample: "Lola Nena",
    prompt: {
      recognition:
        "Speech recognition makes mistakes, especially homophones, run-on sentences, words split or joined in the wrong place (\"nag aral\" for \"nag-aral\"), and English words in Filipino spelling or Filipino words in English spelling. Filipinos switch freely between Filipino and English mid-sentence (Taglish); treat the whole utterance as one thought. Infer what was most likely said from the conversation so far and translate that.",
      fromEnglish:
        "English to Filipino: write natural spoken Filipino (Tagalog) the way people in Manila actually talk, keeping the English words Filipinos use every day (phone, office, traffic, okay...), not formal or textbook Tagalog. Use po and opo, and kayo or nila for one person, with elders and people I don't know well, and ikaw and no po with friends and family my own age, following the relationship described in the speaker notes and earlier turns. Use kin terms and titles (Lola/Lolo, Tita/Tito, Ate/Kuya...) the way Filipinos do, addressing whoever spoke to me last unless I say otherwise; with no other signal, use po and be warm and polite. Write numbers, times and prices the way someone would say them aloud: Filipinos often say these in English.",
    },
  },
];

export const DEFAULT_LANGUAGE = LANGUAGES[0];

/** The language code ElevenLabs speech-to-text and voices get for this language. */
export function speechCode(lang: Pick<Language, "code" | "speech">): string {
  return lang.speech ?? lang.code;
}

export function languageByCode(code: string | null | undefined): Language | undefined {
  return LANGUAGES.find((l) => l.code === code);
}
