import { NextResponse } from "next/server";
import dbConnect from "@/lib/db";
import Artifact from "@/lib/models/Artifact";
import MirrorAttempt from "@/lib/models/MirrorAttempt";
import { getR2PresignedDownloadUrl, r2HotcacheConfigured } from "@/lib/mirrors/r2Client";
import { pickLatestLauncherArtifact } from "@/lib/mirrors/semver";
import { getAdminLauncherDownloadUrl, type LauncherOs } from "./launcherDownload";

import { installerIdentity } from "./launcherPublicFiles";
export { publicFeeds, installerIdentity } from "./launcherPublicFiles";

async function publishedArtifact(os: LauncherOs, filename?: string) {
  await dbConnect();
  const releases = await Artifact.find({
    artifactType: "launcher", publicLauncherRelease: true, r2Status: "cached",
    artifactId: filename ? installerIdentity(filename)?.artifactId : new RegExp(`^playbound-launcher-${os}-`),
    ...(filename ? { filename } : {}),
  }).select("artifactId filename relativePath version sha512 sizeBytes createdAt").lean();
  const release = pickLatestLauncherArtifact(releases.filter(row => installerIdentity(row.filename)?.artifactId === row.artifactId &&
    row.sha512 && row.sizeBytes > 0));
  return release;
}

export async function publicRelease(os: LauncherOs, filename?: string, forUpdater = false) {
  const release = await publishedArtifact(os,filename);
  if (!filename && forUpdater && os==="macos" && release) {
    // Use only the update paired with this exact release. The status UI
    // offers the DMG manually when the Mac build is unsigned.
    return (await publishedArtifact("macos",release.filename.replace(/\.dmg$/, ".zip"))) ?? release;
  }
  return release;
}

export function unavailable() {
  return NextResponse.json({ error: "Public launcher download temporarily unavailable" },
    { status: 503, headers: { "Retry-After": "60", "Cache-Control": "no-store" } });
}

export async function publicInstallerResponse(req: Request, os: LauncherOs, filename?: string) {
  if (!r2HotcacheConfigured()) return unavailable();
  const row = await publicRelease(os, filename);
  if (!row) return filename ? new NextResponse(null, { status: 404 }) : unavailable();
  if (!filename) return NextResponse.redirect(new URL("/api/launcher/download/" + row.filename, req.url), {
    status: 307, headers: { "Cache-Control": "no-store" },
  });
  const target = await getR2PresignedDownloadUrl(row.relativePath, 3600, filename);
  void MirrorAttempt.create({ artifactId: row.artifactId, sourceId: "r2-" + row.artifactId,
    sourceType: "r2", attemptedAt: new Date(), completedAt: new Date(), result: "success",
    bytesDownloaded: row.sizeBytes, downloadDuration: 0, downloadSpeed: 0 }).catch(() => {});
  return NextResponse.redirect(target, { status: 307, headers: { "Cache-Control": "no-store" } });
}

export async function launcherDownloadResponseForRequest(req: Request) {
  const params = new URL(req.url).searchParams;
  if (params.get("channel") === "admin") return NextResponse.redirect(getAdminLauncherDownloadUrl(), 307);
  const os = params.get("os") || "windows";
  if (os !== "windows" && os !== "macos" && os !== "linux") return new NextResponse(null, { status: 400 });
  return publicInstallerResponse(req, os);
}
