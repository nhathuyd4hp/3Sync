"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";

type Opts = { title: string; message: ReactNode; confirmLabel: string };

/** Hộp xác nhận tự vẽ (thay window.confirm). `await confirm({...})` → true khi bấm nút xác nhận. */
export function useConfirm() {
  const ref = useRef<HTMLDialogElement>(null);
  const resolver = useRef<((ok: boolean) => void) | null>(null);
  const [opts, setOpts] = useState<Opts | null>(null);

  useEffect(() => { if (opts && !ref.current?.open) ref.current?.showModal(); }, [opts]);

  const confirm = (o: Opts) => new Promise<boolean>((resolve) => { resolver.current = resolve; setOpts(o); });
  const close = (ok: boolean) => {
    resolver.current?.(ok);
    resolver.current = null;
    ref.current?.close();
    setOpts(null);
  };

  const dialog = opts && (
    <dialog ref={ref} aria-labelledby="confirm-title"
      onCancel={(e) => { e.preventDefault(); close(false); }}
      onClick={(e) => { if (e.target === e.currentTarget) close(false); }}
      className="glass m-auto w-[min(420px,calc(100vw-2rem))] p-0 text-ink backdrop:bg-[rgb(16_24_40/0.35)] backdrop:backdrop-blur-[2px]">
      <div className="flex flex-col gap-4 p-5">
        <div className="flex flex-col gap-1.5">
          <h2 id="confirm-title" className="text-base font-semibold">{opts.title}</h2>
          <div className="text-[13px] leading-relaxed text-muted">{opts.message}</div>
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-secondary" onClick={() => close(false)} autoFocus>Huỷ</button>
          <button type="button" className="btn btn-destroy" onClick={() => close(true)}>{opts.confirmLabel}</button>
        </div>
      </div>
    </dialog>
  );

  return [confirm, dialog] as const;
}
