import { cn } from "@/lib/utils";
import type { Act } from "@/lib/history";

/** An act's emoji on its colour. Decorative: the act's name always sits beside it in text. */
export function ActBadge({
  act,
  size = "md",
  className,
}: {
  act: Pick<Act, "emoji" | "color">;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  return (
    <span className={cn("act-badge", `act-${act.color}`, `act-badge-${size}`, className)} aria-hidden>
      {act.emoji}
    </span>
  );
}

/** The other language's code (VI, HI): colour and emoji alone don't say which language an act is in. */
export function LangCode({ code, className }: { code: string; className?: string }) {
  return (
    <span className={cn("lang-code", className)} aria-hidden>
      {code.toUpperCase()}
    </span>
  );
}
