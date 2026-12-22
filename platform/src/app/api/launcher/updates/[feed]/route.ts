import { NextResponse } from "next/server";
import { publicRelease, publicFeeds, unavailable } from "@/lib/launcherDownloadResolve";

export async function GET(_req: Request, { params }: { params: Promise<{ feed: string }> }) {
  const { feed } = await params;
  if (!Object.hasOwn(publicFeeds, feed)) {
    // Older admin clients also resolve the manifest's relative installer URL here.
    if (!/^(admin(?:-mac|-linux)?\.yml|PlayBound-(?:macOS-|Linux-|Setup-)[\w.-]+)$/.test(feed)) return new Response(null, { status: 404 });
    return NextResponse.redirect(`https://mt8u2b96lweefbpb.public.blob.vercel-storage.com/launcher/${feed}`, 307);
  }
  const row = await publicRelease(publicFeeds[feed as keyof typeof publicFeeds], undefined, true);
  if (!row) return unavailable();
  const url = "https://playbound.club/api/launcher/download/" + row.filename;
  const yaml = `version: ${row.version}
files:
  - url: ${url}
    sha512: ${row.sha512}
    size: ${row.sizeBytes}
path: ${row.filename}
sha512: ${row.sha512}
releaseDate: '${new Date(row.createdAt).toISOString()}'
`;
  return new Response(yaml, { headers: { "Content-Type": "text/yaml", "Cache-Control": "public, s-maxage=30" } });
}
