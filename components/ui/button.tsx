import { Button as ButtonPrimitive } from "@ui-sdk/react/button";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

/** shadcn/ui's button, built on UI SDK's Button. Use `buttonVariants` to style other UI SDK triggers and close parts. */
export const buttonVariants = cva(
  "inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-full border font-semibold whitespace-nowrap select-none transition-[background-color,transform] outline-none focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background data-disabled:cursor-not-allowed data-disabled:opacity-100 data-disabled:border-border data-disabled:bg-muted data-disabled:text-muted-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "border-primary bg-primary text-primary-foreground hover:not-data-disabled:bg-primary-strong",
        outline: "border-input bg-card text-foreground hover:not-data-disabled:bg-muted",
        ghost: "border-transparent bg-transparent text-foreground hover:not-data-disabled:bg-muted",
        destructive:
          "border-destructive/30 bg-destructive-soft text-destructive hover:not-data-disabled:border-destructive/60",
      },
      size: {
        default: "h-11 px-5 text-[0.9375rem] [&_svg]:size-5",
        sm: "h-9 px-3.5 text-[0.875rem] [&_svg]:size-4",
        lg: "min-h-14 px-6 text-base [&_svg]:size-6",
        icon: "size-11 p-0 [&_svg]:size-5",
        "icon-lg": "size-14 p-0 [&_svg]:size-6",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export type ButtonProps = React.ComponentProps<typeof ButtonPrimitive> & VariantProps<typeof buttonVariants>;

export function Button({ className, variant, size, ...props }: ButtonProps) {
  return <ButtonPrimitive className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
