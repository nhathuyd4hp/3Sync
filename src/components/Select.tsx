"use client";
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Icon } from "./icons/Icon";

export type SelectOption = { value: string; label: ReactNode };

/** Dropdown tự vẽ (không dùng <select> của trình duyệt): listbox ARIA, điều khiển được bằng bàn phím. */
export function Select({ value, onChange, options, labelledBy, describedBy, invalid }: {
  value: string; onChange: (v: string) => void; options: SelectOption[];
  labelledBy?: string; describedBy?: string; invalid?: boolean;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const selected = options.find((o) => o.value === value);

  useEffect(() => {
    if (!open) return;
    list.current?.focus();
    const away = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  useEffect(() => {
    if (open) list.current?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  const show = () => { setActive(Math.max(0, options.findIndex((o) => o.value === value))); setOpen(true); };
  const pick = (i: number) => { onChange(options[i].value); setOpen(false); btn.current?.focus(); };

  const onListKey = (e: KeyboardEvent) => {
    const last = options.length - 1;
    const move: Record<string, number> = { ArrowDown: Math.min(active + 1, last), ArrowUp: Math.max(active - 1, 0), Home: 0, End: last };
    if (e.key in move) { e.preventDefault(); setActive(move[e.key]); }
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(active); }
    else if (e.key === "Escape") { e.preventDefault(); setOpen(false); btn.current?.focus(); }
    else if (e.key === "Tab") setOpen(false);
  };

  return (
    <div ref={root} className="relative">
      <button ref={btn} type="button" className={`field flex items-center gap-2 text-left ${invalid ? "shadow-[inset_0_0_0_1px_var(--color-danger)]" : ""}`} aria-haspopup="listbox" aria-expanded={open}
        aria-controls={`${id}-list`} aria-labelledby={labelledBy ? `${labelledBy} ${id}-value` : undefined}
        aria-describedby={describedBy}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={(e) => { if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); show(); } }}>
        <span id={`${id}-value`} className="flex min-w-0 flex-1 items-center gap-2">{selected?.label ?? <span className="text-[#98a2b3]">Chọn…</span>}</span>
        <Icon name="chevron-right" size={14} className={`shrink-0 text-muted transition-transform ${open ? "-rotate-90" : "rotate-90"}`} />
      </button>
      {open && (
        <ul ref={list} id={`${id}-list`} role="listbox" tabIndex={-1} aria-labelledby={labelledBy} onKeyDown={onListKey}
          aria-activedescendant={`${id}-o${active}`}
          className="glass absolute inset-x-0 top-[calc(100%+6px)] z-40 flex max-h-64 flex-col gap-0.5 overflow-y-auto rounded-xl bg-white/95 p-1 outline-none">
          {options.map((o, i) => (
            <li key={o.value} id={`${id}-o${i}`} data-i={i} role="option" aria-selected={o.value === value}
              onPointerMove={() => setActive(i)} onClick={() => pick(i)}
              className={`flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-[13px] ${i === active ? "bg-primary-soft/80" : ""}`}>
              <span className="flex min-w-0 flex-1 items-center gap-2">{o.label}</span>
              {o.value === value && <Icon name="circle-check" size={14} className="shrink-0 text-primary" />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
