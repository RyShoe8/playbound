import { NAV_ICONS, type NavIconName } from "./navIcons";

/** One icon from the shared left-nav set (see navIcons.ts). */
export function NavIcon({ name, size = 18, className }: { name: NavIconName; size?: number; className?: string }) {
  return (
    <svg
      className={className}
      data-nav-icon={name}
      width={size}
      height={size}
      viewBox="0 0 256 256"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
      dangerouslySetInnerHTML={{ __html: NAV_ICONS[name] }}
    />
  );
}
