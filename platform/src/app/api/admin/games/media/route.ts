import { collectMedia } from "@/lib/artwork/collect";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  fetchGithubReadmeMedia,
  fetchSteamStoreMedia,
  fetchWebsiteMedia,
  inferSteamAppId,
} from "@/lib/fetchGameMedia";
import { fetchEpicStoreMedia, parseEpicProductSlug } from "@/lib/epicStore";
import { requireAdminSession } from "@/lib/requireAdmin";

export const maxDuration = 120;

const schema = z.object({
  url: z.string().trim().url().max(500).optional().nullable(),
  steamAppId: z
    .string()
    .trim()
    .regex(/^\d+$/)
    .max(20)
    .optional()
    .nullable(),
  githubRepo: z
    .string()
    .trim()
    .regex(/^[\w.-]+\/[\w.-]+$/)
    .max(120)
    .optional()
    .nullable(),
  slug: z.string().trim().max(80).optional().nullable(),
  coverImage: z.string().trim().max(500).optional().nullable(),
  screenshots: z.array(z.string().trim().max(500)).max(30).optional().nullable(),
});

export async function POST(req: Request) {
  try {
    const { error } = await requireAdminSession();
    if (error) return error;

    const body = schema.parse(await req.json());
    const steamAppId = inferSteamAppId({
      steamAppId: body.steamAppId,
      website: body.url,
      coverImage: body.coverImage,
      screenshots: body.screenshots ?? undefined,
    });
    const url = body.url?.trim() || null;
    const githubRepo = body.githubRepo?.trim() || null;

    if (!steamAppId && !url && !githubRepo) {
      return NextResponse.json(
        { error: "Provide a website URL, Steam app id, GitHub repo, or media URLs that contain a Steam id" },
        { status: 400 }
      );
    }

    const epicSlug = url ? parseEpicProductSlug(url) : null;
    const bundle = await collectMedia(
      steamAppId ? { key: "steam:" + steamAppId, load: () => fetchSteamStoreMedia(steamAppId) } : undefined,
      epicSlug ? { key: "epic:" + epicSlug, load: () => fetchEpicStoreMedia(epicSlug) }
        : url && !(githubRepo && url.startsWith("https://github.com/")) ?
          { key: "site:" + url, load: () => fetchWebsiteMedia(url) } : undefined,
      githubRepo ? { key: "repo:" + githubRepo, load: () => fetchGithubReadmeMedia(githubRepo) } : undefined,
    );

    if (!bundle.coverImage && bundle.screenshots.length === 0 && bundle.videos.length === 0) {
      return NextResponse.json({
        error: "No new media found from website",
        coverImage: null,
        screenshots: [],
        videos: [],
        steamAppId,
        stats: { fetched: 0, rehosted: 0, keptRemote: 0 },
      }, { status: 502 });
    }

    // Keep store and publisher originals linked. Refresh is a read-only preview.
    const keptRemote = Number(!!bundle.coverImage) + bundle.screenshots.length;
    return NextResponse.json({
      ...bundle,
      images: bundle.screenshots,
      steamAppId,
      rehosted: false,
      stats: { fetched: keptRemote + bundle.videos.length, rehosted: 0, keptRemote },
    });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: err.issues[0]?.message ?? "Invalid request" }, { status: 400 });
    }
    const message = err instanceof Error ? err.message : "Media fetch failed";
    console.error("Media fetch error:", err);
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
