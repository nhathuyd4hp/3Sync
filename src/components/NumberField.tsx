"use client";

/** Ô số tự vẽ: không dùng spinner/validation của <input type="number">; server vẫn kiểm tra giới hạn. */
export function NumberField({ id, value, onChange, min, max, step = 1, describedBy, invalid, suffix }: {
  id: string; value: string; onChange: (v: string) => void; min: number; max: number; step?: number;
  describedBy?: string; invalid?: boolean; suffix?: string;
}) {
  const n = Number(value);
  const bump = (d: number) => {
    const base = Number.isFinite(n) ? n : min;
    onChange(String(Math.min(max, Math.max(min, Math.round((base + d) * 10) / 10))));
  };
  const stepBtn = "flex w-9 shrink-0 items-center justify-center text-base text-ink-2 hover:bg-white disabled:opacity-40";
  return (
    <div className="field flex items-stretch overflow-hidden p-0 focus-within:bg-white focus-within:shadow-[inset_0_0_0_1px_var(--color-primary),0_0_0_3px_rgb(21_94_239/0.15)]">
      <button type="button" tabIndex={-1} aria-hidden className={`${stepBtn} border-r border-line`} disabled={n <= min} onClick={() => bump(-step)}>−</button>
      <input id={id} inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value.replace(/[^\d.]/g, ""))}
        onKeyDown={(e) => { if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); bump(e.key === "ArrowUp" ? step : -step); } }}
        role="spinbutton" aria-valuemin={min} aria-valuemax={max} aria-valuenow={Number.isFinite(n) ? n : undefined}
        aria-describedby={describedBy} aria-invalid={invalid || undefined}
        className="min-w-0 flex-1 bg-transparent text-center font-mono outline-none" />
      {suffix && <span className="flex items-center pr-2 text-muted">{suffix}</span>}
      <button type="button" tabIndex={-1} aria-hidden className={`${stepBtn} border-l border-line`} disabled={n >= max} onClick={() => bump(step)}>+</button>
    </div>
  );
}
