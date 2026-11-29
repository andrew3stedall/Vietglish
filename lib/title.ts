// Server-only: name a scene after what it's about, with the cheapest Claude model.
// Rules (docs/research/workspaces-chat-history-sqlite.md, decision 4 and section C3): the English
// side of the first ~12 lines, prefixed with who said each speech; 2-5 words; "Untitled" when
// there isn't enough to go on; never over a name the user gave; at most two attempts per scene.

import Anthropic from "@anthropic-ai/sdk";
import { claimTitleAttempt, getScene, setAutoTitle, titleLines } from "./db";
import type { SavedLine, SceneSummary } from "./history";

const client = new Anthropic();
const MODEL = process.env.ANTHROPIC_TITLE_MODEL || "claude-haiku-5-5";
const MAX_INPUT_CHARS = 1200;

const SYSTEM =
  "You name saved conversations in a live interpreter app. Reply with only a title of 2 to 5 words " +
  "that says what the conversation is about, in English, in sentence case. No quotes, no emoji, " +
  "no ending punctuation, and don't say it is a conversation or a translation. " +
  "If there isn't enough to go on (only greetings or filler), reply with exactly: Untitled";

/** The English side of the lines, one line of text per speech: "Cô Lan: Have you eaten yet? Today I cooked phở." */
export function titleInput(lines: SavedLine[]): string {
  const speeches: { key: string; who: string; text: string[] }[] = [];
  for (const l of lines) {
    const english = (l.who === "them" ? l.translation : l.sourceText)?.trim();
    if (!english) continue;
    const key = l.who === "me" ? "me" : `them:${l.speakerKey ?? ""}`;
    const last = speeches[speeches.length - 1];
    if (last?.key === key) last.text.push(english);
    else speeches.push({ key, who: l.who === "me" ? "Me" : (l.speakerName ?? "Them"), text: [english] });
  }
  let out = "";
  for (const s of speeches) {
    const line = `${s.who}: ${s.text.join(" ")}\n`;
    if (out && out.length + line.length > MAX_INPUT_CHARS) break;
    out += line.length > MAX_INPUT_CHARS ? `${line.slice(0, MAX_INPUT_CHARS - 1)}…\n` : line;
  }
  return out.trim();
}

/** Tidy what the model wrote; null when it's a miss. */
export function cleanTitle(raw: string): string | null {
  let t = raw
    .replace(/<[^>]*>/g, " ")
    .split("\n")
    .find((l) => l.trim())
    ?.trim();
  if (!t) return null;
  t = t
    .replace(/^title\s*:\s*/i, "")
    .replace(/^[\s#*"'“”‘’`]+|[\s"'“”‘’`*]+$/g, "")
    .replace(/\s+/g, " ")
    .replace(/[.!?,;:…]+$/u, "")
    .trim();
  if (!t || /^untitled$/i.test(t)) return null;
  const chars = [...t];
  return chars.length > 60 ? `${chars.slice(0, 59).join("").trimEnd()}…` : t;
}

export type TitleResult = { scene: SceneSummary | null; titled: boolean; reason?: string };

/** Title a scene if it still needs one. Errors and refusals leave the placeholder (and use the attempt). */
export async function titleScene(id: string): Promise<TitleResult> {
  const scene = getScene(id);
  if (!scene) return { scene: null, titled: false, reason: "not found" };
  const { lines: _lines, ...summary } = scene;
  if (!claimTitleAttempt(id)) return { scene: summary, titled: false, reason: "not needed" };
  const input = titleInput(titleLines(id));
  if (!input) return { scene: summary, titled: false, reason: "nothing in English yet" };

  const res = await client.messages.create({
    model: MODEL,
    max_tokens: 24,
    // Thinking off so the small token limit is all title; Haiku accepts that at effort "low".
    thinking: { type: "disabled" },
    output_config: { effort: "low" },
    system: SYSTEM,
    messages: [{ role: "user", content: `<conversation>\n${input}\n</conversation>` }],
  });
  if (res.stop_reason === "refusal") {
    console.warn("scene title refused", res.stop_details);
    return { scene: summary, titled: false, reason: "refused" };
  }
  const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  const title = cleanTitle(text);
  if (!title) return { scene: summary, titled: false, reason: "untitled" };
  const saved = setAutoTitle(id, title);
  return { scene: saved, titled: saved?.titleSource === "auto" };
}
