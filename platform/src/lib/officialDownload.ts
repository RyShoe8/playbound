// Match the launcher's browser-only official download overrides.
export function validPlatformDownload(value: string, platform: string): boolean {
  try {
    if (!/^https:\/\/[^\s\\]+$/i.test(value)) return false;
    const url = new URL(value);
    if (url.username || url.password) return false;
    if (platform !== "windows" && /\.(exe|msi)$/i.test(url.pathname)) return false;
    if (platform !== "macos" && /\.(dmg|pkg)$/i.test(url.pathname)) return false;
    return true;
  } catch {
    return false;
  }
}
