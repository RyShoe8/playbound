import type { LauncherOs } from "./launcherDownload";

export const publicFeeds = { "latest.yml": "windows", "latest-mac.yml": "macos", "latest-linux.yml": "linux" } as const;
const filePatterns = {
  windows: /^PlayBound-Setup-(\d+\.\d+\.\d+)\.exe$/,
  macos: /^PlayBound-macOS-(\d+\.\d+\.\d+)\.dmg$/,
  linux: /^PlayBound-Linux-(\d+\.\d+\.\d+)\.AppImage$/,
};

export function installerIdentity(filename: string) {
  for (const os of Object.keys(filePatterns) as LauncherOs[]) {
    const match = filePatterns[os].exec(filename);
    if (match) return { os, version: match[1], artifactId: `playbound-launcher-${os}-${match[1]}` };
  }
  return null;
}

