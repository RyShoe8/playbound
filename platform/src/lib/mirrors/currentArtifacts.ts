import CatalogGame from "@/lib/models/CatalogGame";
import dbConnect from "@/lib/db";
import { launcherInstallBySlug } from "@/lib/data/launcherInstall";
import { games } from "@/lib/data/games";
import { launcherEdition } from "./editionArtifact";
import {
  compareSemVer,
  launcherPlatformFromArtifactId,
  launcherVersionFromArtifact,
} from "@/lib/mirrors/semver";

export type MinimalArtifact = {
  artifactId: string;
  publicLauncherRelease?: boolean;
  gameSlug?: string | null;
  version?: string | null;
  filename?: string | null;
  artifactType?: string | null;
  vpsStatus?: string | null;
  r2Status?: string | null;
  s3ArchiveStatus?: string | null;
  autoArchiveSource?: string | null;
};

function isLauncherArtifact(art: MinimalArtifact): boolean {
  return art.artifactType === "launcher" || art.artifactId.startsWith("playbound-launcher-");
}

/**
 * Filter artifacts for the admin cache table / prune helpers.
 *
 * - Launchers: by default keep only the newest version per platform, plus any
 *   still uploading to VPS/R2 so an in-flight release stays visible. Pass
 *   `launcherKeep: "all"` only when you explicitly need history.
 * - Games: only active catalog recipes / newest matching install.
 */
export async function filterCurrentArtifacts<T extends MinimalArtifact>(
  artifacts: T[],
  options?: { launcherKeep?: "all" | "latest" }
): Promise<T[]> {
  if (!artifacts || !artifacts.length) return [];
  // Unit callers use the static catalog without a database. Production always
  // has MONGODB_URI and must connect before querying because buffering is off.
  if (process.env.MONGODB_URI) await dbConnect();
  const launcherKeep = options?.launcherKeep ?? "latest";

  const catalogDocs = await CatalogGame.find({}).select("slug launcherInstall").lean().catch(() => []);
  const activeGameMap = new Map<string, { version?: string; fileName?: string }>();

  for (const game of games) {
    if (game.slug) activeGameMap.set(game.slug, {});
  }
  for (const [slug, recipe] of Object.entries(launcherInstallBySlug)) {
    if (recipe && recipe.enabled !== false) {
      activeGameMap.set(slug, {
        version: recipe.versionLabel || undefined,
        fileName: recipe.fileName || undefined,
      });
    }
  }
  for (const doc of catalogDocs) {
    const li = doc.launcherInstall as
      | { enabled?: boolean; versionLabel?: string; fileName?: string }
      | undefined;
    if (li && li.enabled !== false) {
      activeGameMap.set(doc.slug, {
        version: li.versionLabel || undefined,
        fileName: li.fileName || undefined,
      });
    }
  }

  const latestLauncherByPlatform = new Map<string, { artifact: T; version: string }>();
  for (const art of artifacts) {
    if (!isLauncherArtifact(art)) continue;
    const platform = launcherPlatformFromArtifactId(art.artifactId);
    const ver = launcherVersionFromArtifact(art);
    const existing = latestLauncherByPlatform.get(platform);
    if (!existing || compareSemVer(ver, existing.version) > 0) {
      latestLauncherByPlatform.set(platform, { artifact: art, version: ver });
    }
  }
  const publicLauncherByPlatform = new Map<string, T>();
  for (const art of artifacts) {
    if (!art.publicLauncherRelease || art.r2Status !== "cached") continue;
    const platform = launcherPlatformFromArtifactId(art.artifactId);
    const current = publicLauncherByPlatform.get(platform);
    if (!current || compareSemVer(art.version, current.version) > 0) publicLauncherByPlatform.set(platform, art);
  }
  const currentLauncherArtifactIds = new Set(
    [...Array.from(latestLauncherByPlatform.values(), entry => entry.artifact.artifactId), ...Array.from(publicLauncherByPlatform.values(), art => art.artifactId)]
  );

  const baseGameArtifactsBySlug = new Map<string, T[]>();
  const editionArtifacts = new Set<string>();

  for (const art of artifacts) {
    if (art.artifactType === "edition" || launcherEdition(art)) {
      if (art.gameSlug && activeGameMap.has(art.gameSlug)) {
        editionArtifacts.add(art.artifactId);
      }
    } else if (art.gameSlug && art.artifactType !== "mod" && art.artifactType !== "tool") {
      if (isLauncherArtifact(art)) continue;
      const list = baseGameArtifactsBySlug.get(art.gameSlug) || [];
      list.push(art);
      baseGameArtifactsBySlug.set(art.gameSlug, list);
    }
  }

  const currentGameArtifactIds = new Set<string>();
  for (const [slug, arts] of baseGameArtifactsBySlug.entries()) {
    if (!activeGameMap.has(slug)) continue;
    const recipe = activeGameMap.get(slug);

    // A version label is not a package identity: an add-on and the full game
    // can report the same version. Never let that hide the exact catalog file.
    let matched = recipe?.fileName
      ? arts.filter((a) => a.filename === recipe.fileName).sort((a, b) =>
          Number(Boolean(recipe.version && b.version === recipe.version)) - Number(Boolean(recipe.version && a.version === recipe.version)) ||
          Number(b.s3ArchiveStatus === "verified") - Number(a.s3ArchiveStatus === "verified")
        )[0]
      : arts.find((a) => recipe?.version && a.version === recipe.version);

    if (!matched && !recipe?.fileName) {
      matched = arts.slice().sort((a, b) => compareSemVer(b.version, a.version))[0];
    }

    if (matched) currentGameArtifactIds.add(matched.artifactId);
  }

  return artifacts.filter((art) => {
    // Pending and failed automatic copies must remain actionable even while
    // the current catalog filename still points at the previous version.
    if (art.autoArchiveSource && art.s3ArchiveStatus !== "verified") return true;
    if (isLauncherArtifact(art)) {
      if (launcherKeep === "all") return true;
      if (currentLauncherArtifactIds.has(art.artifactId)) return true;
      // Keep in-flight releases visible even if semver ranking already moved on.
      return art.vpsStatus === "uploading" || art.r2Status === "uploading";
    }
    if (art.artifactType === "edition" || editionArtifacts.has(art.artifactId)) {
      return editionArtifacts.has(art.artifactId);
    }
    if (art.gameSlug && art.artifactType !== "mod" && art.artifactType !== "tool") {
      return currentGameArtifactIds.has(art.artifactId);
    }
    return art.artifactType === "mod" || art.artifactType === "tool";
  });
}
