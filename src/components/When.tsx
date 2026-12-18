"use client";
import { useSyncExternalStore } from "react";
import { formatWhen } from "@/lib/format";

const subscribe = () => () => {};

/** Thời điểm theo múi giờ của trình duyệt. Server không biết múi giờ client nên render rỗng, client điền sau khi hydrate. */
export function When({ value }: { value: Date | string | null | undefined }) {
  const iso = value ? new Date(value).toISOString() : null;
  const text = useSyncExternalStore(subscribe, () => formatWhen(iso), () => (iso ? "" : "—"));
  return <time dateTime={iso ?? undefined} suppressHydrationWarning>{text}</time>;
}
