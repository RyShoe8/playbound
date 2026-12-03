import { resolveModdbOnHost } from "@/lib/gameHost/client";

/** Refresh expiring ModDB CDN links from the curated file page, never a search result. */
export function isModdbArchiveSource(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && /(^|\.)(moddb|dbolical)\.com$/i.test(url.hostname);
  } catch { return false; }
}

export async function resolveModdbArchiveSource(page: string, filename: string, request?: typeof fetch): Promise<string> {
  const url = new URL(page);
  if (url.protocol !== "https:" || !/^(www\.)?moddb\.com$/i.test(url.hostname) ||
      !/^\/(games|mods|addons|engines)\/[^/]+\/downloads\/[^/]+\/?$/.test(url.pathname)) {
    throw new Error("This ModDB download link has expired. A permanent ModDB file page or a freshly staged package is required to archive it.");
  }
  // Chromium networking matches the working launcher resolver. Node fetch is
  // rejected by ModDB even when the permanent file page is healthy.
  if (!request) {
    const result = await resolveModdbOnHost(page, filename);
    const target = new URL(result.url);
    if (result.filename !== filename || !isModdbArchiveSource(result.url) ||
        decodeURIComponent(target.pathname.split("/").pop() || "") !== filename) {
      throw new Error("ModDB returned an unexpected archive host or filename");
    }
    return result.url;
  }
  const readPage = async (target: string) => {
    const response = await request(target, {
      headers: { "user-agent": "Mozilla/5.0 PlayBound" }, signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) throw new Error(`ModDB refused a fresh archive download link (HTTP ${response.status}). Upload the exact package through the game editor to archive it.`);
    return response.text();
  };
  const html = await readPage(page);
  const actual = html.match(/<h5>\s*Filename\s*<\/h5>\s*<span class="summary">([^<]+)<\/span>/i)?.[1]?.trim();
  if (actual !== filename) throw new Error("ModDB file no longer matches this archive artifact; refusing to copy a different package.");
  const id = html.match(/\/downloads\/start\/(\d+)/)?.[1];
  if (!id) throw new Error("ModDB file page has no download link");
  const start = `https://www.moddb.com/downloads/start/${id}`;
  const mirrors = await readPage(start);
  const path = mirrors.match(/href="(\/downloads\/mirror\/\d+\/\d+\/[A-Za-z0-9]+)"/i)?.[1];
  if (!path || !path.startsWith(`/downloads/mirror/${id}/`)) throw new Error("ModDB did not provide a mirror for this exact file");
  const response = await request(new URL(path, start).href, {
    redirect: "manual", headers: { "user-agent": "Mozilla/5.0 PlayBound", referer: start },
    signal: AbortSignal.timeout(20_000),
  });
  const location = response.headers.get("location");
  if (response.status < 300 || response.status >= 400 || !location) throw new Error(`ModDB mirror did not provide a fresh download (HTTP ${response.status})`);
  const result = new URL(location, start);
  if (!isModdbArchiveSource(result.href) || decodeURIComponent(result.pathname.split("/").pop() || "") !== filename) {
    throw new Error("ModDB returned an unexpected archive host or filename");
  }
  return result.href;
}
