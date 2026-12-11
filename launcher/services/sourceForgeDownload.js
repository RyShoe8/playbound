"use strict";

function isSourceForgeUrl(value) {
  try { const u = new URL(value); return u.protocol === "https:" && !u.username && !u.password && !u.port && (u.hostname === "sourceforge.net" || u.hostname.endsWith(".sourceforge.net")); }
  catch { return false; }
}

function sourceForgeFilePath(value) {
  const u = new URL(value);
  if (u.pathname.startsWith("/project/")) return u.pathname;
  const match = u.pathname.match(/^\/projects\/([^/]+)\/files\/(.+)\/download$/);
  return match ? `/project/${match[1]}/${match[2]}` : null;
}

async function sourceForgeRedirect(response, current) {
  if (!isSourceForgeUrl(current)) return null;
  const type = response.headers.get("content-type") || "";
  if (!/text\/html|application\/xhtml/i.test(type)) return null;
  const reader = response.body.getReader();
  const chunks = []; let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 256 * 1024) throw new Error("SourceForge download page exceeded the size limit");
      chunks.push(Buffer.from(value));
    }
  } finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
  const html = Buffer.concat(chunks).toString("utf8");
  for (const tag of html.match(/<meta\b[^>]*>/gi) || []) {
    if (!/http-equiv\s*=\s*["']refresh["']/i.test(tag)) continue;
    const content = tag.match(/content\s*=\s*(["'])(.*?)\1/i)?.[2];
    const raw = content?.match(/^\s*\d+\s*;\s*url=(.+)$/i)?.[1]?.replace(/&amp;/g, "&");
    if (!raw) continue;
    const next = new URL(raw, current);
    if (!isSourceForgeUrl(next.href) || !(next.hostname === "downloads.sourceforge.net" || next.hostname.endsWith(".dl.sourceforge.net"))) throw new Error("SourceForge redirect did not target an official download mirror");
    const wanted = sourceForgeFilePath(current);
    if (!wanted || next.pathname !== wanted) throw new Error("SourceForge redirect changed the requested file");
    return next.href;
  }
  throw new Error("SourceForge did not supply a download redirect");
}
module.exports = { sourceForgeRedirect };
