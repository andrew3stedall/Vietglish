"use client";

import { useEffect, useState } from "react";
import { LANGUAGES } from "@/lib/languages";
import { languageByCode, sceneTitle } from "@/lib/history";
import { ScenesHome, type HomeOpen } from "../scenes-home";
import { Translator } from "../translator";
import { fixtures } from "./fixtures";

const settings = {
  voices: [
    { id: "v1", name: "Andrew (cloned)", category: "cloned" },
    { id: "v2", name: "Rachel", category: "premade" },
  ],
  voiceId: "v1",
  readEnglish: false,
  myVoice: { seconds: 9, ready: true, needed: 6 },
  people: [{ id: "p1", name: "Cô Lan", notes: "girlfriend's mum, call her cô", seconds: 14, updatedAt: "2026-11-20T10:00:00Z" }],
};

/**
 * Development only: every screen of the acts-and-scenes design with sample data, so each state
 * can be seen and screenshotted (`/design?screen=home`). Storage isn't wired up yet.
 */
export function DesignGallery({ screen, act: actParam, scene: sceneParam }: { screen: string; act?: string; scene?: string }) {
  // Times are formatted in the browser's time zone, so wait for it.
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => setNow(Date.now()), []);
  if (now === null) return null;

  const { acts, scenes } = fixtures(now);
  const go = (q: string) => (window.location.href = `/design?${q}`);
  const sceneHref = (id: string) => `/design?screen=scene&demo=speaking&scene=${id}`;

  if (screen.startsWith("scene")) {
    // The scene that was tapped, or the newest one in the requested act.
    const picked =
      scenes.find((s) => s.id === sceneParam) ??
      scenes.find((s) => s.actId === (actParam ?? "a1")) ??
      scenes[0];
    const act = acts.find((a) => a.id === (screen === "scene-new" ? (actParam ?? "a1") : picked.actId)) ?? acts[0];
    const slug = (languageByCode(act.language) ?? LANGUAGES[0]).slug;
    const fresh = screen === "scene-new";
    return (
      <Translator
        slug={slug}
        scene={{
          title: fresh ? "New scene" : sceneTitle(picked),
          titleSource: fresh ? "none" : picked.titleSource,
          lineCount: fresh ? 0 : picked.lineCount,
          archived: !fresh && (picked.archivedAt !== null || acts.find((x) => x.id === picked.actId)?.archivedAt != null),
          onDelete: () => go("screen=home"),
          act,
          backHref: "/design?screen=home",
          actHref: `/design?screen=act-edit&filter=${act.id}`,
          moveTargets: acts.filter((a) => a.id !== act.id && a.language === act.language && a.archivedAt === null),
          renaming: screen === "scene-rename",
          settingsOpen: screen === "scene-settings",
        }}
      />
    );
  }

  const variants: Record<string, { acts: typeof acts; scenes: typeof scenes; filter?: string; archivedOpen?: boolean; open?: HomeOpen }> = {
    "first-run": { acts: [], scenes: [] },
    "act-new": { acts: [], scenes: [], open: "act-new" },
    home: { acts, scenes },
    "home-menu": { acts, scenes },
    "home-act": { acts, scenes, filter: "a1", archivedOpen: true },
    "home-archived-acts": { acts, scenes, filter: "archived-acts" },
    "home-empty": {
      acts: acts.map((a) => (a.id === "a3" ? { ...a, archivedAt: null } : a)),
      scenes: scenes.filter((s) => s.archivedAt !== null || s.actId === "a4"),
    },
    "home-all-archived": { acts: acts.map((a) => ({ ...a, archivedAt: a.archivedAt ?? now - 86_400_000 })), scenes },
    "new-scene": { acts, scenes, open: "new-scene" },
    move: { acts, scenes, open: "move" },
    rename: { acts, scenes, open: "rename" },
    delete: { acts, scenes, open: "delete" },
    "act-edit": { acts, scenes, filter: actParam ?? "a1", open: "act-edit" },
    "app-settings": { acts, scenes, open: "settings" },
  };
  const v = variants[screen] ?? variants.home;
  const filterParam = new URLSearchParams(window.location.search).get("filter");

  return (
    <ScenesHome
      key={screen}
      acts={v.acts}
      scenes={v.scenes}
      now={now}
      sceneHref={sceneHref}
      onStartScene={(id) => go(`screen=scene-new&demo=idle&act=${id}`)}
      settings={settings}
      initial={{ filter: filterParam ?? v.filter, archivedOpen: v.archivedOpen, open: v.open }}
    />
  );
}
