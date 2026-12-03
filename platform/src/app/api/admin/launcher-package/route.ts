import { revalidateCatalog } from "@/lib/revalidateCatalog";
import { NextResponse } from "next/server";
import { del } from "@vercel/blob";
import { z } from "zod";
import dbConnect from "@/lib/db";
import CatalogGame from "@/lib/models/CatalogGame";
import EditionModel from "@/lib/models/Edition";
import { editions as seedEditions } from "@/lib/data/editions";
import { archiveArtifactToS3OnHost, s3ArchiveStatusOnHost, deleteArchivedArtifactOnHost, listS3ArchiveJobsOnHost } from "@/lib/gameHost/client";
import { requireAdminSession, requireAdminViewSession } from "@/lib/requireAdmin";
import { registerVerifiedUploadedPackage } from "@/lib/mirrors/uploadedPackages";
import { launcherPackageKind } from "@/lib/mirrors/launcherPackageKind";
import Artifact from "@/lib/models/Artifact";

const payload = z.object({
  gameSlug: z.string().trim().regex(/^[a-z0-9][a-z0-9-]{0,119}$/),
  editionSlug: z.string().trim().regex(/^[a-z0-9][a-z0-9-]{0,119}$/).optional(),
  sourceUrl: z.string().url().refine((value) => new URL(value).protocol === "https:", "Package URL must use HTTPS"),
  fileName: z.string().trim().regex(/^.+\.(zip|7z|exe|msi)$/i, "Upload a ZIP, 7z, EXE, or MSI file").max(180),
  sizeBytes: z.number().int().positive().max(20 * 1024 * 1024 * 1024),
  relativePath: z.string().trim().min(1).max(400).optional(),
});

function safePart(value: string) {
  return value.replace(/[^a-z0-9._-]/gi, "-").replace(/-+/g, "-");
}

function packagePrefix(input: z.infer<typeof payload>) {
  const target = input.editionSlug
    ? `editions/${safePart(input.gameSlug)}/${safePart(input.editionSlug)}`
    : `games/${safePart(input.gameSlug)}`;
  return `launcher-packages/${target}/`;
}

function expectedPath(input: z.infer<typeof payload>) {
  const target = packagePrefix(input);
  const name = `${Date.now()}-${safePart(input.fileName)}`;
  return `${target}${name}`;
}

function mirrorUrl(relativePath: string) {
  return `https://mirror.playbound.club/${relativePath.split("/").map(encodeURIComponent).join("/")}`;
}

async function materializeExactSeed(gameSlug: string, editionSlug: string) {
  const seed = seedEditions.find((item) => item.gameSlug === gameSlug && item.slug === editionSlug);
  if (!seed) return null;
  const game = await CatalogGame.findOne({ slug: gameSlug }).select("_id").lean();
  if (!game) return null;
  await EditionModel.updateOne(
    { gameSlug, slug: editionSlug },
    { $setOnInsert: { ...seed, gameId: game._id } },
    { upsert: true }
  );
  return EditionModel.findOne({ gameSlug, slug: editionSlug }).select("_id").lean();
}

/** Queue a package copy, or finalize its URL after archive verification.
 * Finalization uses only narrowly-scoped $set paths; it never submits an
 * editor form or replaces a game/edition document. */
export async function POST(req: Request) {
  const { error } = await requireAdminSession();
  if (error) return error;
  try {
    const raw = await req.json();
    const action = raw?.action === "finalize" ? "finalize" : "queue";
    const input = payload.parse(raw);
    const relativePath = action === "queue" ? expectedPath(input) : input.relativePath;
    if (!relativePath || !relativePath.startsWith(packagePrefix(input))) {
      return NextResponse.json({ error: "Invalid package path" }, { status: 400 });
    }
    const kind = launcherPackageKind(input.fileName);
    if (!kind) return NextResponse.json({ error: "Unsupported installer file" }, { status: 400 });
    // mirror.playbound.club serves the private S3 archive (Cloudflare Worker,
    // platform/workers/game-mirror), so packages are archived only there.

    if (action === "queue") {
      const queued = await archiveArtifactToS3OnHost({
        url: input.sourceUrl,
        relativePath,
        sizeBytes: input.sizeBytes,
      });
      if (!queued.success) return NextResponse.json({ error: queued.message || "Package archive failed" }, { status: 502 });
      return NextResponse.json({ relativePath, status: "uploading" });
    }

    const archive = await s3ArchiveStatusOnHost(relativePath);
    if (!archive) {
      return NextResponse.json({ error: "Game host temporarily unreachable", status: "unavailable" }, { status: 502 });
    }
    if ("message" in archive && archive.message) {
      return NextResponse.json(
        { error: archive.message, status: "failed" },
        { status: archive.status === "missing" ? 404 : 500 }
      );
    }
    if ("error" in archive && archive.error) {
      return NextResponse.json({ error: archive.error, status: "failed" }, { status: 502 });
    }
    if (archive.status === "missing") {
      return NextResponse.json(
        { error: "Package archive job not found or transfer failed", status: "missing" },
        { status: 404 }
      );
    }
    if (archive.status !== "verified") {
      return NextResponse.json(
        {
          status: archive.status,
          bytesReceived: archive.bytesReceived ?? 0,
          sizeBytes: archive.sizeBytes || input.sizeBytes,
        },
        { status: 202 }
      );
    }

    await dbConnect();
    const url = mirrorUrl(relativePath);
    let version = "unknown";
    if (input.editionSlug) {
      let edition = await EditionModel.findOne({ gameSlug: input.gameSlug, slug: input.editionSlug })
        .select("_id installConfig version")
        .lean();
      if (!edition) edition = await materializeExactSeed(input.gameSlug, input.editionSlug);
      if (!edition) return NextResponse.json({ error: "Edition not found" }, { status: 404 });
      version = edition.version || "unknown";
      // Older/watchlist records can explicitly store installConfig as null.
      // Dotted $set paths cannot create children below null, so replace this
      // one config object while preserving any other installer methods.
      const installConfig =
        edition.installConfig && typeof edition.installConfig === "object"
          ? edition.installConfig
          : {};
      const result = await EditionModel.updateOne(
        { _id: edition._id },
        { $set: {
          installMethod: "playbound_installer",
          installConfig: {
            ...installConfig,
            playbound_installer: {
              ...(installConfig.playbound_installer || {}),
              kind,
              url,
              fileName: input.fileName,
            },
          },
        } }
      );
      if (!result.matchedCount) return NextResponse.json({ error: "Edition not found" }, { status: 404 });
    } else {
      const game = await CatalogGame.findOne({ slug: input.gameSlug })
        .select("_id launcherInstall")
        .lean();
      if (!game) return NextResponse.json({ error: "Game not found" }, { status: 404 });
      version = game.launcherInstall?.versionLabel || "unknown";
      // Watchlist imports commonly have launcherInstall: null. Merge at the
      // object boundary instead of setting children beneath that null value.
      const launcherInstall =
        game.launcherInstall && typeof game.launcherInstall === "object"
          ? game.launcherInstall
          : {};
      const result = await CatalogGame.updateOne(
        { _id: game._id },
        { $set: {
          launcherInstall: {
            ...launcherInstall,
            enabled: true,
            kind,
            url,
            fileName: input.fileName,
          },
          adminUpdatedAt: new Date(),
        } }
      );
      if (!result.matchedCount) return NextResponse.json({ error: "Game not found" }, { status: 404 });
    }
    await registerVerifiedUploadedPackage({
      gameSlug: input.gameSlug, editionSlug: input.editionSlug, version,
      filename: input.fileName, relativePath, sizeBytes: archive.sizeBytes || input.sizeBytes,
      sha256: "sha256" in archive ? archive.sha256 : undefined,
      storage: "s3",
    });
    if (process.env.BLOB_READ_WRITE_TOKEN) {
      try {
        const staging = new URL(input.sourceUrl);
        if (staging.hostname.endsWith(".public.blob.vercel-storage.com") &&
            decodeURIComponent(staging.pathname).replace(/^\/+/, "").startsWith(packagePrefix(input))) {
          await del(input.sourceUrl);
        }
      } catch (error) {
        console.warn("Verified package staging cleanup failed:", error instanceof Error ? error.name : "unknown");
      }
    }
    revalidateCatalog([input.gameSlug]);
    return NextResponse.json({ status: "verified", url, kind, fileName: input.fileName });
  } catch (err) {
    console.error("Launcher package archive error:", err);
    return NextResponse.json({ error: err instanceof Error ? err.message : "Package upload failed" }, { status: 400 });
  }
}

export async function GET(req: Request) {
  const { error } = await requireAdminViewSession();
  if (error) return error;
  const params = new URL(req.url).searchParams;
  const gameSlug = params.get("gameSlug");
  if (gameSlug) {
    const editionSlug = params.get("editionSlug") || undefined;
    if (!/^[a-z0-9][a-z0-9-]{0,119}$/.test(gameSlug) || (editionSlug && !/^[a-z0-9][a-z0-9-]{0,119}$/.test(editionSlug))) {
      return NextResponse.json({error:"Invalid game or edition"},{status:400});
    }
    const prefix = `launcher-packages/${editionSlug ? `editions/${gameSlug}/${editionSlug}` : `games/${gameSlug}`}/`;
    const latest = (await listS3ArchiveJobsOnHost(prefix))[0];
    if (!latest) return NextResponse.json({pending:null});
    await dbConnect();
    if (await Artifact.exists({relativePath:latest.relativePath,s3ArchiveStatus:"verified"})) return NextResponse.json({pending:null});
    return NextResponse.json({pending:{ gameSlug,editionSlug, relativePath:latest.relativePath,
      fileName:latest.relativePath.split('/').at(-1)!.replace(/^\d+-/,''),sizeBytes:latest.sizeBytes,
      sourceUrl:mirrorUrl(latest.relativePath) }});
  }
  const relativePath = params.get("relativePath") || "";
  if (!relativePath.startsWith("launcher-packages/")) return NextResponse.json({ error: "Invalid package path" }, { status: 400 });
  const status = await s3ArchiveStatusOnHost(relativePath);
  return NextResponse.json(status || { status: "missing", message: "Game host is not configured" });
}

/**
 * Remove an uploaded launcher package from the VPS, and its artifact record.
 *
 * For packages that are no longer referenced by any recipe, such as one that
 * held third-party data PlayBound should not be hosting. Refuses anything that
 * a current game or edition recipe still points at.
 */
export async function DELETE(req: Request) {
  const { error } = await requireAdminSession();
  if (error) return error;
  const relativePath = new URL(req.url).searchParams.get("relativePath") || "";
  const valid = /^launcher-packages\/(?:games\/[a-z0-9][a-z0-9-]*|editions\/[a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9-]*)\/[A-Za-z0-9._-]+\.(?:zip|7z|exe|msi)$/.test(relativePath);
  if (!valid) return NextResponse.json({ error: "Invalid package path" }, { status: 400 });

  await dbConnect();
  const mirrorUrl = `https://mirror.playbound.club/${relativePath.split("/").map(encodeURIComponent).join("/")}`;
  const [gameUse, editionUse] = await Promise.all([
    CatalogGame.findOne({ "launcherInstall.url": mirrorUrl }).select("slug").lean(),
    // A tombstone left by deleting a seed edition keeps its old config but installs nothing.
    EditionModel.findOne({ "installConfig.playbound_installer.url": mirrorUrl, suppressesSeed: { $ne: true } })
      .select("gameSlug slug status visibility")
      .lean(),
  ]);
  if (gameUse || editionUse) {
    const where = gameUse
      ? `game ${(gameUse as { slug?: string }).slug}`
      : `edition ${(editionUse as { gameSlug?: string; slug?: string }).gameSlug}/${(editionUse as { slug?: string }).slug}`;
    return NextResponse.json({ error: `${where} still installs from this package` }, { status: 409 });
  }

  const result = await deleteArchivedArtifactOnHost(relativePath);
  if (!result.success) return NextResponse.json({ error: result.message || "Could not delete the package" }, { status: 502 });
  const removed = await Artifact.deleteOne({ relativePath });
  return NextResponse.json({ success: true, relativePath, artifactRemoved: removed.deletedCount > 0 });
}
