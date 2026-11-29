// Server-only: one scene as a Markdown file you can keep, read or share. Every line with its
// time, who said it, the English and the other language. Times are written in the time zone the
// browser asked for (the phone's), not the server's.

import { getAct, getScene } from "./db";
import { languageByCode } from "./languages";
import { SPEECH_GAP_MS, sceneTitle, type SavedLine } from "./history";

/** A time zone name the runtime knows, else UTC. */
export function safeTimeZone(tz: string | null): string {
  if (!tz) return "UTC";
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return tz;
  } catch {
    return "UTC";
  }
}

/** Escape what Markdown would read as formatting, so what was said comes out as said. */
function md(text: string): string {
  return text
    .replace(/([\\`*_[\]<>|])/g, "\\$1")
    .replace(/^(\s*)([#>+-]|\d+\.)(\s)/, "$1\\$2$3")
    .replace(/\s*\n\s*/g, " ");
}

/** A file name from the title: plain letters and digits, accents dropped. */
export function fileName(title: string, at: number, tz: string): string {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
  const slug = title
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50)
    .replace(/-+$/, "");
  return `${slug || "scene"}-${day}.md`;
}

export function sceneMarkdown(id: string, tz: string): { name: string; text: string } | null {
  const scene = getScene(id);
  if (!scene) return null;
  const act = getAct(scene.actId);
  const lang = languageByCode(act?.language ?? null);
  const title = sceneTitle(scene);
  const day = new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const clock = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit" });
  const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" });

  const who = (l: SavedLine) => {
    if (l.who === "me") return "You";
    const sp = l.speakerKey ? scene.speakers[l.speakerKey] : undefined;
    return sp?.name || l.speakerName || (sp ? `Speaker ${sp.n}` : "Them");
  };
  const key = (l: SavedLine) => (l.who === "me" ? "me" : `them:${l.speakerKey ?? ""}`);

  const first = scene.lines[0]?.heardAt ?? scene.createdAt;
  const out: string[] = [`# ${md(title)}`, ""];
  out.push(
    [act ? md(act.name) : null, lang ? `${lang.name} ⇄ English` : null, day.format(first)].filter(Boolean).join(" · "),
    "",
  );
  if (!scene.lines.length) out.push("_No lines yet._", "");

  let prev: SavedLine | undefined;
  for (const l of scene.lines) {
    if (!prev || dayKey.format(prev.heardAt) !== dayKey.format(l.heardAt)) {
      if (prev) out.push(`## ${day.format(l.heardAt)}`, "");
    }
    const newSpeech =
      !prev || key(prev) !== key(l) || l.heardAt - prev.heardAt >= SPEECH_GAP_MS || dayKey.format(prev.heardAt) !== dayKey.format(l.heardAt);
    if (newSpeech) out.push(`### ${md(who(l))} · ${clock.format(l.heardAt)}`, "");
    // English first, the other language in italics underneath.
    const english = l.who === "them" ? l.translation : l.sourceText;
    const other = l.who === "them" ? l.sourceText : l.translation;
    out.push(english ? md(english) : "_(not translated)_");
    if (other) out.push(`*${md(other)}*`);
    out.push("");
    prev = l;
  }
  out.push("---", "", `Exported from Vietglish. ${scene.lines.length === 1 ? "1 line" : `${scene.lines.length} lines`}, times in ${tz}.`, "");
  return { name: fileName(title, first, tz), text: out.join("\n") };
}
