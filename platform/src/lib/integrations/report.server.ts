import { projectEditionArtwork } from "@/lib/artwork/linked";
import { activatableControlProfileCoverage } from "@/lib/controlProfiles/service";
import dbConnect from "@/lib/db";
import CatalogGame from "@/lib/models/CatalogGame";
import CatalogEvidence from "@/lib/models/CatalogEvidence";
import EditionModel from "@/lib/models/Edition";
import type { RecordState } from "../publicFacts/evidence";
import { sessionEvidence } from "./reviewSessions";
import { MixtapeMatch } from "@/lib/models/Mixtape";
import { hyperdiscResultSummary } from "./hyperdiscResults";
import { isAlternateEdition, isReachable, verificationPending } from "@/lib/editionTypes";
import { toGame } from "@/lib/catalog";
import { normalizeStatus } from "@/lib/catalogStatus";
import { listAllEditions, listAllEditionsForGame, listedEditionsFromStored } from "@/lib/editions";
import { modCountsByGame } from "@/lib/mods";
import { loadServerInventory } from "@/lib/gameHost/catalogSnapshot";
import { getOfficialPartySteps } from "../multiplayer/adapters";
import { getPartyHostableGame } from "@/lib/gameHost/catalog";
import { notOfferedIntegration, partyOnlyIntegration, personalHostingIntegration, serverIntegrationDetail, unstagedIntegration } from "./serverIntegrationDetail";
import { campaignHostProbe } from "../events/campaignHostProbe";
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
  const now = new Date();
  const [docs, editions, modCounts, inventory, coverage, reports, evidence, stored, ranked] = await Promise.all([
    CatalogGame.find(opts.slug ? { slug: opts.slug } : {})
      .select(SKIP)
      .sort({ title: 1 })
      .lean(),
    opts.slug ? listAllEditionsForGame(opts.slug, { strict: true }) : listAllEditions(true, { strict: true }),
    modCountsByGame({ includeUnpublished: true }),
    process.env.ARENA_STATUS_LEGACY === "1" ? null : loadServerInventory().catch(() => null),
    activatableControlProfileCoverage().catch(
      () => ({}) as Record<string, never>,
    ),
    campaignReportDates().catch(() => null),
    CatalogEvidence.find({
      ...(opts.slug ? { "scope.game":opts.slug } : {}),
      "live.playSession":true, "live.expires":{$gt:now.toISOString().slice(0,10)},
    }).select("scope live").lean().exec().catch(() => null),
    // The normal edition mapper fills missing flags. Only the lean projection
    // distinguishes old records from an explicit true or false.
    EditionModel.find(opts.slug ? {gameSlug:opts.slug} : {}).select("gameSlug slug verified -_id")
      .lean().exec().catch(() => null),
    // The TTL index may retain expired rows briefly. Never include those,
    // decks or tokens, and don't block unrelated game pages on this query.
    opts.slug && opts.slug !== "hyperdisc-arena" ? null : MixtapeMatch.find({ expiresAt: { $gt: now } })
      .select("host client reports -_id").sort({ expiresAt: -1 }).limit(100).maxTimeMS(1000)
      .lean().exec().catch(() => null),
  ]);
  const flags = new Map(stored?.map(ed=>[ed.gameSlug+"/"+ed.slug,ed.verified] as const));
  const sessionRows = new Map<string,RecordState[]>();
  for (const row of evidence ?? []) {
    if (!row.scope?.game) continue;
    const list = sessionRows.get(row.scope.game) ?? [];
    list.push(row);
    sessionRows.set(row.scope.game,list);
  }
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
        partyEditions: listedEditionsFromStored(game, editionsByGame.get(game.slug) ?? [], { includeInactive: false }),
        campaign: campaignCheck(game.slug, options, !inventory || inventory.stale || inventory.degraded, reports,
          edition => {
            const ed = editionsByGame.get(game.slug)?.find(e => e.slug === edition && e.status !== "archived");
            if (ed) return ed.detectedVersion ?? null;
            const install = lean.launcherInstall as { detectedVersion?: string } | undefined;
            return edition === "official" ? install?.detectedVersion ?? null : null;
          },
          undefined,
          game.slug === "valorant" ? { name: seriesTemplates.find(t => t.gameSlug === "valorant")!.name, issue: riotSetupIssue() } : undefined),
        hasServerOption: options.length ? true : !inventory || inventory.stale || inventory.degraded ? undefined : false,
        controlProfiles: coverage[game.slug],
        editions: (editionsByGame.get(game.slug) ?? []).map(ed =>
          ed.status === "active" && ed.visibility === "public" ? projectEditionArtwork(game, ed) : ed),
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
      report.systems.dedicatedServer = !inventory || inventory.stale || inventory.degraded ? {
        status: "blocked",
        detail: "Server inventory unavailable or stale. Refresh before changing support.",
        source: "VPS inventory",
      } : {
        status: ok
          ? "live"
          : options.some((r) => !r.ready)
            ? "blocked"
            : "todo",
        detail: serverIntegrationDetail(options),
        source: "VPS installation and startup checks",
      };
      if (inventory && !inventory.stale && !inventory.degraded && report.partyCheck?.launchable) {
        const scoped = report.partyCheck.modes.includes("dedicated")
          ? partyOnlyIntegration(options)
          : personalHostingIntegration(options, getOfficialPartySteps(game.slug, null));
        if (scoped) report.systems.dedicatedServer = scoped;
      }
      if (report.systems.dedicatedServer.status === "blocked" && inventory && !inventory.stale && !inventory.degraded) {
        report.systems.dedicatedServer = notOfferedIntegration(options, recipe => Boolean(getPartyHostableGame(recipe))) ??
          report.systems.dedicatedServer;
      }
      report.done = Object.values(report.systems).filter((s) =>
        isDoneStatus(s.status),
      ).length;
    }
    if (!options.length && !getPartyHostableGame(game.slug) && inventory && !inventory.stale && !inventory.degraded) {
      const waiting = unstagedIntegration(report.systems.dedicatedServer, codeRegistries.pendingDedicated(game.slug));
      if (waiting) {
        report.systems.dedicatedServer = waiting;
        report.done = Object.values(report.systems).filter(s => isDoneStatus(s.status)).length;
      }
    }
    if (report.systems.campaigns.status === "todo") {
      report.campaignHost = campaignHostProbe(game.slug, options, !inventory || inventory.stale || inventory.degraded);
      if (game.slug === "hyperdisc-arena") {
        report.systems.campaigns.detail += " " + hyperdiscResultSummary(ranked);
      }
    }
    const family = editionsByGame.get(game.slug) ?? [];
    report.evidence = {
      campaign: report.systems.campaigns.status !== "live" ? null : reports === null ? "History unavailable" :
        report.systems.campaigns.detail.includes("accepted match ") ? "Result verified" : "Ready to test",
      unavailable: evidence === null,
      sessions: sessionEvidence(game, family, sessionRows.get(game.slug) ?? [], now),
      editions: family.filter(ed=>ed.status==="active" && isReachable(ed) && isAlternateEdition(ed)).map(ed=>({
        slug:ed.slug, name:ed.name, version:ed.detectedVersion || ed.version || "",
        platforms:ed.platforms?.length ? ed.platforms : game.platforms ?? [], pending:verificationPending(ed),
        flag:stored === null ? "Unavailable" : !flags.has(game.slug+"/"+ed.slug) ? "No database row" :
          flags.get(game.slug+"/"+ed.slug) === true ? "Set" : flags.get(game.slug+"/"+ed.slug) === false ? "Pending" : "Missing",
      })),
    };
    // Do not send galleries or per-edition preview URLs to the all-games grid.
    if (!opts.slug) {
      delete report.media;
      delete report.artworkReview;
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
