"use client";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Icon } from "./icons/Icon";

/** Ô nhập có gợi ý tự vẽ: gõ để lọc, ↑/↓ + Enter để chọn; vẫn cho gõ giá trị ngoài danh sách. */
export function Combobox({ id, value, onChange, options, placeholder, describedBy, invalid, empty }: {
  id: string; value: string; onChange: (v: string) => void; options: string[];
  placeholder?: string; describedBy?: string; invalid?: boolean; empty?: string;
}) {
  const uid = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const q = value.trim().toLowerCase();
  // giá trị đang khớp đúng một bucket → vẫn hiện cả danh sách để đổi
  const shown = !q || options.includes(value) ? options : options.filter((o) => o.toLowerCase().includes(q));

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);
  useEffect(() => {
    if (open && active >= 0) list.current?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  const pick = (v: string) => { onChange(v); setOpen(false); setActive(-1); };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) { setOpen(true); setActive(Math.max(0, shown.indexOf(value))); return; }
      const d = e.key === "ArrowDown" ? 1 : -1;
      setActive((a) => Math.min(shown.length - 1, Math.max(0, a + d)));
    } else if (e.key === "Enter" && open && shown[active] !== undefined) { e.preventDefault(); pick(shown[active]); }
    else if (e.key === "Escape" && open) { e.preventDefault(); setOpen(false); }
    else if (e.key === "Tab") setOpen(false);
  };

  return (
    <div ref={root} className="relative">
      <input id={id} value={value} placeholder={placeholder} autoComplete="off" spellCheck={false}
        role="combobox" aria-expanded={open} aria-controls={`${uid}-list`} aria-autocomplete="list"
        aria-activedescendant={open && active >= 0 ? `${uid}-o${active}` : undefined}
        aria-describedby={describedBy} aria-invalid={invalid || undefined}
        onChange={(e) => { onChange(e.target.value); setOpen(true); setActive(-1); }}
        onClick={() => setOpen(true)} onKeyDown={onKey}
        className="field pr-9 font-mono" />
      <Icon name="chevron-right" size={14} className={`pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-muted transition-transform ${open ? "-rotate-90" : "rotate-90"}`} />
      {open && (shown.length > 0 || empty) && (
        <ul id={`${uid}-list`} ref={list} role="listbox" onMouseDown={(e) => e.preventDefault()}
          className="glass absolute inset-x-0 top-[calc(100%+6px)] z-40 flex max-h-64 flex-col gap-0.5 overflow-y-auto rounded-xl bg-white/95 p-1">
          {shown.length === 0 && <li className="px-2.5 py-2 text-[13px] font-normal text-muted">{empty}</li>}
          {shown.map((o, i) => (
            <li key={o} id={`${uid}-o${i}`} data-i={i} role="option" aria-selected={o === value}
              onPointerMove={() => setActive(i)} onClick={() => pick(o)}
              className={`flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 font-mono text-[13px] font-normal text-ink ${i === active ? "bg-primary-soft/80" : ""}`}>
              <Icon name="database" size={14} className="shrink-0 text-muted" />
              <span className="min-w-0 flex-1 truncate">{o}</span>
              {o === value && <Icon name="circle-check" size={14} className="shrink-0 text-primary" />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
