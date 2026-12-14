import { UI_ICONS, type IconName } from "./ui-icons";

export type { IconName };

/** UI icon từ thesvg.org (CC BY 4.0), tô bằng currentColor. Nội dung SVG là file tĩnh trong repo. */
export function Icon({ name, size = 18, className, label }: { name: IconName; size?: number; className?: string; label?: string }) {
  return (
    <svg
      width={size} height={size} viewBox="0 0 24 24" overflow="visible" className={className}
      role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}
      dangerouslySetInnerHTML={{ __html: UI_ICONS[name] }}
    />
  );
}
