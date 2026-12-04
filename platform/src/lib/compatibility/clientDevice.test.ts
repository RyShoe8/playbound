import { describe, expect, it } from "vitest";
import { clientDeviceType } from "./clientDevice";
import { isGameCompatible } from "./compatibility";
import { shouldOfferLauncher } from "../mobilePlay";

describe("install capability uses the device OS", () => {
  it.each([
    ["Mozilla/5.0 (Windows NT 10.0; Win64; x64)", 0, "desktop"],
    ["Mozilla/5.0 (Windows NT 10.0; Win64; x64)", 10, "desktop"],
    ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 0, "macos"],
    ["Mozilla/5.0 (X11; Linux x86_64)", 0, "linux"],
  ])("keeps launcher installs on %s", (ua, touch, expected) => {
    const type = clientDeviceType(String(ua), Number(touch));
    expect(type).toBe(expected);
    expect(shouldOfferLauncher(type)).toBe(true);
    expect(isGameCompatible({ platforms: ["Windows", "macOS", "Linux"] }, type)).toBe(true);
  });

  it.each([
    ["Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile", "mobile"],
    ["Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X)", "tablet"],
    ["Mozilla/5.0 (Linux; Android 15; Pixel 9) Mobile", "mobile"],
    ["Mozilla/5.0 (Linux; Android 15; Pixel Tablet)", "tablet"],
    ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", "tablet"],
  ])("does not offer desktop installs on %s", (ua, expected) => {
    const type = clientDeviceType(ua, 5);
    expect(type).toBe(expected);
    expect(shouldOfferLauncher(type)).toBe(false);
  });
});
