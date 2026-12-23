import { NAV_ICONS } from "@/components/shell/navIcons";
import * as art from "./art";
import { INK_GROUP } from "./index";

type ShareIconName = keyof typeof art | keyof typeof NAV_ICONS;

/**
 * An icon inside a share card (opengraph-image).
 *
 * The share card renderer cannot draw raw SVG markup, so the artwork goes in
 * as an image instead.
 */
export function ShareIcon({ name, size = 24 }: { name: ShareIconName; size?: number }) {
  const [box, body] =
    name in art
      ? [32, `${INK_GROUP}${art[name as keyof typeof art]}</g>`]
      : [256, NAV_ICONS[name as keyof typeof NAV_ICONS]];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size * 2}" height="${size * 2}" viewBox="0 0 ${box} ${box}" fill="none">${body}</svg>`;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={`data:image/svg+xml;utf8,${encodeURIComponent(svg)}`} width={size} height={size} alt={`${name} icon`} style={{ marginRight: 8 }} />
  );
}
