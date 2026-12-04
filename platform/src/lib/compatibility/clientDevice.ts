import type { DeviceType } from "./compatibility";

/** Install capability follows the OS, not the width of a browser pane. */
export function clientDeviceType(ua: string, maxTouchPoints = 0): DeviceType {
  if (/iPad/i.test(ua) || (/Macintosh/i.test(ua) && maxTouchPoints > 1)) return "tablet";
  if (/iPhone|iPod/i.test(ua)) return "mobile";
  if (/Android/i.test(ua)) return /Mobile/i.test(ua) ? "mobile" : "tablet";
  if (/Windows Phone|Mobi/i.test(ua)) return "mobile";
  if (/Mac OS X|Macintosh/i.test(ua)) return "macos";
  if (/Linux/i.test(ua)) return "linux";
  return "desktop";
}
