"use client";

import { useEffect, useState } from "react";
import { Trash2, X } from "lucide-react";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@ui-sdk/react/dialog";
import { Field, FieldDescription, FieldLabel } from "@ui-sdk/react/field";
import { Textarea } from "@ui-sdk/react/textarea";
import { Button, buttonVariants } from "@/components/ui/button";
import { useFormSheet } from "./form-sheet";

/** The finished line being edited: who said it, what was heard, and the language it was said in. */
export type EditableLine = {
  who: "them" | "me";
  /** "You", or the speaker's name. */
  label: string;
  /** When it was said, as shown on the line. */
  time?: string;
  source: string;
  /** Language code of what was said. */
  lang: string;
  /** Name of that language, for the field label. */
  langName: string;
};

/**
 * Fix or remove one finished line: what was heard can be corrected (it's translated again), or the
 * line deleted when it was noise or nothing to do with the scene.
 */
export function LineDialog({
  line,
  onSave,
  onDelete,
  onClose,
}: {
  line: EditableLine | null;
  onSave: (text: string) => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const open = !!line;
  const [text, setText] = useState("");
  // Still shown while the sheet closes.
  const [shown, setShown] = useState<EditableLine | null>(line);
  const sheet = useFormSheet(onClose);
  useEffect(() => {
    if (line) setShown(line);
  }, [line]);
  useEffect(() => {
    if (line) setText(line.source);
    // Only when it opens: the line itself doesn't change while it's open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={(open) => !open && onClose()} presentation="auto" {...sheet.dialog}>
      <DialogBackdrop className="dialog-backdrop" />
      <DialogContent className="dialog" initialFocus="content" {...sheet.content}>
        <div className="dialog-head">
          <div className="flex flex-col gap-1.5">
            <DialogTitle className="dialog-title">Edit line</DialogTitle>
            <DialogDescription className="dialog-desc">
              {shown ? [shown.label, shown.time].filter(Boolean).join(" · ") : ""}
            </DialogDescription>
          </div>
          <DialogClose className={buttonVariants({ variant: "ghost", size: "icon" })} aria-label="Close">
            <X aria-hidden />
          </DialogClose>
        </div>
        <form
          className="dialog-form"
          onSubmit={(e) => {
            e.preventDefault();
            const next = text.trim();
            if (!next) return;
            if (next !== line?.source.trim()) onSave(next);
            onClose();
          }}
        >
          <Field className="field">
            <FieldLabel>
              {shown?.who === "me" ? "What you said" : "What was said"}{" "}
              <span className="font-normal text-muted-foreground">({shown?.langName})</span>
            </FieldLabel>
            <Textarea
              value={text}
              onValueChange={setText}
              rows={3}
              lang={shown?.lang}
              autoComplete="off"
              spellCheck={false}
            />
            <FieldDescription>Fix what the app heard and it&apos;s translated again.</FieldDescription>
          </Field>
          <div className="dialog-actions sticky-actions">
            <Button
              type="button"
              variant="ghost"
              className="text-destructive"
              onClick={() => {
                onDelete();
                onClose();
              }}
            >
              <Trash2 aria-hidden />
              Delete line
            </Button>
            <span className="spacer" />
            <DialogClose className={buttonVariants({ variant: "outline" })}>Cancel</DialogClose>
            <Button type="submit" disabled={!text.trim()}>
              Save
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
