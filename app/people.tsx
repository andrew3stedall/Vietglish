"use client";

import { useEffect, useState } from "react";
import { Button } from "@ui-sdk/react/button";
import { Switch, SwitchThumb } from "@ui-sdk/react/switch";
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
  speaker,
  onSave,
  onNotThem,
  onClose,
}: {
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

  useEffect(() => {
    if (!speaker) return;
    setName(speaker.name ?? "");
    setNotes(speaker.notes ?? "");
    setRemember(true);
    setErr(null);
    setBusy(false);
  }, [speaker]);

  const saved = !!speaker?.personId;
  const heard = speaker?.seconds ?? 0;
  const enough = heard >= MIN_SECONDS;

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
    <Dialog open={!!speaker} onOpenChange={(open) => !open && onClose()}>
      <DialogBackdrop className="dialog-backdrop" />
      <DialogContent className="dialog">
        <DialogTitle className="dialog-title">
          {speaker?.auto && speaker.name ? `Recognised: ${speaker.name}` : `Speaker ${speaker?.n ?? ""}`}
        </DialogTitle>
        <DialogDescription className="dialog-desc">
          {speaker?.auto
            ? `Matched by voice${speaker.score ? ` (${Math.round(speaker.score * 100)}%)` : ""}. Fix the name or notes, or tell the app it got it wrong.`
            : "Give this person a name. Notes help the translator address them properly."}
        </DialogDescription>
        <form onSubmit={submit} className="dialog-form">
          <label className="field">
            <span>Name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Cô Lan" autoFocus />
          </label>
          <label className="field">
            <span>How to address them</span>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. girlfriend's aunt, call her cô, I'm cháu"
            />
          </label>
          {!saved && (
            <div className="field remember">
              <label data-slot="label">
                <Switch checked={remember && enough} disabled={!enough} onCheckedChange={setRemember}>
                  <SwitchThumb />
                </Switch>
                Remember their voice
              </label>
              <small>
                {enough
                  ? "Saved only on this computer, as a voiceprint (not a recording). Ask them first."
                  : `Heard ${heard.toFixed(1)} s of them so far. Needs ${MIN_SECONDS} s; let them say a bit more, then come back.`}
              </small>
            </div>
          )}
          {err && <p className="dialog-err">{err}</p>}
          <div className="dialog-actions">
            {speaker?.auto && (
              <Button
                type="button"
                className="secondary"
                onClick={() => {
                  onNotThem();
                  onClose();
                }}
              >
                Not {speaker.name}
              </Button>
            )}
            <span className="spacer" />
            <DialogClose className="secondary">Cancel</DialogClose>
            <Button type="submit" disabled={busy || (!name.trim() && !saved)}>
              {busy ? "Saving…" : "Save"}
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
    <details className="setting people">
      <summary className="setting-label">Saved voices ({people.length})</summary>
      <ul>
        {people.map((p) => (
          <li key={p.id}>
            <span>
              <strong>{p.name}</strong>
              {p.notes ? <small> · {p.notes}</small> : null}
            </span>
            <button
              type="button"
              className="forget"
              onClick={() => {
                if (window.confirm(`Forget ${p.name}'s voice? This deletes their voiceprint from this computer.`)) {
                  onForget(p);
                }
              }}
            >
              Forget
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}

/** Whether the app knows your voice yet. Hands-free uses it to tell you from them by voice. */
export function MyVoiceStatus({ voice, onForget }: { voice: MyVoice | null; onForget: () => void }) {
  if (!voice) return null;
  return (
    <div className="setting my-voice">
      <span className="setting-label">Recognise me</span>
      {voice.ready ? (
        <span className="my-voice-row">
          <span title="Hands-free tells you apart from them by voice, whatever language you speak">✓ Knows your voice</span>
          <button
            type="button"
            className="forget"
            onClick={() => {
              if (window.confirm("Forget your voice? It will start learning it again next time you hold the button.")) {
                onForget();
              }
            }}
          >
            Forget
          </button>
        </span>
      ) : (
        <span className="my-voice-row" title="Saved only on this computer, as a voiceprint (not a recording)">
          Learning: {voice.seconds.toFixed(0)} of {voice.needed} s. Hold the button and talk.
        </span>
      )}
    </div>
  );
}
