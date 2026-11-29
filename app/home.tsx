"use client";

import { useEffect, useState } from "react";
import type { Act, SceneSummary, SearchResult, StoredSettings } from "@/lib/history";
import { languageByCode } from "@/lib/languages";
import { api, exportHref, forgetLegacyNotes, legacyNotes, newId, saveSettings, withLegacySettings } from "@/lib/client-store";
import { ScenesHome, type HomePersist } from "./scenes-home";
import { fetchMyVoice, fetchPeople, type MyVoice, type Person } from "./people";
import type { Voice } from "./app-settings";

const searchScenes = (q: string) =>
  api<{ results: SearchResult[] }>(`/api/search?q=${encodeURIComponent(q)}`).then((r) => r.results);

/** `/` with real data: the scenes list, saving every change through the history routes. */
export function Home({ acts, scenes, settings }: { acts: Act[]; scenes: SceneSummary[]; settings: StoredSettings }) {
  // Times are shown in the phone's time zone, so wait for the browser before drawing the list.
  const [now, setNow] = useState<number | null>(null);
  const [voices, setVoices] = useState<Voice[]>([]);
  const [voiceId, setVoiceId] = useState<string | null>(settings.voiceId);
  const [readEnglish, setReadEnglish] = useState(settings.readEnglish);
  const [people, setPeople] = useState<Person[]>([]);
  const [myVoice, setMyVoice] = useState<MyVoice | null>(null);

  useEffect(() => {
    setNow(Date.now());
    const prefs = withLegacySettings(settings);
    setReadEnglish(prefs.readEnglish);
    fetchPeople().then(setPeople, () => {});
    fetchMyVoice().then(setMyVoice, () => {});
    api<{ voices: Voice[]; defaultVoiceId: string | null }>("/api/voices").then(
      ({ voices, defaultVoiceId }) => {
        setVoices(voices);
        setVoiceId(
          [prefs.voiceId, defaultVoiceId].find((id) => id && voices.some((v) => v.id === id)) ?? voices[0]?.id ?? null,
        );
      },
      () => {
        /* the scene screen reports a missing ElevenLabs key */
      },
    );
    // Coming back with the browser's Back button can show a cached copy of this page: reload the list.
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) window.location.reload();
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [persist] = useState<HomePersist>(() => ({
    newId,
    createAct: (a) =>
      api("/api/acts", "POST", {
        id: a.id,
        name: a.name,
        language: a.language,
        emoji: a.emoji,
        color: a.color,
        notes: a.notes,
        onlyTwo: a.onlyTwo,
      }).then(() => forgetLegacyNotes(languageByCode(a.language))),
    updateAct: (id, patch) => api(`/api/acts/${id}`, "PATCH", patch),
    deleteAct: (id) => api(`/api/acts/${id}`, "DELETE"),
    updateScene: (id, patch) => api(`/api/scenes/${id}`, "PATCH", patch),
    deleteScene: (id) => api(`/api/scenes/${id}`, "DELETE"),
    setVoice: (id) => void saveSettings({ voiceId: id }).catch(() => {}),
    setReadEnglish: (on) => void saveSettings({ readEnglish: on }).catch(() => {}),
    forgetMe: () => void fetchMyVoice({ method: "DELETE" }).then(setMyVoice, () => {}),
    forgetPerson: (p) =>
      void fetch(`/api/voiceprints/${p.id}`, { method: "DELETE" })
        .catch(() => null)
        .then(() => fetchPeople().then(setPeople, () => {})),
    prefillNotes: (code) => legacyNotes(languageByCode(code)),
    exportHref,
  }));

  if (now === null) return null;
  return (
    <ScenesHome
      acts={acts}
      scenes={scenes}
      now={now}
      sceneHref={(id) => `/scenes/${id}`}
      onStartScene={(actId) => window.location.assign(`/scenes/new?act=${encodeURIComponent(actId)}`)}
      settings={{ voices, voiceId, readEnglish, myVoice, people }}
      persist={persist}
      search={searchScenes}
    />
  );
}
