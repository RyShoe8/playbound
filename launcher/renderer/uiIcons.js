/**
 * Every icon in the launcher, in the same illustrated style as the menu.
 *
 * Use uiIcon() instead of an emoji or a hand-written <svg>. Menu names (games,
 * servers, friends...) work too and return the menu's own artwork. New artwork
 * goes in iconArt.js and its web copy, platform/src/components/icons/art.ts.
 */
import * as ART from "./iconArt.js";
import { NAV_ICONS } from "./navIcons.js";

/** `size` is only a default: any CSS width or height on the icon wins. */
export function uiIcon(name, className = "", size = "1.25em") {
  const own = Object.hasOwn(ART, name);
  if (!own && !Object.hasOwn(NAV_ICONS, name)) throw new Error(`Unknown icon: ${name}`);
  const body = own
    ? `<g stroke="#101b32" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ART[name]}</g>`
    : NAV_ICONS[name];
  const box = own ? 32 : 256;
  return `<svg class="${`ui-icon ${className}`.trim()}" data-icon="${name}" width="${size}" height="${size}" viewBox="0 0 ${box} ${box}" fill="none" aria-hidden="true" focusable="false">${body}</svg>`;
}
