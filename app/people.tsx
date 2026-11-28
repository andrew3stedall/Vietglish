"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, X } from "lucide-react";
import { Switch, SwitchThumb } from "@ui-sdk/react/switch";
import { Field, FieldDescription, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import { Textarea } from "@ui-sdk/react/textarea";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@ui-sdk/react/collapsible";
import { Button, buttonVariants } from "@/components/ui/button";
import { ConfirmButton } from "@/components/ui/confirm";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@ui-sdk/react/dialog";

/** A saved person (voiceprint lives on the server; this is just the label). */
export type Person = { id: string; name: string; notes: string; seconds: number; updatedAt: string };

/** One of the voices heard in this session. */
export type Speaker = {
  n: number;
  name?: string;
  notes?: string;
  /** Saved person this voice is linked to (recognised, or saved from here). */
  personId?: string;
  /** Linked by voice recognition rather than by the user. */
  auto?: boolean;
  score?: number;
  /** Seconds of their speech the server has heard (needed before saving). */
  seconds?: number;
  /** People the user said this voice is not. */
  rejected?: string[];
};

export const MIN_SECONDS = 2;

/** How much of your own voice is saved (it learns from sentences said while holding the talk button). */
export type MyVoice = { seconds: number; ready: boolean; needed: number };

/** Server's verdict on whether a sentence was you. */
export type MeVerdict = { score: number; isMe: boolean; settled: boolean };

export async function fetchMyVoice(init?: RequestInit): Promise<MyVoice> {
  const r = await fetch("/api/voiceprints/me", { cache: "no-store", ...init });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error ?? `HTTP ${r.status}`);
  return d.myVoice as MyVoice;
}

export async function fetchPeople(): Promise<Person[]> {
  const r = await fetch("/api/voiceprints", { cache: "no-store" });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error ?? `HTTP ${r.status}`);
  return d.people as Person[];
}

export type SpeakerEdit = {
  name: string;
  notes: string;
  /** Save their voice so they're recognised next time. */
  remember: boolean;
};

export function SpeakerDialog({
  speakerKey,
  examples,
  speaker,
  onSave,
  onNotThem,
  onClose,
}: {
  /** Which voice the dialog is for; the form resets only when this changes. */
  speakerKey: string | null;
  /** Placeholder examples in the screen's language. */
  examples: { name: string; notes: string };
  speaker: Speaker | null;
  onSave: (edit: SpeakerEdit) => Promise<void>;
  onNotThem: () => void;
  onClose: () => void;
}) {
  const [name, setName] = useState("");
  const [notes, setNotes] = useState("");
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  // Start from what's known when the dialog opens, but don't overwrite typing when recognition
  // updates the same speaker while it's open.
  useEffect(() => {
    if (!speakerKey || !speaker) return;
    setName(speaker.name ?? "");
    setNotes(speaker.notes ?? "");
    setRemember(true);
    setErr(null);
    setBusy(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [speakerKey]);

  const saved = !!speaker?.personId;
  const heard = speaker?.seconds ?? 0;
  const enough = heard >= MIN_SECONDS;
  const label = speaker?.name || `Speaker ${speaker?.n ?? ""}`;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!speaker) return;
    setBusy(true);
    setErr(null);
    try {
      await onSave({ name: name.trim(), notes: notes.trim(), remember: remember && (saved || enough) });
      onClose();
    } catch (error) {
      setErr((error as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={!!speaker} onOpenChange={(open) => !open && onClose()} presentation="auto">
      <DialogBackdrop className="dialog-backdrop" />
      <DialogContent className="dialog" initialFocus="content">
        <div className="dialog-head">
          <div className="flex flex-col gap-1.5">
            <DialogTitle className="dialog-title">
              {speaker?.auto && speaker.name ? `Recognised: ${speaker.name}` : `Who is ${label}?`}
            </DialogTitle>
            <DialogDescription className="dialog-desc">
              {speaker?.auto
                ? `Matched by voice. Fix the name or notes, or if this isn't ${speaker.name}, tap "Not ${speaker.name}?" and name them.`
                : "Name them so you can tell voices apart. Notes help the translator address them properly."}
            </DialogDescription>
          </div>
          <DialogClose className={buttonVariants({ variant: "ghost", size: "icon" })} aria-label="Close">
            <X aria-hidden />
          </DialogClose>
        </div>
        <form onSubmit={submit} className="dialog-form">
          <Field className="field">
            <FieldLabel>
              Name <span className="font-normal text-muted-foreground">(required)</span>
            </FieldLabel>
            <Input
              value={name}
              onValueChange={(v) => setName(v)}
              ref={nameRef}
              placeholder={`e.g. ${examples.name}`}
              autoComplete="off"
              required
            />
          </Field>
          <Field className="field">
            <FieldLabel>How to address them</FieldLabel>
            <Textarea
              value={notes}
              onValueChange={(v) => setNotes(v)}
              rows={2}
              placeholder={examples.notes}
            />
          </Field>
          {!saved && (
            <Field className="field switch-field">
              <FieldLabel>Remember their voice</FieldLabel>
              <Switch checked={remember && enough} disabled={!enough} onCheckedChange={setRemember}>
                <SwitchThumb />
              </Switch>
              <FieldDescription>
                {enough
                  ? "So they're recognised next time. Saved only on this computer, as a voiceprint (not a recording). Ask them first."
                  : "Name them now. Let them speak a little longer to remember their voice."}
              </FieldDescription>
            </Field>
          )}
          {err && (
            <p className="dialog-err" role="alert">
              {err}
            </p>
          )}
          <div className="dialog-actions sticky-actions">
            {speaker?.auto && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  // Stay open with an empty form, so the right name can go straight in.
                  onNotThem();
                  setName("");
                  setNotes("");
                  setErr(null);
                  nameRef.current?.focus();
                }}
              >
                Not {speaker.name}?
              </Button>
            )}
            <span className="spacer" />
            <DialogClose className={buttonVariants({ variant: "outline" })}>Cancel</DialogClose>
            <Button type="submit" disabled={busy || (!name.trim() && !saved)}>
              {busy ? "Saving…" : !saved && !(remember && enough) ? "Save name" : "Save"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function SavedPeople({
  people,
  onForget,
}: {
  people: Person[];
  onForget: (p: Person) => void;
}) {
  if (!people.length) return null;
  return (
    <Collapsible>
      <CollapsibleTrigger className="people-toggle">
        Saved voices ({people.length})
        <ChevronDown aria-hidden />
      </CollapsibleTrigger>
      <CollapsiblePanel>
        <ul className="people-list">
          {people.map((p) => (
            <li key={p.id}>
              <span>
                <strong>{p.name}</strong>
                {p.notes ? <small>{p.notes}</small> : null}
              </span>
              <ConfirmButton
                aria-label={`Forget ${p.name}'s voice`}
                title={`Forget ${p.name}'s voice?`}
                description={`This deletes ${p.name}'s voiceprint from this computer. The app won't recognise them until you save their voice again.`}
                confirm="Forget voice"
                onConfirm={() => onForget(p)}
              >
                Forget
              </ConfirmButton>
            </li>
          ))}
        </ul>
      </CollapsiblePanel>
    </Collapsible>
  );
}

/** Whether the app knows your voice yet. Hands-free uses it to tell you from them by voice. */
export function MyVoiceStatus({ voice, onForget }: { voice: MyVoice | null; onForget: () => void }) {
  if (!voice) return null;
  return (
    <div className="setting-row">
      <span>
        <span className="setting-label">Your voice in hands-free</span>
        <small>
          {voice.ready
            ? "Knows your voice, so hands-free can tell you apart whatever language you speak."
            : `Learning: ${voice.seconds.toFixed(0)} of ${voice.needed} s. Hold the talk button and speak.`}
        </small>
      </span>
      {voice.ready && (
        <ConfirmButton
          aria-label="Forget my voice"
          title="Forget your voice?"
          description="Hands-free goes back to telling you apart by language until it learns your voice again from the talk button."
          confirm="Forget my voice"
          onConfirm={onForget}
        >
          Forget
        </ConfirmButton>
      )}
    </div>
  );
}
