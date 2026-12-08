import { useId, useMemo, useRef, useState, type ChangeEvent, type KeyboardEvent } from "react";
import { Check, ChevronDown } from "lucide-react";
import type { SearchOption } from "@/data/autocomplete-options";

type Props = {
  id: string; name: string; value: string; options: SearchOption[]; placeholder?: string;
  allowCustom?: boolean; customLabel?: (value: string) => string; onChange: (value: string) => void;
  required?: boolean; disabled?: boolean; readOnly?: boolean; className?: string; ariaLabel?: string;
  maxLength?: number;
};

export function SearchableCombobox({ id, name, value, options, placeholder, allowCustom = false, customLabel, onChange, required, disabled, readOnly, className, ariaLabel, maxLength }: Props) {
  const listId = useId(); const rootRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState(() => options.find((option) => option.value === value)?.label ?? value);
  const [open, setOpen] = useState(false); const [activeIndex, setActiveIndex] = useState(0);
  const filtered = useMemo(() => {
    const search = query.trim().toLocaleLowerCase();
    if (!search) return options.slice(0, 30);
    return options.filter((option) => `${option.label} ${option.value} ${option.searchText ?? ""}`.toLocaleLowerCase().includes(search)).slice(0, 30);
  }, [options, query]);
  const canUseCustom = allowCustom && Boolean(query.trim()) && !options.some((option) => option.value.toLocaleLowerCase() === query.trim().toLocaleLowerCase());
  const rowCount = filtered.length + Number(canUseCustom);

  function choose(option: SearchOption) { onChange(option.value); setQuery(option.label); setOpen(false); }
  function chooseCustom() { const exact = query; onChange(exact); setQuery(exact); setOpen(false); }
  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (readOnly) return;
    if (event.key === "ArrowDown" && rowCount) { event.preventDefault(); setOpen(true); setActiveIndex((index) => (index + 1) % rowCount); }
    else if (event.key === "ArrowUp" && rowCount) { event.preventDefault(); setOpen(true); setActiveIndex((index) => (index - 1 + rowCount) % rowCount); }
    else if (event.key === "Enter" && open && rowCount) {
      event.preventDefault();
      if (canUseCustom && activeIndex === filtered.length) chooseCustom();
      else if (filtered[activeIndex]) choose(filtered[activeIndex]);
    } else if (event.key === "Escape") { setOpen(false); setQuery(options.find((option) => option.value === value)?.label ?? value); }
  }
  function handleInput(event: ChangeEvent<HTMLInputElement>) {
    if (readOnly) return;
    const next = event.target.value; setQuery(next); setOpen(true); setActiveIndex(0);
    if (allowCustom) onChange(next); else if (value) onChange("");
  }

  return <div ref={rootRef} className={`relative ${className ?? ""}`} onBlur={(event) => {
    if (!rootRef.current?.contains(event.relatedTarget as Node | null)) {
      setOpen(false);
      if (!allowCustom || !value) setQuery(options.find((option) => option.value === value)?.label ?? value);
    }
  }}>
    <input type="hidden" name={name} value={value} />
    <input id={id} role="combobox" aria-label={ariaLabel} aria-autocomplete="list" aria-expanded={open} aria-controls={listId}
      aria-activedescendant={open && rowCount ? `${listId}-option-${activeIndex}` : undefined} aria-invalid={required && !value ? true : undefined}
      autoComplete="off" required={required && !allowCustom} maxLength={maxLength} disabled={disabled} placeholder={placeholder} value={query}
      readOnly={readOnly} onFocus={() => setOpen(!readOnly)} onChange={handleInput} onKeyDown={handleKeyDown}
      className="min-h-11 w-full rounded-lg border border-(--border) bg-(--surface) px-3.5 pr-10 text-sm text-(--text-primary) placeholder:text-(--text-muted) focus:border-(--brand-secondary) focus:outline-none focus:ring-1 focus:ring-(--brand-secondary) disabled:opacity-50" />
    <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-3 top-3.5 size-4 text-(--text-muted)" />
    {open && !disabled && !readOnly && <ul id={listId} role="listbox" aria-label={ariaLabel ?? name} className="absolute z-50 mt-1 max-h-64 w-full overflow-auto rounded-xl border border-(--border) bg-(--surface) p-1 shadow-lg">
      {filtered.map((option, index) => <li id={`${listId}-option-${index}`} role="option" aria-selected={value === option.value} key={option.value}>
        <button type="button" tabIndex={-1} onMouseDown={(event) => event.preventDefault()} onPointerDown={(event) => { if (event.pointerType === "touch") { event.preventDefault(); choose(option); } }} onClick={() => choose(option)} onMouseEnter={() => setActiveIndex(index)}
          className={`flex min-h-10 w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm ${activeIndex === index ? "bg-(--surface-soft) text-(--text-primary)" : "text-(--text-secondary) hover:bg-(--surface-elevated)"}`}>
          <span>{option.label}</span>{value === option.value && <Check aria-hidden="true" className="size-4 text-(--brand-primary)" />}
        </button>
      </li>)}
      {canUseCustom && <li id={`${listId}-option-${filtered.length}`} role="option" aria-selected={false}>
        <button type="button" tabIndex={-1} onMouseDown={(event) => event.preventDefault()} onPointerDown={(event) => { if (event.pointerType === "touch") { event.preventDefault(); chooseCustom(); } }} onClick={chooseCustom} onMouseEnter={() => setActiveIndex(filtered.length)}
          className={`min-h-10 w-full rounded-lg px-3 py-2 text-left text-sm ${activeIndex === filtered.length ? "bg-(--surface-soft) text-(--text-primary)" : "text-(--text-secondary) hover:bg-(--surface-elevated)"}`}>
          {customLabel?.(query) ?? `Use ${query} as custom location`}
        </button>
      </li>}
      {!rowCount && <li className="px-3 py-2 text-sm text-(--text-muted)">No matching suggestions.{allowCustom ? " Keep typing to use a custom location." : ""}</li>}
    </ul>}
  </div>;
}
