"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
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
  useEffect(() => {
    if (open) setValue(source === "none" ? "" : title);
  }, [open, title, source]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange} presentation="auto">
      <DialogBackdrop className="dialog-backdrop" />
      <DialogContent className="dialog">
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
              maxLength={60}
              autoComplete="off"
              autoFocus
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
          <Button onClick={() => onStart(actId)}>Start scene</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
