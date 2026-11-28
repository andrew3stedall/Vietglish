"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown } from "lucide-react";
import {
  Menu,
  MenuContent,
  MenuGroup,
  MenuGroupLabel,
  MenuItemIndicator,
  MenuRadioGroup,
  MenuRadioItem,
  MenuTrigger,
} from "@ui-sdk/react/menu";
import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from "@ui-sdk/react/alert-dialog";
import { buttonVariants } from "@/components/ui/button";
import { LANGUAGES, getLanguage, type Language } from "@/lib/languages";

/** The screen name in the header. Tapping it switches to another language's screen. */
export function LanguageMenu({ current, hasConversation }: { current: Language; hasConversation: boolean }) {
  const router = useRouter();
  // A switch that would throw away the conversation waits here for a yes.
  const [pending, setPending] = useState<Language | null>(null);
  const name = current.brand.join("");

  return (
    <>
      <Menu>
        <h1 className="m-0">
          <MenuTrigger className="lang-trigger" aria-label={`${name}, ${current.name} and English. Change language`}>
            <span className="lang-brand">
              {current.brand[0]}
              <span>{current.brand[1]}</span>
            </span>
            <span className="lang-pair">
              {current.name} + English
              <ChevronDown aria-hidden />
            </span>
          </MenuTrigger>
        </h1>
        <MenuContent align="start" className="lang-menu">
          <MenuGroup>
            <MenuGroupLabel>Conversation language</MenuGroupLabel>
            <MenuRadioGroup
              value={current.slug}
              onValueChange={(slug) => {
                if (slug === current.slug) return;
                if (hasConversation) setPending(getLanguage(slug as string) ?? null);
                else router.push(`/${slug}`);
              }}
            >
              {LANGUAGES.map((l) => (
                <MenuRadioItem key={l.slug} value={l.slug} className="lang-item">
                  <MenuItemIndicator />
                  {l.name}
                  <small>{l.brand.join("")}</small>
                </MenuRadioItem>
              ))}
            </MenuRadioGroup>
          </MenuGroup>
        </MenuContent>
      </Menu>

      <AlertDialog
        open={!!pending}
        onOpenChange={(open, details) => {
          if (!open) {
            if (details.returnValue === "confirm" && pending) router.push(`/${pending.slug}`);
            setPending(null);
          }
        }}
      >
        <AlertDialogBackdrop className="dialog-backdrop" />
        <AlertDialogContent className="dialog">
          <div className="flex flex-col gap-1.5">
            <AlertDialogTitle className="dialog-title">Switch to {pending?.name}?</AlertDialogTitle>
            <AlertDialogDescription className="dialog-desc">
              {pending?.brand.join("")} starts a new conversation. This one will be cleared.
            </AlertDialogDescription>
          </div>
          <div className="dialog-actions">
            <AlertDialogClose className={buttonVariants({ variant: "outline" })}>Stay here</AlertDialogClose>
            <AlertDialogClose value="confirm" className={buttonVariants()}>
              Switch
            </AlertDialogClose>
          </div>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
