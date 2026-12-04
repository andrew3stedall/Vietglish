"use client";

import { Download, MonitorSmartphone, X } from "lucide-react";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@ui-sdk/react/dialog";
import { Field, FieldDescription, FieldLabel } from "@ui-sdk/react/field";
import { Switch, SwitchThumb } from "@ui-sdk/react/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ui-sdk/react/select";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Install } from "./install";
import { MyVoiceStatus, SavedPeople, type MyVoice, type Person } from "./people";

export type Voice = { id: string; name: string; category: string };

/** Settings that apply to every act: your voice, read-aloud, saved voices and backups. */
export function AppSettingsSheet({
  open,
  onOpenChange,
  voices,
  voiceId,
  onVoice,
  readEnglish,
  onReadEnglish,
  myVoice,
  people,
  onForgetMe,
  onForgetPerson,
  backupHref,
  install,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  voices: Voice[];
  voiceId: string | null;
  onVoice: (id: string) => void;
  readEnglish: boolean;
  onReadEnglish: (on: boolean) => void;
  myVoice: MyVoice | null;
  people: Person[];
  onForgetMe: () => void;
  onForgetPerson: (p: Person) => void;
  backupHref: string;
  /** How this browser can install the app, or null when it's installed or can't be. */
  install: Install;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} presentation="auto">
      <DialogBackdrop className="dialog-backdrop" />
      <DialogContent className="dialog" initialFocus="content">
        <div className="dialog-head">
          <div className="flex flex-col gap-1.5">
            <DialogTitle className="dialog-title">App settings</DialogTitle>
            <DialogDescription className="dialog-desc">These apply to every act. Each act has its own language and notes.</DialogDescription>
          </div>
          <DialogClose className={buttonVariants({ variant: "ghost", size: "icon" })} aria-label="Close settings">
            <X aria-hidden />
          </DialogClose>
        </div>
        <Field className="field">
          <FieldLabel>Voice for your replies</FieldLabel>
          <Select
            items={voices.map((v) => ({ value: v.id, label: v.name }))}
            value={voiceId}
            onValueChange={(v) => v && onVoice(v as string)}
            placeholder={voices.length ? "Pick a voice" : "Loading voices…"}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {voices.map((v) => (
                <SelectItem key={v.id} value={v.id}>
                  {v.name}
                  {v.category === "premade" ? <small> · stock</small> : null}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <FieldDescription>Your replies are spoken in the act&apos;s language in this voice.</FieldDescription>
        </Field>
        <Field className="field switch-field">
          <FieldLabel>Read English to me</FieldLabel>
          <Switch checked={readEnglish} onCheckedChange={onReadEnglish}>
            <SwitchThumb />
          </Switch>
          <FieldDescription>Also speak their words aloud once translated.</FieldDescription>
        </Field>
        {(myVoice || people.length > 0) && (
          <div className="settings-section">
            <MyVoiceStatus voice={myVoice} onForget={onForgetMe} />
            <SavedPeople people={people} onForget={onForgetPerson} />
          </div>
        )}
        {install && (
          <div className="settings-section">
            <div className="setting-row backup-row">
              <span>
                <span className="setting-label">Install app</span>
                <small>
                  {install.kind === "ios"
                    ? "In Safari, tap Share, then Add to Home Screen. It then opens full screen like an app."
                    : "Adds Vietglish to your home screen. It then opens full screen like an app."}
                </small>
              </span>
              {install.kind === "prompt" && (
                <button
                  type="button"
                  onClick={() => void install.install()}
                  className={cn(buttonVariants({ variant: "outline", size: "sm" }), "h-11")}
                >
                  <MonitorSmartphone aria-hidden />
                  Install
                </button>
              )}
            </div>
          </div>
        )}
        <div className="settings-section">
          <div className="setting-row backup-row">
            <span>
              <span className="setting-label">Backup</span>
              <small>Downloads one file with every act and scene to this device. Saved voices aren&apos;t included.</small>
            </span>
            <a href={backupHref} download className={cn(buttonVariants({ variant: "outline", size: "sm" }), "h-11 no-underline")}>
              <Download aria-hidden />
              Download backup
            </a>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
