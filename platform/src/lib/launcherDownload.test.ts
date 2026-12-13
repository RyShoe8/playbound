import { describe, expect, it } from "vitest";
import {
  detectLauncherOsFromUa,
  launcherDownloadUrlForOs,
} from "@/lib/launcherDownload";

const LINUX_UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
const MAC_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15";
const WINDOWS_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
const ANDROID_UA =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";

describe("detectLauncherOsFromUa", () => {
  it("detects desktop Linux", () => {
    expect(detectLauncherOsFromUa(LINUX_UA)).toBe("linux");
  });

  it("detects macOS", () => {
    expect(detectLauncherOsFromUa(MAC_UA)).toBe("macos");
  });

  it("detects Windows", () => {
    expect(detectLauncherOsFromUa(WINDOWS_UA)).toBe("windows");
  });

  it("does not treat Android as desktop Linux", () => {
    expect(detectLauncherOsFromUa(ANDROID_UA)).toBe("windows");
  });
});

describe("launcherDownloadUrlForOs", () => {
  it.each(["linux", "macos", "windows"] as const)("uses the first-party download route for %s", os => {
    const url = new URL(launcherDownloadUrlForOs(os), "https://playbound.club");
    expect(url.pathname).toBe("/api/launcher/download");
    expect(url.searchParams.get("os") || "windows").toBe(os);
  });
});
