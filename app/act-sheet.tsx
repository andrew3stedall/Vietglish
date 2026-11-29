"use client";

import { useEffect, useState } from "react";
import { Archive, ArchiveRestore, Check, ChevronDown, Lock, X } from "lucide-react";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@ui-sdk/react/dialog";
import { Field, FieldDescription, FieldLabel, FieldLegend, FieldSet } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import { Textarea } from "@ui-sdk/react/textarea";
import { Switch, SwitchThumb } from "@ui-sdk/react/switch";
import { Toggle, ToggleGroup } from "@ui-sdk/react/toggle";
import { Radio, RadioGroup, RadioIndicator } from "@ui-sdk/react/radio";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@ui-sdk/react/collapsible";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ui-sdk/react/select";
import { Button, buttonVariants } from "@/components/ui/button";
import { ConfirmButton } from "@/components/ui/confirm";
import { LANGUAGES } from "@/lib/languages";
import { ACT_COLORS, ACT_EMOJI, languageByCode, type Act, type ActColor } from "@/lib/history";
import { cn } from "@/lib/utils";
import { ActBadge } from "./act-badge";

export type ActDraft = Pick<Act, "name" | "language" | "emoji" | "color" | "notes" | "onlyTwo">;

const COLOR_NAMES: Record<ActColor, string> = {
  terracotta: "Terracotta",
  jade: "Jade",
  sky: "Sky",
  rose: "Rose",
  violet: "Violet",
  saffron: "Saffron",
};

/** Create an act, or change one (its settings live here rather than on the translator screen). */
export function ActSheet({
  open,
  onOpenChange,
  act,
  onSave,
  onArchive,
  onDelete,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The act to edit; leave out to create one. */
  act?: Act;
  onSave: (draft: ActDraft) => void;
  onArchive?: () => void;
  onDelete?: () => void;
}) {
  const blank: ActDraft = { name: "", language: LANGUAGES[0].code, emoji: ACT_EMOJI[0][0], color: "terracotta", notes: "", onlyTwo: true };
  const [d, setD] = useState<ActDraft>(act ?? blank);
  useEffect(() => {
    if (open) setD(act ?? blank);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, act]);

  const lang = languageByCode(d.language) ?? LANGUAGES[0];
  const locked = !!act && act.sceneCount > 0;
  const set = <K extends keyof ActDraft>(k: K, v: ActDraft[K]) => setD((prev) => ({ ...prev, [k]: v }));
  const editing = !!act;

  return (
    <Dialog open={open} onOpenChange={onOpenChange} presentation="auto">
      <DialogBackdrop className="dialog-backdrop" />
      <DialogContent className="dialog act-sheet" initialFocus="content">
        <div className="dialog-head">
          <div className="flex items-center gap-3">
            <ActBadge act={d} size="lg" />
            <div className="flex min-w-0 flex-col gap-1">
              <DialogTitle className="dialog-title">{editing ? "Act settings" : "New act"}</DialogTitle>
              <DialogDescription className="dialog-desc">
                {editing
                  ? "Used by every scene in this act."
                  : "Who you talk to, in which language."}
              </DialogDescription>
            </div>
          </div>
          <DialogClose className={buttonVariants({ variant: "ghost", size: "icon" })} aria-label="Close">
            <X aria-hidden />
          </DialogClose>
        </div>

        <form
          className="dialog-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (!d.name.trim()) return;
            onSave({ ...d, name: d.name.trim(), notes: d.notes.trim() });
            onOpenChange(false);
          }}
        >
          <Field className="field">
            <FieldLabel>
              Name <span className="font-normal text-muted-foreground">(required)</span>
            </FieldLabel>
            <Input
              value={d.name}
              onValueChange={(v) => set("name", v)}
              placeholder="e.g. Lan's family"
              maxLength={60}
              autoComplete="off"
              required
            />
          </Field>

          <Field className="field">
            <FieldLabel>Language</FieldLabel>
            {locked ? (
              <div className="locked-value">
                <Input value={`${lang.name} ⇄ English`} readOnly />
                <Lock aria-hidden />
              </div>
            ) : (
              <Select
                items={LANGUAGES.map((l) => ({ value: l.code, label: `${l.name} ⇄ English` }))}
                value={d.language}
                onValueChange={(v) => v && set("language", v as string)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {LANGUAGES.map((l) => (
                    <SelectItem key={l.code} value={l.code}>
                      {l.name} ⇄ English
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            <FieldDescription>
              {locked
                ? `Fixed, because ${act!.sceneCount === 1 ? "a scene uses" : `${act!.sceneCount} scenes use`} it. For another language, make a new act.`
                : "Fixed once the act has a scene."}
            </FieldDescription>
          </Field>

          <Field className="field">
            <FieldLabel>
              Who am I talking to? <span className="font-normal text-muted-foreground">(optional)</span>
            </FieldLabel>
            <Textarea value={d.notes} onValueChange={(v) => set("notes", v)} rows={2} placeholder={lang.notesPlaceholder} />
            <FieldDescription>Helps the translator choose the right pronouns and politeness.</FieldDescription>
          </Field>

          <Field className="field switch-field">
            <FieldLabel>Only {lang.name} + English</FieldLabel>
            <Switch checked={d.onlyTwo} onCheckedChange={(v) => set("onlyTwo", v)}>
              <SwitchThumb />
            </Switch>
            <FieldDescription>Stops speech-to-text guessing other languages. Turn off if someone switches to a third.</FieldDescription>
          </Field>

          <Collapsible className="look">
            <CollapsibleTrigger className="look-toggle">
              <ActBadge act={d} size="sm" />
              <span className="flex-1 text-left">Icon and colour</span>
              <span className="look-current">{COLOR_NAMES[d.color]}</span>
              <ChevronDown aria-hidden className="chev" />
            </CollapsibleTrigger>
            <CollapsiblePanel className="look-panel">
              <FieldSet className="field look-field">
                <FieldLegend className="setting-label">Icon</FieldLegend>
                <ToggleGroup
                  value={[d.emoji]}
                  onValueChange={(v) => v[0] && set("emoji", v[0] as string)}
                  deselectable={false}
                  className="emoji-grid"
                >
                  {ACT_EMOJI.map(([e, label]) => (
                    <Toggle key={e} value={e} className="emoji-option" aria-label={label}>
                      <span aria-hidden>{e}</span>
                    </Toggle>
                  ))}
                </ToggleGroup>
              </FieldSet>
              <FieldSet className="field look-field">
                <FieldLegend className="setting-label">Colour</FieldLegend>
                <RadioGroup value={d.color} onValueChange={(v) => set("color", v as ActColor)} className="color-grid">
                  {ACT_COLORS.map((c) => (
                    <Radio key={c} value={c} aria-label={COLOR_NAMES[c]} className={cn("color-option", `act-${c}`)}>
                      <RadioIndicator className="color-check">
                        <Check aria-hidden />
                      </RadioIndicator>
                    </Radio>
                  ))}
                </RadioGroup>
              </FieldSet>
            </CollapsiblePanel>
          </Collapsible>

          {editing && (onArchive || onDelete) && (
            <div className="settings-section manage-act">
              <span className="setting-label">Manage act</span>
              <div className="flex flex-wrap gap-2.5">
              {onArchive && (
                <Button type="button" variant="outline" onClick={onArchive}>
                  {act.archivedAt ? <ArchiveRestore aria-hidden /> : <Archive aria-hidden />}
                  {act.archivedAt ? "Unarchive act" : "Archive act"}
                </Button>
              )}
              {onDelete && (
                <ConfirmButton
                  title={`Delete ${act.name}?`}
                  description={
                    act.sceneCount
                      ? `Its ${act.sceneCount === 1 ? "scene is" : `${act.sceneCount} scenes are`} deleted too, and this can't be undone. Archive it instead to keep them.`
                      : "This can't be undone."
                  }
                  confirm="Delete act"
                  onConfirm={onDelete}
                  className="h-11"
                >
                  Delete act
                </ConfirmButton>
              )}
              </div>
            </div>
          )}

          <div className="dialog-actions sticky-actions">
            <DialogClose className={buttonVariants({ variant: "outline" })}>Cancel</DialogClose>
            <Button type="submit" disabled={!d.name.trim()}>
              {editing ? "Save" : "Create act"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
