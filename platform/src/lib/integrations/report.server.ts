import { activatableControlProfileCoverage } from "@/lib/controlProfiles/service";
import dbConnect from "@/lib/db";
import CatalogGame from "@/lib/models/CatalogGame";
import { toGame } from "@/lib/catalog";
import { normalizeStatus } from "@/lib/catalogStatus";
import { listAllEditions, listAllEditionsForGame, listedEditionsFromStored, filterRetiredEditions } from "@/lib/editions";
import { modCountsByGame } from "@/lib/mods";
import { loadServerInventory } from "@/lib/gameHost/catalogSnapshot";
import { serverIntegrationDetail } from "./serverIntegrationDetail";
import { isDoneStatus } from "./types";
import type { Edition } from "@/lib/editionTypes";
import { seriesTemplates } from "../events/campaignFormats";
import { riotSetupIssue } from "../events/valorant.server";
import { campaignReportDates } from "../events/campaignReports.server";
import { campaignCheck } from "../events/campaignVerification";
import { computeGameIntegrations } from "./status";
import { codeRegistries } from "./registries";
import type { GameIntegrationReport } from "./types";
import { parseCatalogIntegrations } from "./catalogConfig";
import { refreshCatalogIntegrations } from "./overlayLoader";

/** Heavy fields the report never reads. */
const SKIP =
  "-reviews -evidence -sourceMaterial -installSteps -firstPlaySteps -multiplayerGamingSteps";

/**
 * Integration reports for every catalog game (or one), computed from the
 * stored records. Read-only: nothing here writes.
 */
export async function loadIntegrationReports(
  opts: { slug?: string } = {},
): Promise<GameIntegrationReport[]> {
  await dbConnect();
  // The registry lookups read the catalog overlay; make sure it is current.
  await refreshCatalogIntegrations();
  const [docs, editions, modCounts, inventory, coverage, reports] = await Promise.all([
    CatalogGame.find(opts.slug ? { slug: opts.slug } : {})
      .select(SKIP)
      .sort({ title: 1 })
      .lean(),
    opts.slug ? listAllEditionsForGame(opts.slug, { strict: true }) : listAllEditions(true, { strict: true }),
    modCountsByGame({ includeUnpublished: true }),
    process.env.ARENA_STATUS_LEGACY === "1" ? null : loadServerInventory(),
    activatableControlProfileCoverage().catch(
      () => ({}) as Record<string, never>,
    ),
    campaignReportDates().catch(() => null),
  ]);
  const editionsByGame = new Map<string, Edition[]>();
  for (const edition of editions) {
    const list = editionsByGame.get(edition.gameSlug) ?? [];
    list.push(edition);
    editionsByGame.set(edition.gameSlug, list);
  }
  return docs.map((doc) => {
    const lean = doc as Record<string, unknown>;
    const game = {
      ...toGame(lean),
      status: normalizeStatus(
        lean as { status?: unknown; published?: unknown },
      ),
      integrations: parseCatalogIntegrations(lean.integrations),
    };
    const options = inventory?.rows.filter((r) => r.slug === game.slug) ?? [];
    const report = computeGameIntegrations(
      {
        game,
        partyEditions: listedEditionsFromStored(game, filterRetiredEditions(game.slug, editionsByGame.get(game.slug) ?? []), { includeInactive: false }),
        campaign: campaignCheck(game.slug, options, !inventory || inventory.stale || inventory.degraded, reports,
          edition => {
            const ed = editionsByGame.get(game.slug)?.find(e => e.slug === edition && e.status !== "archived");
            if (ed) return ed.detectedVersion ?? null;
            const install = lean.launcherInstall as { detectedVersion?: string } | undefined;
            return edition === "official" ? install?.detectedVersion ?? null : null;
          },
          undefined,
          game.slug === "valorant" ? { name: seriesTemplates.find(t => t.gameSlug === "valorant")!.name, issue: riotSetupIssue() } : undefined),
        hasServerOption: options.length > 0,
        controlProfiles: coverage[game.slug],
        editions: editionsByGame.get(game.slug) ?? [],
        modCount: modCounts.get(game.slug) ?? 0,
      },
      codeRegistries,
    );
    if (
      process.env.ARENA_STATUS_LEGACY !== "1" &&
      (options.length || report.systems.dedicatedServer.status === "live")
    ) {
      const ok =
        options.length > 0 && options.every((r) => r.ready && r.verified);
      report.systems.dedicatedServer = {
        status: ok
          ? "live"
          : options.some((r) => !r.ready)
            ? "blocked"
            : "todo",
        detail: serverIntegrationDetail(options),
        source: "VPS installation and startup checks",
      };
      report.done = Object.values(report.systems).filter((s) =>
        isDoneStatus(s.status),
      ).length;
    }
    return report;
  });
}

export async function loadIntegrationReport(
  slug: string,
): Promise<GameIntegrationReport | null> {
  const [report] = await loadIntegrationReports({ slug });
  return report ?? null;
}
