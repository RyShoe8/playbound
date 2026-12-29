import { observeRelease } from "@/lib/publicFacts/releases";
import { NextResponse } from "next/server";
import dbConnect from "@/lib/db";
import CatalogGame from "@/lib/models/CatalogGame";
import CatalogMod from "@/lib/models/CatalogMod";
import EditionModel from "@/lib/models/Edition";
import { findOrphanedAdapters } from "@/lib/multiplayer/adapters";
import { externalReleaseAsset, probeDirectUrl, probeGameInstall, probeModInstall } from "@/lib/catalogVersionProbe";
import {
  editionProbePatchFields,
  gameProbePatchFields,
  modProbePatchFields,
} from "@/lib/applyVersionProbePatch";
import { withAutoHealGame, withAutoHealMod } from "@/lib/healBrokenInstall";
import { cronAuthorized } from "@/lib/cronAuth";
import { catalogVersionSlot, currentVersionSlot } from "@/lib/catalogVersionSweep";
import { queueArchiveUpdates } from "@/lib/mirrors/archiveUpdates";

export const maxDuration = 300;

export async function GET(req: Request) {
  return run(req);
}

export async function POST(req: Request) {
  return run(req);
}

function tally(
  summary: { updated: number; ok: number; broken: number; skipped: number },
  status: string,
  patched: boolean
) {
  if (status === "updated") {
    if (patched) summary.updated++;
    else summary.ok++;
  } else if (status === "ok") summary.ok++;
  else if (status === "broken") summary.broken++;
  else if (status === "skipped") summary.skipped++;
}

async function checkSlice<T>(items: T[], check: (item: T) => Promise<void>) {
  for (let offset = 0; offset < items.length; offset += 4) {
    await Promise.all(items.slice(offset, offset + 4).map(check));
  }
}

async function run(req: Request) {
  if (!cronAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await dbConnect();
  const sweepSlot = currentVersionSlot();

  const summary = {
    games: { checked: 0, updated: 0, ok: 0, broken: 0, skipped: 0 },
    editions: { checked: 0, updated: 0, ok: 0, broken: 0, skipped: 0 },
    mods: { checked: 0, updated: 0, ok: 0, broken: 0, skipped: 0 },
  };

  // Playtest recipes need maintenance before their public launch. Testing and
  // ready games install through the launcher too; leaving them
  // unprobed kept a hand-set label (HyperDisc Arena's 0.2.0) stale while the
  // installed release moved on.
  const games = await CatalogGame.find({
    $or: [{ published: true }, { status: { $in: ["testing", "ready", "playtest"] } }],
    "launcherInstall.enabled": true,
  })
    .select("slug website launcherInstall status published")
    .lean();

  await checkSlice(games.filter(g => catalogVersionSlot("game", String(g.slug)) === sweepSlot), async (g) => {
    const row = g as {
      slug: string;
      website?: string;
      launcherInstall?: Record<string, unknown>;
    };
    const install = row.launcherInstall;
    if (!install) return;
    summary.games.checked++;

    const probed = await probeGameInstall({
      kind: install.kind as string,
      repo: (install.repo as string) || null,
      assetPattern: (install.assetPattern as string) || null,
      uploadId: (install.uploadId as string) || null,
      url: (install.url as string) || null,
      versionLabel: (install.versionLabel as string) || null,
      autoUpdatePinned: install.autoUpdatePinned !== false,
      // Without this the probe only ever sees the engine, and an overlay that
      // has outgrown it stays invisible until a player hits the failure.
      overlayUrl: (install.overlayUrl as string) || null,
      checksumMd5: (install.checksumMd5 as string) || null,
      extraOverlays: Array.isArray(install.extraOverlays) ? install.extraOverlays : null,
    });
    const result = await withAutoHealGame(probed, {
      kind: install.kind as string,
      repo: (install.repo as string) || null,
      url: (install.url as string) || null,
      versionLabel: (install.versionLabel as string) || null,
      website: row.website || null,
      enabled: install.enabled !== false,
    });

    const set: Record<string, unknown> = {
      "launcherInstall.detectedVersion": result.detectedVersion,
      "launcherInstall.lastVersionCheckAt": new Date(),
      "launcherInstall.versionCheckStatus": result.status,
      "launcherInstall.versionCheckNote": result.note || null,
      ...gameProbePatchFields(
        {
          kind: install.kind as string,
          autoUpdatePinned: install.autoUpdatePinned !== false,
        },
        result
      ),
    };

    const patched = Object.keys(set).some(
      (k) =>
        k === "launcherInstall.url" ||
        k === "launcherInstall.fileName" ||
        k === "launcherInstall.versionLabel" ||
        k === "launcherInstall.assetPattern" ||
        k === "launcherInstall.kind"
    );
    tally(summary.games, result.status, patched);

    await CatalogGame.updateOne({ slug: row.slug }, { $set: set }, { timestamps: false });
    if (g.status === "published" || (!g.status && g.published)) {
      await observeRelease({ game: row.slug, entity: "game", target: row.slug }, result);
    }
    await queueArchiveUpdates({ slug: row.slug, autoUpdate: install.autoUpdatePinned !== false }, result);
  });

  /*
   * Editions carry their own install recipes and several are the only way a
   * game installs at all, but nothing probed them: an edition whose upstream
   * asset moved, or whose ContentDB overlay outgrew its pinned engine, stayed
   * silently "fine" until a player hit the failure. TripleA's Windows edition
   * had a pattern that matched nothing and VoxeLibre's overlay was never
   * compared against its engine, and neither showed up anywhere in admin.
   *
   * Version pins are maintained here too. Editions use the same direct GitHub
   * asset rules as game recipes, so leaving their URL/version read-only made
   * default editions such as OpenRCT2 stay one release behind indefinitely.
   */
  const editions = await EditionModel.find({
    status: "active",
    visibility: { $ne: "hidden" },
    installMethod: { $in: ["playbound_installer", "external_installer"] },
  })
    .select("gameSlug slug installMethod installConfig visibility")
    .lean();

  await checkSlice(editions.filter(e => catalogVersionSlot("edition", `${e.gameSlug}:${e.slug}`) === sweepSlot), async (e) => {
    const edition = e as {
      gameSlug: string;
      slug: string;
      installMethod: string;
      installConfig?: { playbound_installer?: Record<string, unknown>; external_installer?: { url?: string } } | null;
    };
    if (edition.installMethod === "external_installer") {
      const asset = externalReleaseAsset(edition.installConfig?.external_installer?.url);
      if (!asset) return;
      summary.editions.checked++;
      const check = await probeDirectUrl(asset);
      tally(summary.editions, check.status, false);
      // Health only. A successful URL check cannot identify a newer build.
      await EditionModel.updateOne({
        gameSlug: edition.gameSlug, slug: edition.slug, installMethod: "external_installer",
        "installConfig.external_installer.url": asset,
      }, { $set: {
        lastVersionCheckAt: new Date(), versionCheckStatus: check.status, versionCheckNote: check.note || null,
      } });
      return;
    }
    const install = edition.installConfig?.playbound_installer;
    if (!install) return;
    summary.editions.checked++;

    const probed = await probeGameInstall({
      kind: (install.kind as string) || null,
      repo: (install.repo as string) || null,
      assetPattern: (install.assetPattern as string) || null,
      uploadId: (install.uploadId as string) || null,
      url: (install.url as string) || null,
      versionLabel: (install.versionLabel as string) || null,
      overlayUrl: (install.overlayUrl as string) || null,
      checksumMd5: (install.checksumMd5 as string) || null,
      extraOverlays: Array.isArray(install.extraOverlays) ? install.extraOverlays : null,
    });

    const patch = editionProbePatchFields(
      { kind: (install.kind as string) || null },
      probed
    );
    tally(summary.editions, probed.status, Object.keys(patch).length > 0);

    await EditionModel.updateOne(
      { gameSlug: edition.gameSlug, slug: edition.slug },
      {
        $set: {
          detectedVersion: probed.detectedVersion,
          lastVersionCheckAt: new Date(),
          versionCheckStatus: probed.status,
          versionCheckNote: probed.note || null,
          ...patch,
        },
      }
    );
    if (e.visibility === "public") {
      await observeRelease({ game: edition.gameSlug, entity: "edition", target: edition.slug }, probed);
    }
    await queueArchiveUpdates({ slug: edition.gameSlug, editionSlug: edition.slug, autoUpdate: install.autoUpdatePinned !== false }, probed);
  });

  const mods = await CatalogMod.find({ published: true })
    .select(
      "slug baseGameSlug canonicalModSlug sourceReviewStatus status downloadKind githubRepo assetPattern directUrl detectedVersion autoUpdatePinned"
    )
    .lean();

  await checkSlice(mods.filter(m => catalogVersionSlot("mod", String(m.slug)) === sweepSlot), async (m) => {
    summary.mods.checked++;
    const mod = m as {
      slug: string;
      downloadKind?: string;
      githubRepo?: string;
      assetPattern?: string;
      directUrl?: string;
      detectedVersion?: string;
      autoUpdatePinned?: boolean;
    };
    const probed = await probeModInstall(mod);
    const result = await withAutoHealMod(probed, mod);

    const patch = modProbePatchFields(mod, result);
    const set: Record<string, unknown> = {
      detectedVersion: result.detectedVersion,
      lastVersionCheckAt: new Date(),
      versionCheckStatus: result.status,
      versionCheckNote: result.note || null,
      ...patch,
    };

    tally(summary.mods, result.status, Object.keys(patch).length > 0);

    await CatalogMod.updateOne({ slug: mod.slug }, { $set: set });
    if (m.baseGameSlug && !m.canonicalModSlug && m.sourceReviewStatus !== "unverified" && (!m.status || m.status === "published")) {
      await observeRelease({ game: String(m.baseGameSlug), entity: "mod", target: mod.slug }, result);
    }
    await queueArchiveUpdates({ slug: mod.slug, mod: true, autoUpdate: mod.autoUpdatePinned !== false }, result);
  });

  /*
   * Adapters whose game no longer exists. Renaming a game or folding it into
   * another as an edition leaves its adapter behind, where it reads as live
   * config and silently does nothing — OpenLara sat that way after becoming
   * the engine behind Tomb Raider 1+2+3. This cannot be a unit test because
   * it needs the live catalog, so it rides along with the daily probe.
   *
   * Reported, not repaired: an orphan might mean a game was removed, or that
   * a rename needs the adapter moved rather than deleted, and only a person
   * can tell those apart.
   */
  const allSlugs = await CatalogGame.find({}).select("slug").lean();
  const orphanedAdapters = findOrphanedAdapters(
    (allSlugs as Array<{ slug?: string }>).map((g) => String(g.slug || ""))
  );
  if (orphanedAdapters.length > 0) {
    console.warn(
      `[catalog-versions] ${orphanedAdapters.length} multiplayer adapter(s) name a game not in the catalog: ` +
        `${orphanedAdapters.join(", ")}. Move them to the new slug, or add them to ` +
        `EXPECTED_NON_CATALOG_ADAPTERS if the mismatch is deliberate.`
    );
  }

  return NextResponse.json({
    ok: true,
    summary,
    sweepSlot,
    orphanedAdapters,
    at: new Date().toISOString(),
  });
}
