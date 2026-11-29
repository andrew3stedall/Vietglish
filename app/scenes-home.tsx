"use client";

import { useMemo, useState } from "react";
import {
  Archive,
  ArchiveRestore,
  ChevronDown,
  Drama,
  FolderInput,
  MoreHorizontal,
  Pencil,
  Plus,
  Settings2,
  SlidersHorizontal,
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
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  AUTO_ARCHIVE_DAYS,
  dateGroup,
  fullTime,
  isArchived,
  languageByCode,
  listTime,
  sceneActivity,
  sceneTitle,
  type Act,
  type SceneSummary,
} from "@/lib/history";
import { ActBadge, LangCode } from "./act-badge";
import { ActSheet, type ActDraft } from "./act-sheet";
import { AppSettingsSheet, type Voice } from "./app-settings";
import { MoveDialog, NewSceneDialog, RenameDialog } from "./scene-dialogs";
import type { MyVoice, Person } from "./people";

type Filter = "all" | "archived-acts" | string;
type Dialogs =
  | { kind: "act-new" }
  | { kind: "act-edit"; actId: string }
  | { kind: "rename"; sceneId: string }
  | { kind: "move"; sceneId: string }
  | { kind: "delete"; sceneId: string }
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

/** The first screen: every scene, newest first, grouped by date and filtered by act. */
export function ScenesHome({
  acts: initialActs,
  scenes: initialScenes,
  now,
  sceneHref,
  onStartScene,
  settings,
  initial,
}: {
  acts: Act[];
  scenes: SceneSummary[];
  now: number;
  sceneHref: (id: string) => string;
  onStartScene: (actId: string) => void;
  settings: SettingsData;
  initial?: { filter?: Filter; archivedOpen?: boolean; open?: HomeOpen };
}) {
  const [acts, setActs] = useState(initialActs);
  const [scenes, setScenes] = useState(initialScenes);
  const [filter, setFilter] = useState<Filter>(initial?.filter ?? "all");
  const [archivedOpen, setArchivedOpen] = useState(initial?.archivedOpen ?? false);
  const [voiceId, setVoiceId] = useState(settings.voiceId);
  const [readEnglish, setReadEnglish] = useState(settings.readEnglish);

  const actById = useMemo(() => new Map(acts.map((a) => [a.id, a])), [acts]);
  const activeActs = acts.filter((a) => a.archivedAt === null);
  const archivedActs = acts.filter((a) => a.archivedAt !== null);
  const lastUsed = [...activeActs].sort((a, b) => (b.lastActivityAt ?? 0) - (a.lastActivityAt ?? 0))[0];
  const filterAct = filter !== "all" && filter !== "archived-acts" ? actById.get(filter) : undefined;

  const [dialog, setDialog] = useState<Dialogs>(() => {
    switch (initial?.open) {
      case "act-new":
      case "new-scene":
      case "settings":
        return { kind: initial.open };
      case "act-edit":
        return { kind: "act-edit", actId: filterAct?.id ?? acts[0]?.id };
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
  const inFilter = (s: SceneSummary) =>
    filter === "all" ? true : filter === "archived-acts" ? actById.get(s.actId)?.archivedAt != null : s.actId === filter;
  const active = scenes.filter((s) => inFilter(s) && !isArchived(s, actById.get(s.actId))).sort(byActivity);
  const archived = scenes.filter((s) => inFilter(s) && isArchived(s, actById.get(s.actId))).sort(byActivity);

  const groups: { label: string; scenes: SceneSummary[] }[] = [];
  for (const s of active) {
    const label = dateGroup(sceneActivity(s), now);
    const g = groups[groups.length - 1];
    if (g?.label === label) g.scenes.push(s);
    else groups.push({ label, scenes: [s] });
  }

  // ---- actions (local only in this design: storage comes later) ----
  const patchScene = (id: string, p: Partial<SceneSummary>) => setScenes((all) => all.map((s) => (s.id === id ? { ...s, ...p } : s)));
  const patchAct = (id: string, p: Partial<Act>) => setActs((all) => all.map((a) => (a.id === id ? { ...a, ...p } : a)));
  const moveTargets = (s: SceneSummary) => {
    const from = actById.get(s.actId);
    return activeActs.filter((a) => a.id !== s.actId && a.language === from?.language);
  };
  const saveAct = (d: ActDraft, id?: string) => {
    if (id) return patchAct(id, d);
    const act: Act = { ...d, id: `a${Date.now()}`, createdAt: Date.now(), lastActivityAt: null, archivedAt: null, sceneCount: 0 };
    setActs((all) => [...all, act]);
    setFilter(act.id);
  };

  const dialogScene = dialog && "sceneId" in dialog ? scenes.find((s) => s.id === dialog.sceneId) : undefined;
  const editAct = dialog?.kind === "act-edit" ? actById.get(dialog.actId) : undefined;

  const newScene = () => {
    if (filterAct && filterAct.archivedAt === null) return onStartScene(filterAct.id);
    if (activeActs.length === 1) return onStartScene(activeActs[0].id);
    setDialog({ kind: "new-scene" });
  };

  const header = (
    <header className="top home-top">
      <h1 className="home-title">Scenes</h1>
      <Button variant="outline" size="icon" aria-label="Settings" onClick={() => setDialog({ kind: "settings" })}>
        <Settings2 aria-hidden />
      </Button>
    </header>
  );

  const sheets = (
    <>
      <ActSheet
        open={dialog?.kind === "act-new" || dialog?.kind === "act-edit"}
        onOpenChange={(o) => !o && close()}
        act={editAct}
        onSave={(d) => saveAct(d, editAct?.id)}
        onArchive={
          editAct
            ? () => {
                patchAct(editAct.id, { archivedAt: editAct.archivedAt ? null : now });
                if (!editAct.archivedAt) setFilter("all");
                close();
              }
            : undefined
        }
        onDelete={
          editAct
            ? () => {
                setActs((all) => all.filter((a) => a.id !== editAct.id));
                setScenes((all) => all.filter((s) => s.actId !== editAct.id));
                setFilter("all");
                close();
              }
            : undefined
        }
      />
      <AppSettingsSheet
        open={dialog?.kind === "settings"}
        onOpenChange={(o) => !o && close()}
        voices={settings.voices}
        voiceId={voiceId}
        onVoice={setVoiceId}
        readEnglish={readEnglish}
        onReadEnglish={setReadEnglish}
        myVoice={settings.myVoice}
        people={settings.people}
        onForgetMe={() => {}}
        onForgetPerson={() => {}}
        backupHref="/api/backup"
      />
      <NewSceneDialog
        open={dialog?.kind === "new-scene"}
        onOpenChange={(o) => !o && close()}
        acts={activeActs}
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
            automatic={dialogScene.titleSource !== "user"}
            onSave={(t) => patchScene(dialogScene.id, t ? { title: t, titleSource: "user" } : { title: null, titleSource: "none" })}
          />
          <MoveDialog
            open={dialog?.kind === "move"}
            onOpenChange={(o) => !o && close()}
            sceneTitle={sceneTitle(dialogScene)}
            from={actById.get(dialogScene.actId)}
            targets={moveTargets(dialogScene)}
            now={now}
            onMove={(actId) => patchScene(dialogScene.id, { actId })}
          />
          <AlertDialog
            open={dialog?.kind === "delete"}
            onOpenChange={(o, details) => {
              if (!o) {
                if (details.returnValue === "confirm") setScenes((all) => all.filter((s) => s.id !== dialogScene.id));
                close();
              }
            }}
          >
            <AlertDialogBackdrop className="dialog-backdrop" />
            <AlertDialogContent className="dialog">
              <div className="flex flex-col gap-1.5">
                <AlertDialogTitle className="dialog-title">Delete “{sceneTitle(dialogScene)}”?</AlertDialogTitle>
                <AlertDialogDescription className="dialog-desc">
                  Its {dialogScene.lineCount} lines are deleted and this can&apos;t be undone. Archive it instead to keep it out of the way.
                </AlertDialogDescription>
              </div>
              <div className="dialog-actions">
                <AlertDialogClose className={buttonVariants({ variant: "outline" })}>Cancel</AlertDialogClose>
                <AlertDialogClose value="confirm" className={buttonVariants({ variant: "destructive" })}>
                  Delete scene
                </AlertDialogClose>
              </div>
            </AlertDialogContent>
          </AlertDialog>
        </>
      )}
    </>
  );

  // ---- first run: no acts at all ----
  if (acts.length === 0) {
    return (
      <main className="app home">
        {header}
        <div className="first-run">
          <span className="empty-icon" aria-hidden>
            <Drama />
          </span>
          <h2>Set the stage</h2>
          <p>
            An <strong>act</strong> is who you talk to, in which language: “Lan&apos;s family” in Vietnamese, say. Every
            conversation you translate is saved as a <strong>scene</strong> in it.
          </p>
          <ul className="first-run-steps">
            <li>
              <span aria-hidden>1</span>Name the act and pick its language
            </li>
            <li>
              <span aria-hidden>2</span>Say who they are, so replies are polite
            </li>
            <li>
              <span aria-hidden>3</span>Start a scene and talk
            </li>
          </ul>
        </div>
        <footer className="dock">
          <div className="actions">
            <Button size="lg" className="start flex-1" onClick={() => setDialog({ kind: "act-new" })}>
              <Plus aria-hidden />
              Create your first act
            </Button>
          </div>
        </footer>
        {sheets}
      </main>
    );
  }

  const row = (s: SceneSummary, dim = false) => {
    const act = actById.get(s.actId);
    if (!act) return null;
    const title = sceneTitle(s);
    const t = sceneActivity(s);
    const actArchived = act.archivedAt !== null;
    const canMove = !isArchived(s, act) && moveTargets(s).length > 0;
    return (
      <li key={s.id} className={cn("scene-row", dim && "dim")}>
        <a href={sceneHref(s.id)} className="scene-link">
          <ActBadge act={act} />
          <span className="scene-text">
            <span className={cn("scene-title", !s.title && "untitled")}>{title}</span>
            <span className="scene-sub">
              {!filterAct && (
                <>
                  <span className="scene-act">{act.name}</span>
                  <span aria-hidden> · </span>
                </>
              )}
              {s.lastLine ?? "No lines yet"}
            </span>
          </span>
          <time className="scene-time" dateTime={new Date(t).toISOString()} title={fullTime(t)}>
            {listTime(t, now)}
          </time>
        </a>
        <Menu
          onAction={(v) => {
            if (v === "archive") patchScene(s.id, { archivedAt: now });
            else if (v === "unarchive") patchScene(s.id, { archivedAt: null });
            else if (v === "unarchive-act") patchAct(act.id, { archivedAt: null });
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
                Unarchive act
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

  const noActive = activeActs.length === 0;

  return (
    <main className="app home">
      {header}

      <nav className="act-filter" aria-label="Filter scenes by act">
        <ToggleGroup
          value={[filter]}
          onValueChange={(v) => v[0] && setFilter(v[0] as Filter)}
          aria-label="Act"
          className="chips"
        >
          <Toggle value="all" className="chip">
            All
          </Toggle>
          {activeActs.map((a) => (
            <Toggle key={a.id} value={a.id} className="chip">
              <ActBadge act={a} size="sm" />
              {a.name}
            </Toggle>
          ))}
          {archivedActs.length > 0 && (
            <Toggle value="archived-acts" className="chip">
              <Archive aria-hidden />
              Archived acts
            </Toggle>
          )}
        </ToggleGroup>
        <Button variant="ghost" size="sm" className="chip chip-add" onClick={() => setDialog({ kind: "act-new" })}>
          <Plus aria-hidden />
          New act
        </Button>
      </nav>

      <div className="scene-scroll">
        {filterAct && (
          <section className="act-card" aria-label={`${filterAct.name} act`}>
            <div className="act-card-top">
              <ActBadge act={filterAct} size="lg" />
              <div className="act-card-text">
                <h2>{filterAct.name}</h2>
                <p className="act-card-meta">
                  <LangCode code={filterAct.language} />
                  <span>
                    {languageByCode(filterAct.language)?.name} · {filterAct.sceneCount}{" "}
                    {filterAct.sceneCount === 1 ? "scene" : "scenes"}
                  </span>
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="h-11"
                onClick={() => setDialog({ kind: "act-edit", actId: filterAct.id })}
              >
                <SlidersHorizontal aria-hidden />
                Edit
              </Button>
            </div>
            {filterAct.notes && <p className="act-card-notes">{filterAct.notes}</p>}
          </section>
        )}

        {filter === "archived-acts" &&
          archivedActs.map((a) => (
            <section key={a.id} className="act-card archived" aria-label={`${a.name}, archived act`}>
              <div className="act-card-top">
                <ActBadge act={a} size="lg" />
                <div className="act-card-text">
                  <h2>{a.name}</h2>
                  <p className="act-card-meta">
                    <LangCode code={a.language} />
                    <span>
                      {languageByCode(a.language)?.name} · {a.sceneCount} {a.sceneCount === 1 ? "scene" : "scenes"}
                    </span>
                  </p>
                </div>
                <Button variant="outline" size="sm" className="h-11" onClick={() => patchAct(a.id, { archivedAt: null })}>
                  <ArchiveRestore aria-hidden />
                  Unarchive
                </Button>
              </div>
            </section>
          ))}

        {filter !== "archived-acts" && active.length === 0 && (
          <div className="empty list-empty">
            <span className="empty-icon" aria-hidden>
              <Drama />
            </span>
            {noActive ? (
              <>
                <strong>Every act is archived</strong>
                <p className="m-0">Make a new act, or open Archived acts to bring one back.</p>
              </>
            ) : archived.length ? (
              <>
                <strong>No recent scenes</strong>
                <p className="m-0">
                  {archived.length} older {archived.length === 1 ? "scene is" : "scenes are"} in Archived below. Start a new
                  scene when you&apos;re ready to talk.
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

        {groups.map((g) => (
          <section key={g.label} className="scene-group" aria-labelledby={`g-${g.label}`}>
            <h2 id={`g-${g.label}`} className="group-label">
              {g.label}
            </h2>
            <ul className="scene-list">{g.scenes.map((s) => row(s))}</ul>
          </section>
        ))}

        {archived.length > 0 && (
          <Collapsible open={archivedOpen || filter === "archived-acts"} onOpenChange={setArchivedOpen} className="archived">
            {filter !== "archived-acts" && (
              <CollapsibleTrigger className="archived-toggle">
                <Archive aria-hidden />
                <span>
                  Archived <span className="count">({archived.length})</span>
                </span>
                <ChevronDown aria-hidden className="chev" />
              </CollapsibleTrigger>
            )}
            <CollapsiblePanel>
              {filter !== "archived-acts" && (
                <p className="archived-note">Inactive scenes move here after {AUTO_ARCHIVE_DAYS} days. Nothing is deleted.</p>
              )}
              <ul className="scene-list">{archived.map((s) => row(s, true))}</ul>
            </CollapsiblePanel>
          </Collapsible>
        )}
      </div>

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
                {filterAct && filterAct.archivedAt === null ? (
                  <small>in {filterAct.name}</small>
                ) : activeActs.length === 1 ? (
                  <small>in {activeActs[0].name}</small>
                ) : null}
              </span>
            </Button>
          )}
        </div>
      </footer>
      {sheets}
    </main>
  );
}
