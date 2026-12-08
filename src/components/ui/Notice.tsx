import type { ReactNode } from "react";

export function Notice({ children, tone = "info" }: { children: ReactNode; tone?: "info" | "error" | "success" }) {
  const toneClass = tone === "error" ? "border-(--danger)/35 bg-(--danger)/8 text-(--danger)" : tone === "success" ? "border-(--success)/35 bg-(--success)/8 text-(--success)" : "border-(--border) bg-(--surface-elevated) text-(--text-secondary)";
  return <div className={`rounded-lg border px-4 py-3 text-sm leading-6 ${toneClass}`} role={tone === "error" ? "alert" : "status"}>{children}</div>;
}
