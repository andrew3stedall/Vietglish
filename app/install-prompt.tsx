"use client";

import { useEffect, useState } from "react";
import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from "@ui-sdk/react/alert-dialog";
import { buttonVariants } from "@/components/ui/button";
import { useInstall } from "./install";

const DISMISSED = "vietglish.installDismissed";

function dismissed() {
  try {
    return Boolean(localStorage.getItem(DISMISSED));
  } catch {
    return false;
  }
}

/**
 * Asks to install the app each time it's opened in a browser, until it's installed or the user picks
 * "Not now" (remembered on this device; App settings still has Install after that). On iPhone,
 * where a website can't install itself, it explains Share → Add to Home Screen instead.
 */
export function InstallPrompt() {
  const install = useInstall();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    // Network-only: makes the app installable everywhere and shows an offline page instead of the browser's.
    if ("serviceWorker" in navigator) void navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
  }, []);

  const kind = install?.kind ?? null;
  useEffect(() => {
    // Not over ?demo= screens (screenshots) or after "Not now"; a short wait lets the page settle first.
    if (!kind || dismissed() || new URLSearchParams(location.search).has("demo")) return setOpen(false);
    const t = setTimeout(() => setOpen(true), 450);
    return () => clearTimeout(t);
  }, [kind]);

  const notNow = () => {
    try {
      localStorage.setItem(DISMISSED, "1");
    } catch {
      // No storage (private window): it asks again next time.
    }
  };

  if (!install) return null;
  return (
    <AlertDialog
      open={open}
      onOpenChange={(o, details) => {
        if (!o) {
          if (details.returnValue === "install" && install.kind === "prompt") {
            void install.install().then((ok) => !ok && notNow());
          } else {
            notNow();
          }
        }
        setOpen(o);
      }}
    >
      <AlertDialogBackdrop className="dialog-backdrop" />
      <AlertDialogContent className="dialog install-dialog">
        <div className="install-head">
          <img src="/icons/icon-192.png" alt="" width={48} height={48} className="install-icon" />
          <div className="flex flex-col gap-1.5">
            <AlertDialogTitle className="dialog-title">Install Vietglish</AlertDialogTitle>
            <AlertDialogDescription className="dialog-desc">
              {install.kind === "ios"
                ? "Tap Share in Safari, then Add to Home Screen. It then opens full screen from your home screen, like an app."
                : "Add it to your home screen so it opens full screen in one tap, like an app."}
            </AlertDialogDescription>
          </div>
        </div>
        <div className="dialog-actions">
          {install.kind === "ios" ? (
            <AlertDialogClose className={buttonVariants({ variant: "default" })}>Got it</AlertDialogClose>
          ) : (
            <>
              <AlertDialogClose className={buttonVariants({ variant: "outline" })}>Not now</AlertDialogClose>
              <AlertDialogClose value="install" className={buttonVariants({ variant: "default" })}>
                Install
              </AlertDialogClose>
            </>
          )}
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
}
