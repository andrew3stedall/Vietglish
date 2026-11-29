import type { Metadata } from "next";
import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getAct, getSettings, listActs } from "@/lib/db";
import { Translator } from "../../translator";

export const metadata: Metadata = { title: "New scene · Vietglish" };

// A new scene in an act. Nothing is saved until its first line, which creates the scene; the
// address then changes to /scenes/<id>.
export default async function NewScenePage({ searchParams }: { searchParams: Promise<{ act?: string | string[] }> }) {
  await connection();
  const { act: actId } = await searchParams;
  const act = typeof actId === "string" ? getAct(actId) : null;
  if (!act || act.archivedAt !== null) redirect("/");
  const moveTargets = listActs().filter((a) => a.id !== act.id && a.language === act.language && a.archivedAt === null);
  return (
    <Translator
      language={act.language}
      scene={{ title: "New scene", titleSource: "none", act, backHref: "/", moveTargets, lineCount: 0 }}
      data={{ id: randomUUID(), exists: false, lines: [], settings: getSettings() }}
    />
  );
}
