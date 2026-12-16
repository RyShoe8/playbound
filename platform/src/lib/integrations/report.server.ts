import { activatableControlProfileCoverage } from "@/lib/controlProfiles/service";
import dbConnect from "@/lib/db";
import CatalogGame from "@/lib/models/CatalogGame";
import { toGame } from "@/lib/catalog";
import { normalizeStatus } from "@/lib/catalogStatus";
import { listAllEditions, listAllEditionsForGame } from "@/lib/editions";
import { modCountsByGame } from "@/lib/mods";
import type { Edition } from "@/lib/editionTypes";
import { computeGameIntegrations } from "./status";
import { codeRegistries } from "./registries";
import type { GameIntegrationReport } from "./types";
import { parseCatalogIntegrations } from "./catalogConfig";
import { refreshCatalogIntegrations } from "./overlayLoader";

/** Heavy fields the report never reads. */
const SKIP = "-reviews -evidence -sourceMaterial -installSteps -firstPlaySteps -multiplayerGamingSteps";

/**
 * Integration reports for every catalog game (or one), computed from the
 * stored records. Read-only: nothing here writes.
 */
export async function loadIntegrationReports(opts: { slug?: string } = {}): Promise<GameIntegrationReport[]> {
  await dbConnect();
  // The registry lookups read the catalog overlay; make sure it is current.
  await refreshCatalogIntegrations();
  const [docs, editions, modCounts, coverage] = await Promise.all([
    CatalogGame.find(opts.slug ? { slug: opts.slug } : {}).select(SKIP).sort({ title: 1 }).lean(),
    opts.slug ? listAllEditionsForGame(opts.slug) : listAllEditions(true),
    modCountsByGame({ includeUnpublished: true }),
    activatableControlProfileCoverage().catch(() => ({}) as Record<string, never>),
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
      status: normalizeStatus(lean as { status?: unknown; published?: unknown }),
      integrations: parseCatalogIntegrations(lean.integrations),
    };
    return computeGameIntegrations(
      { game, controlProfiles: coverage[game.slug], editions: editionsByGame.get(game.slug) ?? [], modCount: modCounts.get(game.slug) ?? 0 },
      codeRegistries
    );
  });
}

export async function loadIntegrationReport(slug: string): Promise<GameIntegrationReport | null> {
  const [report] = await loadIntegrationReports({ slug });
  return report ?? null;
}
