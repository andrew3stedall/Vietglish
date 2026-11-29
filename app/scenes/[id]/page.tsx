import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getAct, getScene, getSettings, listActs } from "@/lib/db";
import { sceneTitle } from "@/lib/history";
import { Translator } from "../../translator";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await connection();
  const scene = getScene((await params).id);
  return { title: scene ? `${sceneTitle(scene)} · Vietglish` : "Vietglish" };
}

// A saved scene, reopened: its lines come back, and new ones carry on from them.
export default async function ScenePage({ params }: Props) {
  await connection();
  const scene = getScene((await params).id);
  if (!scene) notFound();
  const act = getAct(scene.actId);
  if (!act) notFound();
  const moveTargets = listActs().filter((a) => a.id !== act.id && a.language === act.language && a.archivedAt === null);
  const { lines, speakers, ...summary } = scene;
  return (
    <Translator
      // Keyed so opening another scene from here starts a fresh screen.
      key={scene.id}
      language={act.language}
      scene={{
        title: sceneTitle(summary),
        titleSource: summary.titleSource,
        act,
        backHref: "/",
        moveTargets,
        archived: summary.archivedAt !== null,
        actArchived: act.archivedAt !== null,
        lineCount: summary.lineCount,
      }}
      data={{ id: scene.id, exists: true, lines, speakers, settings: getSettings() }}
    />
  );
}
