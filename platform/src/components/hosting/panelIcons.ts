import { archive, bot, clock, map, monitor, monitorPlay, party, play, shieldCheck, sliders, terminal, user, zap } from "@/components/icons/art";
import { NAV_ICONS } from "@/components/shell/navIcons";

const ART = { archive, bot, clock, map, monitor, monitorPlay, party, play, shieldCheck, sliders, terminal, user, zap } as Record<string, string>;

/** Icon markup for the pages shared with the launcher. Same output as its uiIcon(). */
export function panelIcon(name: string): string {
  const own = Object.hasOwn(ART, name);
  const body = own ? `<g stroke="#101b32" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ART[name]}</g>` : NAV_ICONS[name as keyof typeof NAV_ICONS];
  if (!body) throw new Error(`Unknown icon: ${name}`);
  const box = own ? 32 : 256;
  return `<svg viewBox="0 0 ${box} ${box}" fill="none" aria-hidden="true" focusable="false">${body}</svg>`;
}
