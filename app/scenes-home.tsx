"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Archive,
  ArchiveRestore,
  ChevronDown,
  Download,
  Drama,
  FolderInput,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Settings,
  Trash2,
} from "lucide-react";
import { Toggle, ToggleGroup } from "@ui-sdk/react/toggle";
import { Menu, MenuContent, MenuItem, MenuItemIcon, MenuSeparator, MenuTrigger } from "@ui-sdk/react/menu";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@ui-sdk/react/collapsible";
import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from "@ui-sdk/react/alert-dialog";
import { Toast, ToastAction, ToastDescription, ToastRegion, ToastTitle, createToaster } from "@ui-sdk/react/toast";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  AUTO_ARCHIVE_DAYS,
  clockTime,
  dateGroup,
  fullTime,
  isArchived,
  languageByCode,
  listTime,
  sceneActivity,
  sceneTitle,
  type Act,
  type SceneSummary,
  type SearchResult,
} from "@/lib/history";
import { ActBadge, LangCode } from "./act-badge";
import { ActSheet, type ActDraft } from "./act-sheet";
import { AppSettingsSheet, type Voice } from "./app-settings";
import { useInstall } from "./install";
import { DeleteSceneDialog, MoveDialog, NewSceneDialog, RenameDialog } from "./scene-dialogs";
import { SceneSearch } from "./scene-search";
import type { MyVoice, Person } from "./people";

type Filter = "all" | "archived-acts" | string;
type Dialogs =
  | { kind: "act-new" }
  | { kind: "act-edit"; actId: string }
  | { kind: "rename"; sceneId: string }
  | { kind: "move"; sceneId: string }
  | { kind: "delete"; sceneId: string }
  | { kind: "act-delete"; actId: string }
  | { kind: "new-scene" }
  | { kind: "settings" }
  | null;

export type HomeOpen = "act-new" | "act-edit" | "new-scene" | "settings" | "move" | "rename" | "delete";

export type SettingsData = {
  voices: Voice[];
  voiceId: string | null;
  readEnglish: boolean;
  myVoice: MyVoice | null;
  people: Person[];
};

/**
 * Where the home screen's changes go. Left out (the /design previews), changes stay on screen only.
 * Each change shows straight away; the promise only reports a failure.
 */
export type HomePersist = {
  newId: () => string;
  createAct: (act: Act) => Promise<unknown>;
  updateAct: (id: string, patch: Partial<ActDraft> & { archived?: boolean }) => Promise<unknown>;
  deleteAct: (id: string) => Promise<unknown>;
  updateScene: (id: string, patch: { title?: string | null; archived?: boolean; actId?: string }) => Promise<unknown>;
  deleteScene: (id: string) => Promise<unknown>;
  setVoice: (id: string) => void;
  setReadEnglish: (on: boolean) => void;
  forgetMe: () => void;
  forgetPerson: (p: Person) => void;
  /** Notes to start a new act with, for its language (what the old screens had in this browser). */
  prefillNotes?: (language: string) => string;
  /** Download link for a scene as Markdown; without it there's no Export item. */
  exportHref?: (sceneId: string) => string;
};

const ARCHIVED_OPEN_KEY = "vietglish.archivedOpen";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The first screen: every scene, newest first, grouped by date and filtered by act. */
export function ScenesHome({
  acts: initialActs,
  scenes: initialScenes,
  now,
  sceneHref,
  onStartScene,
  settings,
  initial,
  persist,
  search,
}: {
  acts: Act[];
  scenes: SceneSummary[];
  now: number;
  sceneHref: (id: string) => string;
  onStartScene: (actId: string) => void;
  settings: SettingsData;
  /** `search`: open the search screen with this query (design previews). */
  initial?: { filter?: Filter; archivedOpen?: boolean; open?: HomeOpen; search?: string };
  persist?: HomePersist;
  /** Searches every scene; without it there's no search button. */
  search?: (q: string) => Promise<SearchResult[]>;
}) {
  const [searching, setSearching] = useState(initial?.search !== undefined);
  const [actRows, setActs] = useState(initialActs);
  const [scenes, setScenes] = useState(initialScenes);
  // With real data every scene is here, so each act's count and last activity follow moves and
  // deletes straight away. (The design previews keep their fixture numbers.)
  const acts = useMemo(
    () =>
      !persist
        ? actRows
        : actRows.map((a) => {
            const its = scenes.filter((s) => s.actId === a.id);
            const last = Math.max(0, ...its.map((s) => s.lastLineAt ?? 0));
            return { ...a, sceneCount: its.length, lastActivityAt: last || null };
          }),
    [actRows, scenes, persist],
  );
  const [filter, setFilter] = useState<Filter>(initial?.filter ?? "all");
  const [archivedOpen, setArchivedOpen] = useState(initial?.archivedOpen ?? false);
  // Whether Archived scenes is open is remembered in this browser (not in the design previews).
  useEffect(() => {
    if (!persist) return;
    try {
      setArchivedOpen(localStorage.getItem(ARCHIVED_OPEN_KEY) === "1");
    } catch {
      /* private mode etc. */
    }
  }, [persist]);
  const toggleArchived = (open: boolean) => {
    setArchivedOpen(open);
    if (!persist) return;
    try {
      localStorage.setItem(ARCHIVED_OPEN_KEY, open ? "1" : "0");
    } catch {
      /* private mode etc. */
    }
  };
  const [voiceId, setVoiceId] = useState(settings.voiceId);
  const [readEnglish, setReadEnglish] = useState(settings.readEnglish);
  // The voice is settled once the voice list arrives.
  useEffect(() => setVoiceId(settings.voiceId), [settings.voiceId]);
  const [toast] = useState(() => createToaster());
  useEffect(() => () => toast.dismiss(), [toast]);
  const install = useInstall();
  /** Report a change that didn't save; reloading shows what is actually stored. */
  const saved = (p: Promise<unknown> | undefined) =>
    void p?.catch((err: Error) => toast("Couldn't save that", { description: `${err.message} Reload to see what's saved.` }));
  const chipsRef = useRef<HTMLDivElement>(null);

  const actById = useMemo(() => new Map(acts.map((a) => [a.id, a])), [acts]);
  const activeActs = acts.filter((a) => a.archivedAt === null);
  const archivedActs = acts.filter((a) => a.archivedAt !== null);
  const lastUsed = [...activeActs].sort((a, b) => (b.lastActivityAt ?? 0) - (a.lastActivityAt ?? 0))[0];
  const filterAct = filter !== "all" && filter !== "archived-acts" ? actById.get(filter) : undefined;

  // The chip row fades only at an edge with more chips beyond it.
  const [fade, setFade] = useState({ start: false, end: false });
  const measureFade = () => {
    const el = chipsRef.current;
    if (!el) return;
    setFade({ start: el.scrollLeft > 2, end: el.scrollLeft + el.clientWidth < el.scrollWidth - 2 });
  };
  // The chosen chip is always in view, even when the row scrolls on a phone.
  useEffect(() => {
    chipsRef.current?.querySelector("[data-pressed]")?.scrollIntoView({ inline: "nearest", block: "nearest" });
    measureFade();
  }, [filter, acts.length]);
  useEffect(() => {
    window.addEventListener("resize", measureFade);
    return () => window.removeEventListener("resize", measureFade);
  }, []);
  // A filter whose chip has gone (the last archived act restored, an act deleted) falls back to All.
  useEffect(() => {
    if (filter === "archived-acts" && archivedActs.length === 0) setFilter("all");
    else if (filter !== "all" && filter !== "archived-acts" && !actById.has(filter)) setFilter("all");
  }, [filter, archivedActs.length, actById]);

  const [dialog, setDialog] = useState<Dialogs>(() => {
    switch (initial?.open) {
      case "act-new":
      case "new-scene":
      case "settings":
        return { kind: initial.open };
      case "act-edit":
        return { kind: "act-edit", actId: initial.filter ?? acts[0]?.id };
      case "move":
      case "rename":
      case "delete": {
        const s = initialScenes.find((s) => !isArchived(s, initialActs.find((a) => a.id === s.actId)));
        return s ? { kind: initial.open, sceneId: s.id } : null;
      }
    }
    return null;
  });
  const close = () => setDialog(null);

  const byActivity = (a: SceneSummary, b: SceneSummary) => sceneActivity(b) - sceneActivity(a);
  const inFilter = (s: SceneSummary) => (filter === "all" ? true : s.actId === filter);
  const active = scenes.filter((s) => inFilter(s) && !isArchived(s, actById.get(s.actId))).sort(byActivity);
  // Scenes archived on their own. Scenes of archived acts stay behind the Archived acts chip.
  const archived = scenes
    .filter((s) => inFilter(s) && s.archivedAt !== null && actById.get(s.actId)?.archivedAt === null)
    .sort(byActivity);

  const groups: { label: string; scenes: SceneSummary[] }[] = [];
  for (const s of active) {
    const label = dateGroup(sceneActivity(s), now);
    const g = groups[groups.length - 1];
    if (g?.label === label) g.scenes.push(s);
    else groups.push({ label, scenes: [s] });
  }

  // ---- actions: shown at once, then saved through `persist` (if there is one) ----
  const showScene = (id: string, p: Partial<SceneSummary>) => setScenes((all) => all.map((s) => (s.id === id ? { ...s, ...p } : s)));
  const showAct = (id: string, p: Partial<Act>) => setActs((all) => all.map((a) => (a.id === id ? { ...a, ...p } : a)));
  const patchScene = (id: string, p: Partial<SceneSummary>) => {
    showScene(id, p);
    saved(
      persist?.updateScene(id, {
        ...(p.titleSource !== undefined ? { title: p.title ?? null } : {}),
        ...(p.archivedAt !== undefined ? { archived: p.archivedAt !== null } : {}),
        ...(p.actId !== undefined ? { actId: p.actId } : {}),
      }),
    );
  };
  const patchAct = (id: string, p: Partial<ActDraft> & { archivedAt?: number | null }) => {
    showAct(id, p);
    const { archivedAt, ...rest } = p;
    saved(persist?.updateAct(id, { ...rest, ...(archivedAt !== undefined ? { archived: archivedAt !== null } : {}) }));
  };
  const moveTargets = (s: SceneSummary) => {
    const from = actById.get(s.actId);
    return activeActs.filter((a) => a.id !== s.actId && a.language === from?.language);
  };
  const saveAct = (d: ActDraft, id?: string) => {
    if (id) return patchAct(id, d);
    const act: Act = {
      ...d,
      id: persist?.newId() ?? `a${Date.now()}`,
      createdAt: Date.now(),
      lastActivityAt: null,
      archivedAt: null,
      sceneCount: 0,
    };
    setActs((all) => [...all, act]);
    setFilter(act.id);
    saved(persist?.createAct(act));
  };
  const archiveScene = (s: SceneSummary) => {
    patchScene(s.id, { archivedAt: now });
    toast(`Archived “${sceneTitle(s)}”`, {
      description: "It's in Archived scenes at the bottom of the list.",
      action: { label: "Undo", onAction: () => patchScene(s.id, { archivedAt: null }) },
    });
  };
  const restoreScene = (s: SceneSummary) => {
    patchScene(s.id, { archivedAt: null });
    toast(`Restored “${sceneTitle(s)}”`);
  };
  const archiveAct = (a: Act) => {
    patchAct(a.id, { archivedAt: now });
    setFilter("all");
    toast(`Archived ${a.name}`, {
      description: "Find it under Archived acts.",
      action: { label: "Undo", onAction: () => patchAct(a.id, { archivedAt: null }) },
    });
  };
  const restoreAct = (a: Act) => {
    patchAct(a.id, { archivedAt: null });
    toast(`Restored ${a.name}`, { description: "Its scenes are back in the list." });
  };

  const dialogScene = dialog && "sceneId" in dialog ? scenes.find((s) => s.id === dialog.sceneId) : undefined;
  const editAct = dialog?.kind === "act-edit" ? actById.get(dialog.actId) : undefined;

  const newScene = () => {
    if (filterAct && filterAct.archivedAt === null) return onStartScene(filterAct.id);
    if (activeActs.length === 1) return onStartScene(activeActs[0].id);
    setDialog({ kind: "new-scene" });
  };

  const searchButton = search && (
    <Button variant="outline" size="icon" aria-label="Search scenes" onClick={() => setSearching(true)}>
      <Search aria-hidden />
    </Button>
  );
  const settingsButton = (
    <Button variant="outline" size="icon" aria-label="App settings" onClick={() => setDialog({ kind: "settings" })}>
      <Settings aria-hidden />
    </Button>
  );

  const overlays = (
    <>
      <ActSheet
        open={dialog?.kind === "act-new" || dialog?.kind === "act-edit"}
        onOpenChange={(o) => !o && close()}
        act={editAct}
        onSave={(d) => saveAct(d, editAct?.id)}
        prefillNotes={persist?.prefillNotes}
      />
      <AppSettingsSheet
        open={dialog?.kind === "settings"}
        onOpenChange={(o) => !o && close()}
        voices={settings.voices}
        voiceId={voiceId}
        onVoice={(id) => {
          setVoiceId(id);
          persist?.setVoice(id);
        }}
        readEnglish={readEnglish}
        onReadEnglish={(on) => {
          setReadEnglish(on);
          persist?.setReadEnglish(on);
        }}
        myVoice={settings.myVoice}
        people={settings.people}
        onForgetMe={() => persist?.forgetMe()}
        onForgetPerson={(p) => persist?.forgetPerson(p)}
        backupHref="/api/backup"
        install={install}
      />
      <NewSceneDialog
        open={dialog?.kind === "new-scene"}
        onOpenChange={(o) => !o && close()}
        acts={[...activeActs].sort((a, b) => (b.lastActivityAt ?? 0) - (a.lastActivityAt ?? 0))}
        defaultActId={lastUsed?.id ?? ""}
        now={now}
        onStart={(id) => {
          close();
          onStartScene(id);
        }}
      />
      {dialogScene && (
        <>
          <RenameDialog
            open={dialog?.kind === "rename"}
            onOpenChange={(o) => !o && close()}
            title={sceneTitle(dialogScene)}
            source={dialogScene.titleSource}
            onSave={(t) => patchScene(dialogScene.id, t ? { title: t, titleSource: "user" } : { title: null, titleSource: "none" })}
          />
          <MoveDialog
            open={dialog?.kind === "move"}
            onOpenChange={(o) => !o && close()}
            sceneTitle={sceneTitle(dialogScene)}
            from={actById.get(dialogScene.actId)}
            targets={moveTargets(dialogScene)}
            now={now}
            onMove={(actId) => {
              const from = dialogScene.actId;
              patchScene(dialogScene.id, { actId });
              toast(`Moved to ${actById.get(actId)?.name}`, {
                description: `“${sceneTitle(dialogScene)}” now uses that act's notes.`,
                action: { label: "Undo", onAction: () => patchScene(dialogScene.id, { actId: from }) },
              });
            }}
          />
          <DeleteSceneDialog
            open={dialog?.kind === "delete"}
            onOpenChange={(o) => !o && close()}
            title={sceneTitle(dialogScene)}
            lineCount={dialogScene.lineCount}
            canArchive={!isArchived(dialogScene, actById.get(dialogScene.actId))}
            onDelete={() => {
              setScenes((all) => all.filter((s) => s.id !== dialogScene.id));
              saved(persist?.deleteScene(dialogScene.id));
            }}
            onArchive={() => archiveScene(dialogScene)}
          />
        </>
      )}
      {dialog?.kind === "act-delete" && (
        <AlertDialog
          open
          onOpenChange={(o, details) => {
            if (!o) {
              const a = actById.get(dialog.actId);
              if (a && details.returnValue === "confirm") {
                setActs((all) => all.filter((x) => x.id !== a.id));
                setScenes((all) => all.filter((x) => x.actId !== a.id));
                saved(persist?.deleteAct(a.id));
              }
              if (a && details.returnValue === "archive") archiveAct(a);
              close();
            }
          }}
        >
          <AlertDialogBackdrop className="dialog-backdrop" />
          <AlertDialogContent className="dialog confirm-dialog">
            <div className="flex flex-col gap-1.5">
              <AlertDialogTitle className="dialog-title">Delete {actById.get(dialog.actId)?.name}?</AlertDialogTitle>
              <AlertDialogDescription className="dialog-desc">
                {(() => {
                  const n = actById.get(dialog.actId)?.sceneCount ?? 0;
                  return n === 0
                    ? "This can't be undone."
                    : `${n === 1 ? "Its scene is" : `All ${n} of its scenes are`} deleted too, and this can't be undone.`;
                })()}
                {actById.get(dialog.actId)?.archivedAt === null ? " Archiving keeps it, out of the way." : ""}
              </AlertDialogDescription>
            </div>
            <div className="dialog-actions confirm-actions">
              <AlertDialogClose className={buttonVariants({ variant: "outline" })}>Cancel</AlertDialogClose>
              {actById.get(dialog.actId)?.archivedAt === null && (
                <AlertDialogClose value="archive" className={buttonVariants({ variant: "outline" })}>
                  <Archive aria-hidden />
                  Archive instead
                </AlertDialogClose>
              )}
              <AlertDialogClose value="confirm" className={buttonVariants({ variant: "danger" })}>
                Delete act
              </AlertDialogClose>
            </div>
          </AlertDialogContent>
        </AlertDialog>
      )}
      <ToastRegion toaster={toast} className="toasts">
        {() => (
          <Toast className="toast">
            <div className="toast-text">
              <ToastTitle className="toast-title" />
              <ToastDescription className="toast-desc" />
            </div>
            <ToastAction className={cn(buttonVariants({ variant: "outline", size: "sm" }), "h-11")} />
          </Toast>
        )}
      </ToastRegion>
    </>
  );

  // ---- first run: no acts at all ----
  if (acts.length === 0) {
    return (
      <main className="app home">
        <header className="top home-top">
          <h1 className="lang-brand m-0">
            Viet<span>glish</span>
          </h1>
          {settingsButton}
        </header>
        <div className="first-run">
          <span className="empty-icon" aria-hidden>
            <Drama />
          </span>
          <h2>Set the stage</h2>
          <p>
            Make an <strong>act</strong> for each person or place you talk to, like “Lan&apos;s family” in Vietnamese.
            Every conversation you translate is saved in it as a <strong>scene</strong>.
          </p>
          <ol className="first-run-steps">
            <li>
              <span aria-hidden>1</span>Name the act and pick its language
            </li>
            <li>
              <span aria-hidden>2</span>Start a scene and talk
            </li>
          </ol>
        </div>
        <footer className="dock">
          <div className="actions">
            <Button size="lg" className="start flex-1" onClick={() => setDialog({ kind: "act-new" })}>
              <Plus aria-hidden />
              Create your first act
            </Button>
          </div>
        </footer>
        {overlays}
      </main>
    );
  }

  const noActive = activeActs.length === 0;
  const archivedView = filter === "archived-acts";

  const row = (s: SceneSummary, groupLabel?: string) => {
    const act = actById.get(s.actId);
    if (!act) return null;
    const title = sceneTitle(s);
    const t = sceneActivity(s);
    const actArchived = act.archivedAt !== null;
    const archivedRow = isArchived(s, act);
    const canMove = !archivedRow && moveTargets(s).length > 0;
    // Under Today or Yesterday the heading already says the day: show the time instead.
    const time = groupLabel === "Today" || groupLabel === "Yesterday" ? clockTime(t) : listTime(t, now);
    // An untitled scene is called after its first line; don't repeat it underneath.
    const timeEl = (
      <time className="scene-time" dateTime={new Date(t).toISOString()} title={fullTime(t)}>
        {time}
      </time>
    );
    const preview = !s.title && s.lastLine === s.firstLine ? plural(s.lineCount, "line") : (s.lastLine ?? "No lines yet");
    return (
      <li key={s.id} className={cn("scene-row", archivedRow && "dim")}>
        <a href={sceneHref(s.id)} className="scene-link">
          <ActBadge act={act} />
          {/* Like a mail list: who and when on top, then the title and the last line, each with the full width. */}
          <span className="scene-text">
            {!filterAct && !archivedView ? (
              <>
                <span className="scene-meta-row">
                  <span className="scene-act">
                    {act.name}
                    <LangCode code={act.language} className="ml-1.5" />
                    <span className="sr-only">, {languageByCode(act.language)?.name}</span>
                  </span>
                  {timeEl}
                </span>
                <span className={cn("scene-title", !s.title && "untitled")}>{title}</span>
              </>
            ) : (
              // One act already: no act line, so the time sits beside the title.
              <span className="scene-title-row">
                <span className={cn("scene-title", !s.title && "untitled")}>{title}</span>
                {timeEl}
              </span>
            )}
            <span className="scene-sub">{preview}</span>
          </span>
        </a>
        <Menu
          onAction={(v) => {
            if (v === "archive") archiveScene(s);
            else if (v === "unarchive") restoreScene(s);
            else if (v === "unarchive-act") restoreAct(act);
            else if (v === "export" && persist?.exportHref) window.location.assign(persist.exportHref(s.id));
            else setDialog({ kind: v as "rename" | "move" | "delete", sceneId: s.id });
          }}
        >
          <MenuTrigger className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "row-more")} aria-label={`More for ${title}`}>
            <MoreHorizontal aria-hidden />
          </MenuTrigger>
          <MenuContent align="end" className="row-menu">
            <MenuItem value="rename">
              <MenuItemIcon>
                <Pencil />
              </MenuItemIcon>
              Rename
            </MenuItem>
            {canMove && (
              <MenuItem value="move">
                <MenuItemIcon>
                  <FolderInput />
                </MenuItemIcon>
                Move to another act…
              </MenuItem>
            )}
            {actArchived ? (
              <MenuItem value="unarchive-act">
                <MenuItemIcon>
                  <ArchiveRestore />
                </MenuItemIcon>
                Unarchive {act.name}
              </MenuItem>
            ) : s.archivedAt ? (
              <MenuItem value="unarchive">
                <MenuItemIcon>
                  <ArchiveRestore />
                </MenuItemIcon>
                Unarchive
              </MenuItem>
            ) : (
              <MenuItem value="archive">
                <MenuItemIcon>
                  <Archive />
                </MenuItemIcon>
                Archive
              </MenuItem>
            )}
            {persist?.exportHref && (
              <MenuItem value="export">
                <MenuItemIcon>
                  <Download />
                </MenuItemIcon>
                Export as text
              </MenuItem>
            )}
            <MenuSeparator />
            <MenuItem value="delete" className="danger-item">
              <MenuItemIcon>
                <Trash2 />
              </MenuItemIcon>
              Delete…
            </MenuItem>
          </MenuContent>
        </Menu>
      </li>
    );
  };

  if (searching && search) {
    return (
      <SceneSearch
        acts={acts}
        now={now}
        sceneHref={sceneHref}
        search={search}
        onClose={() => setSearching(false)}
        initialQuery={initial?.search}
      />
    );
  }

  const slug = (label: string) => `g-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;

  return (
    <main className="app home">
      <header className="top home-top">
        <h1 className="home-title">Scenes</h1>
        <div className="flex items-center gap-2">
          {!noActive && (
            <Button variant="outline" className="h-11" onClick={() => setDialog({ kind: "act-new" })}>
              <Plus aria-hidden />
              New act
            </Button>
          )}
          {searchButton}
          {settingsButton}
        </div>
      </header>

      <nav className="act-filter" aria-label="Filter scenes by act">
        <div
          ref={chipsRef}
          className="act-filter-scroll"
          data-fade-start={fade.start ? "" : undefined}
          data-fade-end={fade.end ? "" : undefined}
          onScroll={measureFade}
        >
          <ToggleGroup
            value={[filter]}
            onValueChange={(v) => v[0] && setFilter(v[0] as Filter)}
            deselectable={false}
            aria-label="Show scenes from"
            className="chips"
          >
            <Toggle value="all" className="chip">
              All acts
            </Toggle>
            {activeActs.map((a) => (
              <Toggle key={a.id} value={a.id} className="chip">
                <ActBadge act={a} size="sm" />
                {a.name}
              </Toggle>
            ))}
            {archivedActs.length > 0 && (
              <Toggle value="archived-acts" className="chip chip-archived">
                <Archive aria-hidden />
                Archived acts <span className="count">{archivedActs.length}</span>
              </Toggle>
            )}
          </ToggleGroup>
        </div>
      </nav>

      <div className="scene-scroll">
        {filterAct && (
          <section className="act-card" aria-label={`${filterAct.name} act`}>
            <div className="act-card-top">
              <ActBadge act={filterAct} size="lg" />
              <div className="act-card-text">
                <h2>{filterAct.name}</h2>
                <p className="act-card-meta">
                  <span>
                    {languageByCode(filterAct.language)?.name} · {plural(filterAct.sceneCount, "scene")}
                  </span>
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="h-11 act-edit"
                aria-label={`Edit ${filterAct.name}`}
                onClick={() => setDialog({ kind: "act-edit", actId: filterAct.id })}
              >
                <Pencil aria-hidden />
                <span className="btn-label">Edit</span>
              </Button>
              <Menu
                onAction={(v) => {
                  if (v === "edit") setDialog({ kind: "act-edit", actId: filterAct.id });
                  else if (v === "archive") archiveAct(filterAct);
                  else setDialog({ kind: "act-delete", actId: filterAct.id });
                }}
              >
                <MenuTrigger
                  className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "-mr-2")}
                  aria-label={`More for ${filterAct.name}`}
                >
                  <MoreHorizontal aria-hidden />
                </MenuTrigger>
                <MenuContent align="end" className="row-menu">
                  <MenuItem value="archive">
                    <MenuItemIcon>
                      <Archive />
                    </MenuItemIcon>
                    Archive act
                  </MenuItem>
                  <MenuSeparator />
                  <MenuItem value="delete" className="danger-item">
                    <MenuItemIcon>
                      <Trash2 />
                    </MenuItemIcon>
                    Delete act…
                  </MenuItem>
                </MenuContent>
              </Menu>
            </div>
            {filterAct.notes && <p className="act-card-notes">{filterAct.notes}</p>}
          </section>
        )}

        {archivedView && (
          <div className="archived-head">
            <h2 className="group-label">Archived acts</h2>
            <p>Unarchive an act to add new scenes to it. Nothing here is deleted.</p>
          </div>
        )}
        {archivedView &&
          archivedActs.map((a) => {
            const its = scenes.filter((s) => s.actId === a.id).sort(byActivity);
            return (
              <section key={a.id} className="archived-act" aria-label={`${a.name}, archived act`}>
                <div className="act-card">
                  <div className="act-card-top">
                    <ActBadge act={a} size="lg" />
                    <div className="act-card-text">
                      <h2>{a.name}</h2>
                      <p className="act-card-meta">
                        <span>
                          {languageByCode(a.language)?.name} · {plural(its.length, "scene")}
                        </span>
                      </p>
                    </div>
                    <Menu
                      onAction={(v) =>
                        setDialog(v === "edit" ? { kind: "act-edit", actId: a.id } : { kind: "act-delete", actId: a.id })
                      }
                    >
                      <MenuTrigger
                        className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "-mr-2")}
                        aria-label={`More for ${a.name}`}
                      >
                        <MoreHorizontal aria-hidden />
                      </MenuTrigger>
                      <MenuContent align="end" className="row-menu">
                        <MenuItem value="edit">
                          <MenuItemIcon>
                            <Pencil />
                          </MenuItemIcon>
                          Edit act
                        </MenuItem>
                        <MenuSeparator />
                        <MenuItem value="delete" className="danger-item">
                          <MenuItemIcon>
                            <Trash2 />
                          </MenuItemIcon>
                          Delete act…
                        </MenuItem>
                      </MenuContent>
                    </Menu>
                  </div>
                  <div className="act-card-actions">
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-11"
                      aria-label={`Unarchive ${a.name}`}
                      onClick={() => restoreAct(a)}
                    >
                      <ArchiveRestore aria-hidden />
                      Unarchive
                    </Button>
                  </div>
                </div>
                {its.length > 0 && <ul className="scene-list">{its.map((s) => row(s))}</ul>}
              </section>
            );
          })}

        {!archivedView && active.length === 0 && (
          <div className="empty list-empty">
            <span className="empty-icon" aria-hidden>
              <Drama />
            </span>
            {noActive ? (
              <>
                <strong>Every act is archived</strong>
                <p className="m-0">Make a new act, or bring one back to carry on its scenes.</p>
                <Button variant="outline" className="h-11" onClick={() => setFilter("archived-acts")}>
                  <ArchiveRestore aria-hidden />
                  Show archived acts
                </Button>
              </>
            ) : archived.length ? (
              <>
                <strong>No recent scenes</strong>
                <p className="m-0">
                  {plural(archived.length, "older scene")} {archived.length === 1 ? "is" : "are"} in Archived scenes below. Start a
                  new scene when you&apos;re ready to talk.
                </p>
              </>
            ) : (
              <>
                <strong>No scenes yet</strong>
                <p className="m-0">Start a scene and every line is saved here, with the time it was said.</p>
              </>
            )}
          </div>
        )}

        {!archivedView &&
          groups.map((g) => (
            <section key={g.label} className="scene-group" aria-labelledby={slug(g.label)}>
              <h2 id={slug(g.label)} className="group-label">
                {g.label}
              </h2>
              <ul className="scene-list">{g.scenes.map((s) => row(s, g.label))}</ul>
            </section>
          ))}

        {!archivedView && !noActive && archived.length > 0 && (
          <Collapsible open={archivedOpen} onOpenChange={toggleArchived} className="archived">
            <CollapsibleTrigger className="archived-toggle">
              <Archive aria-hidden />
              <span>
                Archived scenes <span className="count">({archived.length})</span>
              </span>
              <ChevronDown aria-hidden className="chev" />
            </CollapsibleTrigger>
            <p className="archived-note">
              Scenes you archive, and any with no new lines for {AUTO_ARCHIVE_DAYS} days. Nothing here is deleted.
            </p>
            <CollapsiblePanel>
              <ul className="scene-list">{archived.map((s) => row(s))}</ul>
            </CollapsiblePanel>
          </Collapsible>
        )}
      </div>

      {!archivedView && (
        <footer className="dock">
          <div className="actions">
            {noActive ? (
              <Button size="lg" className="start flex-1" onClick={() => setDialog({ kind: "act-new" })}>
                <Plus aria-hidden />
                New act
              </Button>
            ) : (
              <Button size="lg" className="start flex-1" onClick={newScene}>
                <Plus aria-hidden />
                <span className="talk-text">
                  New scene
                  {filterAct ? (
                    <small>in {filterAct.name}</small>
                  ) : activeActs.length === 1 ? (
                    <small>in {activeActs[0].name}</small>
                  ) : null}
                </span>
              </Button>
            )}
          </div>
        </footer>
      )}
      {overlays}
    </main>
  );
}
