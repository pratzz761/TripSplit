import type { ReactNode } from "react";

export function Field({ label, htmlFor, hint, error, children }: { label: string; htmlFor: string; hint?: string; error?: string; children: ReactNode }) {
  return (
    <div className="grid gap-2">
      <label htmlFor={htmlFor} className="text-sm font-medium text-(--text-primary)">{label}</label>
      {children}
      {error ? <p className="text-sm text-(--danger)" role="alert">{error}</p> : hint ? <p className="text-xs leading-5 text-(--text-muted)">{hint}</p> : null}
    </div>
  );
}
