// Only launch metadata belongs in cacheable catalog and edition responses.
// The launcher exchanges this endpoint for a signed URL after account checks.
export function privateRecipe<T extends { exeHint?: string | null }>(
  recipe: T,
  origin: string,
  slug: string,
  edition = "base",
) {
  const url = new URL("/api/multi-pass/download", origin);
  url.searchParams.set("game", slug);
  url.searchParams.set("edition", edition);
  const replacements = {
    kind: "direct-zip" as const,
    url: url.href,
    urlMac: undefined,
    urlMacX64: undefined,
    urlWinArm64: undefined,
    urlLinux: undefined,
    urlLinuxArm64: undefined,
    repo: undefined,
    steamAppId: undefined,
    overlayUrl: undefined,
    overlayBrowseUrl: undefined,
    addons: undefined,
    mirrors: undefined,
  };
  return { ...(recipe as Omit<T, keyof typeof replacements>), ...replacements };
}
