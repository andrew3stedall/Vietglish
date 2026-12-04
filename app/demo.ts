// Development only: `?demo=<state>` fills a screen with canned data, so every state of the
// voice flow can be seen and screenshotted without API keys, a microphone or a live conversation.
// Loaded with a dynamic import behind a NODE_ENV check, so it never ships in a production build.

import type { Mode, SpokenLang } from "@/lib/scribe";
import type { Language } from "@/lib/languages";
import type { MyVoice, Person, Speaker } from "./people";

export type DemoTurn = {
  id: number;
  who: "them" | "me";
  source: string;
  translation: string;
  status: "translating" | "done" | "error";
  error?: string;
  draft?: string;
  speaker?: string;
  /** When it was heard (ms). */
  at?: number;
};

export type DemoState = {
  on: boolean;
  talking: boolean;
  speaking: boolean;
  /** Which of your turns is playing aloud. */
  playingId: number | null;
  micMode: Mode | null;
  handsFree: boolean;
  heard: { text: string; lang: SpokenLang | null } | null;
  /** Live translation of `heard`, whichever way round it goes. */
  draft: string;
  /** The turn being read aloud, and the character in its translation the voice has reached. */
  reading: { id: number; char: number } | null;
  turns: DemoTurn[];
  speakers: Record<string, Speaker>;
  people: Person[];
  myVoice: MyVoice;
  editing: string | null;
  error: string | null;
  voices: { id: string; name: string; category: string }[];
};

export const DEMO_STATES = [
  "idle", // translate mode off, nothing said yet
  "listening", // on, hands-free, them mid-sentence with a live draft
  "recognising", // a saved person recognised by voice, a new voice not yet named
  "translating", // their sentence and your reply both still translating
  "talking", // holding the talk button, your reply translating as you speak
  "speaking", // your reply playing aloud, the word being spoken lit up
  "error", // a failed translation and an error banner
  "people", // the People dialog for a recognised person
  "people-new", // the People dialog for a voice heard too briefly to save
] as const;

const lines = {
  vi: {
    elder: "Cô Lan",
    elderNotes: "girlfriend's aunt, call her cô, I'm cháu",
    t1: [
      ["Con ăn cơm chưa?", "Have you eaten yet?"],
      ["Cô nấu canh chua đó.", "I made sour soup."],
    ],
    m1: [
      ["Not yet, it smells amazing.", "Dạ chưa ạ, thơm quá cô ơi."],
      ["Thank you so much!", "Cháu cảm ơn cô nhiều lắm!"],
    ],
    t2: ["Ngồi xuống đây đi, để chú lấy bia nha.", "Sit down here, I'll grab you a beer."],
    m2: ["Just a small one for me, I'm driving later.", "Dạ cho cháu một ít thôi ạ, lát nữa cháu còn lái xe."],
    live: ["Mai con có rảnh không, đi chợ với cô", "Are you free tomorrow? Come to the market with me"],
  },
  hi: {
    elder: "Dadi ji",
    elderNotes: "partner's grandmother, call her Dadi ji; I'm a man",
    t1: [
      ["बेटा, खाना खाया?", "Have you eaten, dear?"],
      ["मैंने राजमा बनाया है।", "I made rajma."],
    ],
    m1: [
      ["Not yet, it smells amazing.", "अभी नहीं, बहुत अच्छी खुशबू आ रही है।"],
      ["Thank you so much!", "बहुत-बहुत शुक्रिया!"],
    ],
    t2: ["यहाँ बैठो, मैं चाय लेकर आता हूँ।", "Sit here, I'll bring you some tea."],
    m2: ["Just a small cup for me, I'm driving later.", "मेरे लिए बस थोड़ी सी, मुझे बाद में गाड़ी चलानी है।"],
    live: ["कल फ्री हो क्या, मेरे साथ बाज़ार चलो", "Are you free tomorrow? Come to the market with me"],
  },
  th: {
    elder: "Pa Noi",
    elderNotes: "girlfriend's aunt, call her pa; I'm a man",
    t1: [
      ["กินข้าวหรือยังลูก", "Have you eaten yet, dear?"],
      ["ป้าทำต้มยำไว้นะ", "I made tom yum."],
    ],
    m1: [
      ["Not yet, it smells amazing.", "ยังเลยครับ หอมมากเลยครับป้า"],
      ["Thank you so much!", "ขอบคุณมากครับ"],
    ],
    t2: ["นั่งตรงนี้เลย เดี๋ยวลุงไปเอาเบียร์มาให้", "Sit here, I'll grab you a beer."],
    m2: ["Just a small one for me, I'm driving later.", "ขอนิดเดียวพอครับ เดี๋ยวผมต้องขับรถ"],
    live: ["พรุ่งนี้ว่างไหม ไปตลาดกับป้าหน่อย", "Are you free tomorrow? Come to the market with me"],
  },
  mfe: {
    elder: "Tantine Marie",
    elderNotes: "partner's aunt, call her Tantine; use ou",
    t1: [
      ["To finn manze?", "Have you eaten?"],
      ["Mo finn fer enn kari poul.", "I made chicken curry."],
    ],
    m1: [
      ["Not yet, it smells amazing.", "Pa ankor, li sant bon mem Tantine!"],
      ["Thank you so much!", "Mersi boukou!"],
    ],
    t2: ["Asiz la, mo al rod enn labier pou twa.", "Sit here, I'll grab you a beer."],
    m2: ["Just a small one for me, I'm driving later.", "Enn tigit selman pou mwa, apre mo bizin kondir."],
    live: ["Eski to lib demin? Vinn bazar ar mwa", "Are you free tomorrow? Come to the market with me"],
  },
  fil: {
    elder: "Lola Nena",
    elderNotes: "partner's grandmother, call her Lola; use po",
    t1: [
      ["Kumain ka na ba, anak?", "Have you eaten yet, dear?"],
      ["Nagluto ako ng sinigang.", "I made sinigang."],
    ],
    m1: [
      ["Not yet, it smells amazing.", "Hindi pa po, ang bango po, Lola!"],
      ["Thank you so much!", "Maraming salamat po!"],
    ],
    t2: ["Upo ka dito, kukuha ako ng beer para sa 'yo.", "Sit here, I'll grab you a beer."],
    m2: ["Just a small one for me, I'm driving later.", "Konti lang po sa akin, magda-drive pa po ako mamaya."],
    live: ["Libre ka ba bukas? Samahan mo ako sa palengke", "Are you free tomorrow? Come to the market with me"],
  },
  zh: {
    elder: "Nǎinai Li",
    elderNotes: "partner's grandmother, call her Nǎinai; she's older",
    t1: [
      ["你吃饭了吗，宝贝？", "Have you eaten yet, sweetheart?"],
      ["我做了红烧肉哦。", "I made braised pork."],
    ],
    m1: [
      ["Not yet, it smells amazing.", "还没呢，好香啊！"],
      ["Thank you so much!", "谢啦奶奶！"],
    ],
    t2: ["你坐这儿呗，我去给你拿瓶啤酒。", "Sit here, I'll grab you a beer."],
    m2: ["Just a small one for me, I'm driving later.", "给我来小杯就行啦，待会儿还得开车呢。"],
    live: ["明天有空吗？跟我一起去菜市场吧", "Are you free tomorrow? Come to the market with me"],
  },
} as const;

export function demoState(name: string, lang: Language): DemoState | null {
  if (!(DEMO_STATES as readonly string[]).includes(name)) return null;
  const l = lang.code in lines ? lines[lang.code as keyof typeof lines] : lines.vi;
  const elder: Person = {
    id: "p1",
    name: l.elder,
    notes: l.elderNotes,
    seconds: 14,
    updatedAt: "2026-11-20T10:00:00Z",
  };
  const speakers: Record<string, Speaker> = {
    "1:speaker_0": { n: 1, name: elder.name, notes: elder.notes, personId: elder.id, auto: true, score: 0.74, seconds: 9 },
    "1:speaker_1": { n: 2, seconds: name === "people-new" ? 1.2 : 3.4 },
  };
  const done = (id: number, who: "them" | "me", [source, translation]: readonly [string, string], speaker?: string): DemoTurn => ({
    id,
    who,
    source,
    translation,
    status: "done",
    speaker,
  });
  // Theirs and yours are one line per sentence; lines in a row from one person make a speech.
  const convo = [
    done(1, "them", l.t1[0], "1:speaker_0"),
    done(11, "them", l.t1[1], "1:speaker_0"),
    done(2, "me", l.m1[0]),
    done(12, "me", l.m1[1]),
  ];

  const base: DemoState = {
    on: true,
    talking: false,
    speaking: false,
    playingId: null,
    micMode: "auto",
    handsFree: true,
    heard: null,
    draft: "",
    reading: null,
    turns: convo,
    speakers,
    people: [elder],
    myVoice: { seconds: 9, ready: true, needed: 6 },
    editing: null,
    error: null,
    voices: [
      { id: "v1", name: "Andrew (cloned)", category: "cloned" },
      { id: "v2", name: "Rachel", category: "premade" },
    ],
  };

  const state = pick(name, base, l, convo, done);
  if (!state) return null;
  const now = Date.now();
  const yesterday = new Date(now - 86_400_000);
  yesterday.setHours(19, 42, 0, 0);
  const minute = 60_000;
  state.turns = state.turns.map((t, i) => ({
    ...t,
    at: t.id === 1 || t.id === 11 ? yesterday.getTime() + i * 20_000 : t.id === 2 || t.id === 12 ? yesterday.getTime() + minute + i * 20_000 : now - (12 - i) * minute,
  }));
  return state;
}

function pick(
  name: string,
  base: DemoState,
  l: (typeof lines)[keyof typeof lines],
  convo: DemoTurn[],
  done: (id: number, who: "them" | "me", pair: readonly [string, string], speaker?: string) => DemoTurn,
): DemoState | null {
  switch (name) {
    case "idle":
      return { ...base, on: false, micMode: null, turns: [], speakers: {} };
    case "listening":
      return { ...base, heard: { text: l.live[0], lang: "them" }, draft: l.live[1] };
    case "recognising":
      return {
        ...base,
        turns: [...convo, done(3, "them", l.t2, "1:speaker_1")],
        heard: { text: l.live[0], lang: "them" },
        draft: l.live[1],
      };
    case "translating":
      return {
        ...base,
        turns: [
          ...convo,
          { id: 3, who: "them", source: l.t2[0], translation: "", status: "translating", draft: l.t2[1].slice(0, 18), speaker: "1:speaker_1" },
          { id: 4, who: "me", source: l.m2[0], translation: "", status: "translating" },
        ],
      };
    case "talking":
      return { ...base, talking: true, micMode: "en", heard: { text: l.m2[0], lang: "en" }, draft: l.m2[1] };
    case "speaking":
      return {
        ...base,
        speaking: true,
        playingId: 4,
        reading: { id: 4, char: Math.floor(l.m2[1].length * 0.4) },
        turns: [...convo, done(3, "them", l.t2, "1:speaker_1"), done(4, "me", l.m2)],
      };
    case "error":
      return {
        ...base,
        turns: [
          ...convo,
          { id: 3, who: "me", source: l.m2[0], translation: "", status: "error", error: "Anthropic rate limit hit, try again in a moment." },
        ],
        micMode: null,
        error: "Lost the connection to speech-to-text (1006). Reconnecting…",
      };
    case "people":
      return { ...base, editing: "1:speaker_0" };
    case "people-new":
      return { ...base, turns: [...convo, done(3, "them", l.t2, "1:speaker_1")], editing: "1:speaker_1" };
  }
  return null;
}
