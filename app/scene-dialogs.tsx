"use client";

import { useEffect, useRef, useState } from "react";
import { Archive, X } from "lucide-react";
import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from "@ui-sdk/react/alert-dialog";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@ui-sdk/react/dialog";
import { Field, FieldDescription, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import { Radio, RadioGroup, RadioIndicator } from "@ui-sdk/react/radio";
import { Button, buttonVariants } from "@/components/ui/button";
import { languageByCode, relativeDay, type Act } from "@/lib/history";
import { ActBadge } from "./act-badge";
import { useFormSheet } from "./form-sheet";

function Head({ title, description }: { title: string; description?: string }) {
  return (
    <div className="dialog-head">
      <div className="flex flex-col gap-1.5">
        <DialogTitle className="dialog-title">{title}</DialogTitle>
        {description && <DialogDescription className="dialog-desc">{description}</DialogDescription>}
      </div>
      <DialogClose className={buttonVariants({ variant: "ghost", size: "icon" })} aria-label="Close">
        <X aria-hidden />
      </DialogClose>
    </div>
  );
}

/** Rename a scene. Clearing the name hands it back to the automatic title. */
export function RenameDialog({
  open,
  onOpenChange,
  title,
  source,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The name shown now. */
  title: string;
  /** Where the name came from: not named yet, named by the app, or by you. */
  source: "none" | "auto" | "user";
  onSave: (title: string) => void;
}) {
  const [value, setValue] = useState(title);
  const inputRef = useRef<HTMLInputElement>(null);
  const sheet = useFormSheet(() => onOpenChange(false));
  useEffect(() => {
    if (open) setValue(source === "none" ? "" : title);
  }, [open, title, source]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange} presentation="auto" {...sheet.dialog}>
      <DialogBackdrop className="dialog-backdrop" />
      {/* The name is the task, so it gets focus (UI SDK still skips the keyboard on touch). */}
      <DialogContent className="dialog" initialFocus={() => inputRef.current} {...sheet.content}>
        <Head title="Rename scene" />
        <form
          className="dialog-form"
          onSubmit={(e) => {
            e.preventDefault();
            onSave(value.trim());
            onOpenChange(false);
          }}
        >
          <Field className="field">
            <FieldLabel>Name</FieldLabel>
            <Input
              value={value}
              onValueChange={setValue}
              placeholder={source === "none" ? title : undefined}
              ref={inputRef}
              maxLength={60}
              autoComplete="off"
              onFocus={(e) => e.currentTarget.select()}
            />
            <FieldDescription>
              {source === "user"
                ? "Clear the name and save to let the app name it again from what was said."
                : source === "auto"
                  ? "Named by the app from what was said. A name you give it is never replaced."
                  : "Not named yet: the app names it after a few lines. A name you give it is never replaced."}
            </FieldDescription>
          </Field>
          <div className="dialog-actions">
            <DialogClose className={buttonVariants({ variant: "outline" })}>Cancel</DialogClose>
            <Button type="submit">Save</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Pick one act from a list. Used to move a scene and to choose where a new scene goes. */
function ActChoice({ acts, value, onChange, now, label }: {
  acts: Act[];
  value: string;
  onChange: (id: string) => void;
  now: number;
  label: string;
}) {
  return (
    <RadioGroup value={value} onValueChange={(v) => onChange(v as string)} aria-label={label} className="act-choices">
      {acts.map((a) => (
        <label key={a.id} className="act-choice">
          <ActBadge act={a} />
          <span className="act-choice-text">
            <strong>{a.name}</strong>
            <small>
              {languageByCode(a.language)?.name} · {relativeDay(a.lastActivityAt, now)}
            </small>
          </span>
          <Radio value={a.id}>
            <RadioIndicator />
          </Radio>
        </label>
      ))}
    </RadioGroup>
  );
}

/** Move a scene to another active act in the same language. */
export function MoveDialog({
  open,
  onOpenChange,
  sceneTitle,
  from,
  targets,
  now,
  onMove,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sceneTitle: string;
  from: Act | undefined;
  /** Active acts in the same language, other than the scene's own. */
  targets: Act[];
  now: number;
  onMove: (actId: string) => void;
}) {
  const [to, setTo] = useState(targets[0]?.id ?? "");
  useEffect(() => {
    if (open) setTo(targets[0]?.id ?? "");
  }, [open, targets]);
  const lang = from ? languageByCode(from.language)?.name : "";

  return (
    <Dialog open={open} onOpenChange={onOpenChange} presentation="auto">
      <DialogBackdrop className="dialog-backdrop" />
      <DialogContent className="dialog" initialFocus="content">
        <Head
          title={`Move “${sceneTitle}”`}
          description={`From ${from?.name ?? "its act"} to another ${lang} act. Its lines stay as they are; new translations use the new act's notes.`}
        />
        <ActChoice acts={targets} value={to} onChange={setTo} now={now} label="Move to" />
        <div className="dialog-actions">
          <DialogClose className={buttonVariants({ variant: "outline" })}>Cancel</DialogClose>
          <Button
            disabled={!to}
            onClick={() => {
              onMove(to);
              onOpenChange(false);
            }}
          >
            Move scene
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** With "All" selected, a new scene asks which act it belongs to (last used first). */
export function NewSceneDialog({
  open,
  onOpenChange,
  acts,
  defaultActId,
  now,
  onStart,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  acts: Act[];
  defaultActId: string;
  now: number;
  onStart: (actId: string) => void;
}) {
  const [actId, setActId] = useState(defaultActId);
  useEffect(() => {
    if (open) setActId(defaultActId);
  }, [open, defaultActId]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange} presentation="auto">
      <DialogBackdrop className="dialog-backdrop" />
      <DialogContent className="dialog" initialFocus="content">
        <Head title="New scene" description="Which act is it part of? Its language and notes are used for translating." />
        <ActChoice acts={acts} value={actId} onChange={setActId} now={now} label="Act" />
        <div className="dialog-actions">
          <DialogClose className={buttonVariants({ variant: "outline" })}>Cancel</DialogClose>
          <Button disabled={!actId} onClick={() => onStart(actId)}>
            Start scene
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Delete a scene, with archiving offered as the safer choice. Shared by the list and the scene's settings. */
export function DeleteSceneDialog({
  open,
  onOpenChange,
  title,
  lineCount,
  canArchive,
  onDelete,
  onArchive,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  lineCount: number;
  /** Already archived scenes don't offer it again. */
  canArchive: boolean;
  onDelete: () => void;
  onArchive: () => void;
}) {
  return (
    <AlertDialog
      open={open}
      onOpenChange={(o, details) => {
        if (!o) {
          if (details.returnValue === "confirm") onDelete();
          if (details.returnValue === "archive") onArchive();
        }
        onOpenChange(o);
      }}
    >
      <AlertDialogBackdrop className="dialog-backdrop" />
      <AlertDialogContent className="dialog confirm-dialog">
        <div className="flex flex-col gap-1.5">
          <AlertDialogTitle className="dialog-title">Delete “{title}”?</AlertDialogTitle>
          <AlertDialogDescription className="dialog-desc">
            {lineCount === 0
              ? "This empty scene is deleted."
              : `${lineCount === 1 ? "Its 1 line is" : `All ${lineCount} lines are`} deleted, and this can't be undone.`}
            {canArchive ? " Archiving keeps it, out of the way." : ""}
          </AlertDialogDescription>
        </div>
        <div className="dialog-actions confirm-actions">
          <AlertDialogClose className={buttonVariants({ variant: "outline" })}>Cancel</AlertDialogClose>
          {canArchive && (
            <AlertDialogClose value="archive" className={buttonVariants({ variant: "outline" })}>
              <Archive aria-hidden />
              Archive instead
            </AlertDialogClose>
          )}
          <AlertDialogClose value="confirm" className={buttonVariants({ variant: "danger" })}>
            Delete scene
          </AlertDialogClose>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
}
