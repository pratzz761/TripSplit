import { cva, type VariantProps } from "class-variance-authority";
import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

const buttonStyles = cva("motion-soft inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium focus-visible:ring-2 focus-visible:ring-(--brand-secondary) disabled:pointer-events-none disabled:opacity-50", {
  variants: {
    variant: {
      primary: "bg-(--brand-primary) text-white hover:bg-(--brand-primary-hover)",
      secondary: "border border-(--border) bg-(--surface-elevated) text-(--text-primary) hover:border-(--brand-secondary)/50",
      quiet: "text-(--text-secondary) hover:bg-(--surface-elevated) hover:text-(--text-primary)",
    },
    size: { default: "", sm: "min-h-9 px-3 text-xs", icon: "size-10 min-h-10 p-0" },
  },
  defaultVariants: { variant: "primary", size: "default" },
});

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof buttonStyles>;

export function Button({ className, variant, size, ...props }: ButtonProps) {
  return <button className={cn(buttonStyles({ variant, size }), className)} {...props} />;
}

export { buttonStyles };
