import Artifact from "@/lib/models/Artifact";
import MirrorEvent from "@/lib/models/MirrorEvent";
import type { ProbeResult } from "@/lib/catalogVersionProbe";
import { archiveArtifactToS3OnHost } from "@/lib/gameHost/client";
import { refreshUploadingS3Artifacts } from "./cacheManager";
import { s3ArchiveConfigured } from "./s3Archive";
import { isModdbArchiveSource, resolveModdbArchiveSource } from "./moddbArchiveSource";

type Family = { slug: string; editionSlug?: string; mod?: boolean; autoUpdate?: boolean };
const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Only concrete packages discovered upstream, never inferred versioned URLs. */
export function archiveUpdateCandidates(family: Family, result: ProbeResult) {
  if (family.autoUpdate === false || !["ok", "updated"].includes(result.status) || !result.detectedVersion) return [];
  const patch = result.patch;
  if (!patch) return [];
  const version = result.detectedVersion;
  const urls = [...new Set([patch.url || patch.directUrl, patch.urlMac, patch.urlLinux].filter(Boolean) as string[])];
  return urls.flatMap((source) => {
    let url: URL;
    try { url = new URL(source); } catch { return []; }
    if (url.protocol !== "https:" || url.hostname === "mirror.playbound.club") return [];
    let filename: string;
    try {
      filename = source === (patch.url || patch.directUrl) && patch.fileName
        ? patch.fileName : decodeURIComponent(url.pathname.split("/").pop() || "");
    } catch { return []; }
    if (!/\.(zip|7z|exe|msi|dmg|appimage|deb|rpm|jar|tar\.(gz|xz|bz2)|tgz)$/i.test(filename) || /[\\/\x00-\x1f]/.test(filename)) return [];
    const edition = family.editionSlug || "official";
    const artifactId = `${family.slug}--${edition}--${version}--${filename}`;
    const relativePath = `games/${encodeURIComponent(family.slug)}/${family.mod ? "mods/" : family.editionSlug ? `editions/${encodeURIComponent(edition)}/` : ""}${encodeURIComponent(version)}/${filename}`;
    if (relativePath.length > 450) return [];
    return [{ artifactId, relativePath, filename, source, version }];
  });
}

/** Existing S3 archives opt their exact game/edition/mod into future copies. */
export async function queueArchiveUpdates(family: Family, result: ProbeResult) {
  const candidates = archiveUpdateCandidates(family, result);
  if (!candidates.length || !s3ArchiveConfigured()) return;
  const type: "mod" | "edition" | "game" = family.mod ? "mod" : family.editionSlug ? "edition" : "game";
  const prefix = `${family.slug}--${family.editionSlug || "official"}--`;
  const scope = {
    gameSlug: family.slug, s3ArchiveStatus: "verified" as const, artifactType: type,
    ...(family.editionSlug ? { $or: [
      { artifactId: new RegExp(`^${escapeRegex(prefix)}`) },
      { relativePath: new RegExp(`^launcher-packages/editions/${escapeRegex(family.slug)}/${escapeRegex(family.editionSlug)}/`) },
      { relativePath: new RegExp(`^games/${escapeRegex(family.slug)}/editions/${escapeRegex(family.editionSlug)}/`) },
    ] } : {}),
  };
  const previous = await Artifact.findOne(scope).select("licenseStatus mirrorEnabled redistributionAllowed").lean();
  if (!previous) return;
  for (const candidate of candidates) {
    // CMS uploads use a different artifact ID. The same verified release is
    // already archived even when it did not originate in this automatic queue.
    if (await Artifact.exists({ ...scope, version: candidate.version, filename: candidate.filename })) continue;
    // Never mutate an existing artifact, its checksum, path, or verification.
    await Artifact.updateOne({ artifactId: candidate.artifactId }, { $setOnInsert: {
      artifactId: candidate.artifactId, relativePath: candidate.relativePath,
      gameSlug: family.slug, artifactType: type, filename: candidate.filename, version: candidate.version,
      sizeBytes: 0, sha256: "", vpsStatus: "missing", s3ArchiveStatus: "missing", r2Status: "not_cached",
      licenseStatus: previous.licenseStatus, mirrorEnabled: previous.mirrorEnabled,
      redistributionAllowed: previous.redistributionAllowed,
      autoArchiveSource: candidate.source, autoArchiveAttempts: 0, autoArchiveNextAttemptAt: new Date(),
      s3ArchiveStatusMessage: "New upstream version queued for automatic S3 verification",
    } }, { upsert: true });
    // A launcher download may have registered this exact new version before
    // the sweep. Enroll its operational queue fields without replacing identity.
    await Artifact.updateOne({ artifactId: candidate.artifactId,
      s3ArchiveStatus: { $in: ["missing", "failed"] }, autoArchiveSource: null,
    }, { $set: { autoArchiveSource: candidate.source, autoArchiveAttempts: 0,
      autoArchiveNextAttemptAt: new Date() } });
  }
}

/** One new transfer per tick; all large byte transfers run on the host agent. */
export async function processArchiveUpdates() {
  if (!s3ArchiveConfigured()) return { queued: 0 };
  await refreshUploadingS3Artifacts();
  if (await Artifact.countDocuments({ s3ArchiveStatus: "uploading" }) >= 2) return { queued: 0 };
  const now = new Date();
  const artifact = await Artifact.findOneAndUpdate({
    autoArchiveSource: { $type: "string" }, autoArchiveAttempts: { $lt: 3 },
    autoArchiveNextAttemptAt: { $lte: now }, s3ArchiveStatus: { $in: ["missing", "failed"] },
  }, { $set: { autoArchiveNextAttemptAt: new Date(now.getTime() + 6 * 60 * 60_000) },
    $inc: { autoArchiveAttempts: 1 } }, { sort: { autoArchiveNextAttemptAt: 1 }, returnDocument: "after" });
  if (!artifact) return { queued: 0 };
  try {
    let source = artifact.autoArchiveSource!;
    if (isModdbArchiveSource(source)) source = await resolveModdbArchiveSource(source, artifact.filename);
    const head = await fetch(source, { method: "HEAD", signal: AbortSignal.timeout(8_000) });
    const sizeBytes = Number(head.headers.get("content-length"));
    if (!head.ok || !Number.isSafeInteger(sizeBytes) || sizeBytes <= 0 || /text\/html/i.test(head.headers.get("content-type") || "")) {
      throw new Error(`Cannot verify upstream archive size (HTTP ${head.status})`);
    }
    if (artifact.sizeBytes && artifact.sizeBytes !== sizeBytes) throw new Error("Upstream package size changed for an existing artifact; refusing replacement");
    artifact.sizeBytes = sizeBytes;
    artifact.s3ArchiveStatus = "uploading";
    artifact.s3ArchiveStatusMessage = "Automatic update: transferring and verifying the new package";
    await artifact.save();
    const queued = await archiveArtifactToS3OnHost({ url: source, relativePath: artifact.relativePath, sizeBytes, sha256: artifact.sha256 || null });
    if (!queued.success) throw new Error(queued.message || "Could not queue archive update");
    await MirrorEvent.create({ eventType: "archive_to_s3", actor: "catalog-version-updater", artifactId: artifact.artifactId,
      details: `Queued ${artifact.filename} (${artifact.version}); older verified copies are retained.` });
    return { queued: 1 };
  } catch (error) {
    artifact.s3ArchiveStatus = "failed";
    artifact.s3ArchiveStatusMessage = error instanceof Error ? error.message : "Automatic archive update failed";
    await artifact.save();
    await MirrorEvent.create({ eventType: "alert_triggered", actor: "catalog-version-updater", artifactId: artifact.artifactId,
      details: `Automatic archive update failed: ${artifact.s3ArchiveStatusMessage}. Previous archive preserved.` });
    return { queued: 0, failed: artifact.artifactId };
  }
}
