export type LauncherOs = "windows" | "macos" | "linux";

const BLOB_BASE = "https://mt8u2b96lweefbpb.public.blob.vercel-storage.com/launcher";

const DEFAULT_ADMIN_LAUNCHER_DOWNLOAD_URL = `${BLOB_BASE}/PlayBound-Launcher-Setup-Admin.exe`;

/** Server-safe UA parser (also used by client detectLauncherOs). */
export function detectLauncherOsFromUa(ua: string | null | undefined): LauncherOs {
  const raw = ua || "";
  if (/Mac OS X|Macintosh/i.test(raw)) return "macos";
  // Android UA also contains "Linux" — never treat phones as desktop Linux.
  if (/Linux/i.test(raw) && !/Android/i.test(raw)) return "linux";
  return "windows";
}

/**
 * Unsigned admin-channel Windows Setup (from `npm run dist:dev` + upload:launcher).
 * Stable Blob alias overwritten on each unsigned upload.
 */
export function getAdminLauncherDownloadUrl(): string {
  return (
    process.env.NEXT_PUBLIC_LAUNCHER_ADMIN_DOWNLOAD_URL?.trim() ||
    DEFAULT_ADMIN_LAUNCHER_DOWNLOAD_URL
  );
}

export function launcherOsLabel(os: LauncherOs): string {
  if (os === "macos") return "macOS";
  if (os === "linux") return "Linux";
  return "Windows";
}

export function launcherDownloadUrlForOs(os: LauncherOs): string {
  return os === "windows" ? "/api/launcher/download" : `/api/launcher/download?os=${os}`;
}
