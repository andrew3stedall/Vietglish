"use client";

// Installing the app to the home screen. Chrome and Edge (Android and desktop) fire
// `beforeinstallprompt` once the page can be installed; the inline script (app/install-script.ts) catches
// it before React loads and keeps it on window.__installPrompt, so the app can offer the install
// itself rather than waiting for the browser's own mini-infobar. Safari (iPhone) has no such event:
// there it is Share → Add to Home Screen, so the app can only say so.

import { useSyncExternalStore } from "react";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

declare global {
  interface Window {
    __installPrompt?: InstallPromptEvent | null;
  }
}

const subscribe = (fn: () => void) => {
  addEventListener("installprompt", fn);
  return () => removeEventListener("installprompt", fn);
};

export type Install =
  /** The browser can install it: call to show its install dialog. */
  | { kind: "prompt"; install: () => Promise<boolean> }
  /** iPhone or iPad Safari, not yet installed: only Share → Add to Home Screen works. */
  | { kind: "ios" }
  | null;

function snapshot(): InstallPromptEvent | "ios" | null {
  if (window.__installPrompt) return window.__installPrompt;
  const standalone =
    matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  return ios && !standalone ? "ios" : null;
}

/** How this browser can install the app right now, or null (already installed, or not offered). */
export function useInstall(): Install {
  const s = useSyncExternalStore(subscribe, snapshot, () => null);
  if (s === "ios") return { kind: "ios" };
  if (!s) return null;
  return {
    kind: "prompt",
    install: async () => {
      // A prompt can only be shown once; Chrome fires a fresh event later if it's dismissed.
      window.__installPrompt = null;
      dispatchEvent(new Event("installprompt"));
      await s.prompt();
      return (await s.userChoice).outcome === "accepted";
    },
  };
}
