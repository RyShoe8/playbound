import type { LauncherOs } from "./launcherDownload";

export const publicFeeds = { "latest.yml": "windows", "latest-mac.yml": "macos", "latest-linux.yml": "linux" } as const;
const filePatterns = {
  windows: /^PlayBound-Setup-(\d+\.\d+\.\d+)\.exe$/,
  macos: /^PlayBound-macOS-(\d+\.\d+\.\d+)\.dmg$/,
  linux: /^PlayBound-Linux-(\d+\.\d+\.\d+)\.AppImage$/,
};

export function installerIdentity(filename: string) {
  const zip = /^PlayBound-macOS-(\d+\.\d+\.\d+)\.zip$/.exec(filename);
  if (zip) return { os:"macos" as const, version:zip[1], artifactId:"playbound-launcher-macupdate-"+zip[1] };
  for (const os of Object.keys(filePatterns) as LauncherOs[]) {
    const match = filePatterns[os].exec(filename);
    if (match) return { os, version: match[1], artifactId: `playbound-launcher-${os}-${match[1]}` };
  }
  return null;
}

