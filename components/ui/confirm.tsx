"use client";

import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@ui-sdk/react/alert-dialog";
import { buttonVariants } from "./button";
import { cn } from "@/lib/utils";

/** A button that asks before doing something that can't be undone (UI SDK AlertDialog, shadcn styling). */
export function ConfirmButton({
  children,
  title,
  description,
  confirm,
  onConfirm,
  className,
  "aria-label": ariaLabel,
}: {
  children: React.ReactNode;
  title: string;
  description: string;
  confirm: string;
  onConfirm: () => void | Promise<void>;
  className?: string;
  "aria-label"?: string;
}) {
  return (
    <AlertDialog
      onOpenChange={(open, details) => {
        if (!open && details.returnValue === "confirm") void onConfirm();
      }}
    >
      <AlertDialogTrigger
        aria-label={ariaLabel}
        className={cn(buttonVariants({ variant: "destructive", size: "sm" }), "h-10", className)}
      >
        {children}
      </AlertDialogTrigger>
      <AlertDialogBackdrop className="dialog-backdrop" />
      <AlertDialogContent className="dialog">
        <div className="flex flex-col gap-1.5">
          <AlertDialogTitle className="dialog-title">{title}</AlertDialogTitle>
          <AlertDialogDescription className="dialog-desc">{description}</AlertDialogDescription>
        </div>
        <div className="dialog-actions">
          <AlertDialogClose className={buttonVariants({ variant: "outline" })}>Cancel</AlertDialogClose>
          <AlertDialogClose value="confirm" className={buttonVariants({ variant: "destructive" })}>
            {confirm}
          </AlertDialogClose>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
}
