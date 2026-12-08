import type { InputHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn("min-h-11 w-full rounded-lg border border-(--border) bg-(--background) px-3.5 text-sm text-(--text-primary) placeholder:text-(--text-muted) focus:border-(--brand-secondary) focus:outline-none focus:ring-1 focus:ring-(--brand-secondary)", className)} {...props} />;
}
