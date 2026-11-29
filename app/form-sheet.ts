"use client";

import { useRef, type FocusEvent } from "react";
import type { DialogDismissAttemptDetails } from "@ui-sdk/react/dialog";

/**
 * Dismissal for a sheet you type into. On an Android phone the keyboard coming up can scroll the
 * sheet out of view, and a dismissible sheet takes that as a swipe away and closes as you tap a
 * field. A protected sheet ignores that: a tap outside, Escape, Back and a pull past its edge come
 * here as attempts instead, and close it. Back just after a field took focus is the keyboard
 * opening, not the person, so it's ignored.
 *
 * Spread `dialog` on the Dialog and `content` on its DialogContent.
 */
export function useFormSheet(close: () => void) {
  const typedAt = useRef(-Infinity);
  return {
    dialog: {
      dismissible: false,
      onDismissAttempt: ({ reason }: DialogDismissAttemptDetails) => {
        if (reason === "back" && performance.now() - typedAt.current < 1000) return;
        close();
      },
    },
    content: {
      onFocus: (e: FocusEvent<HTMLElement>) => {
        if (e.target.matches("input, textarea, [contenteditable]")) typedAt.current = performance.now();
      },
    },
  };
}
