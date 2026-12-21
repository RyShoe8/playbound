/**
 * Resolved access tier for every game, as a cached lookup.
 *
 * Server-only. This file talks to Mongo. Client components must import
 * `tierMap.ts` instead — pulling this module into the browser bundle is what
 * made Vercel fail with `Can't resolve 'async_hooks'`.
 *
 * The resolver answers one node at a time from a graph, which is right for the
 * audit and wrong for a listing page — rebuilding the graph to render a grid of
 * forty cards would put four collection reads on the hot path of every request.
 * This precomputes the answer for games once and shares it, the same shape as
 * `playCountsBySlug`.
 *
 * Games only. Editions, mods and events still resolve through the full graph,
 * because their dependencies reach across collections; games depend only on
 * other games, so their tier is computable from a single read. That is the
 * whole reason this can be cheap.
 */

import {needsPcDisc} from "./discOnly";
import { unstable_cache } from "next/cache";
import dbConnect from "@/lib/db";
import CatalogGame from "@/lib/models/CatalogGame";
import { accessId, type AccessNode } from "./types";
import { buildAccessGraph, resolveAccess } from "./resolver";
import { catalogAccess, gameDependencies, type AccessDoc } from "./docs";
import { type GameTierMap } from "./tierMap";

export type { GameTier, GameTierMap } from "./tierMap";
export { FREE_TIER, tierFor } from "./tierMap";

/**
 * Pure: rows in, tiers out.
 *
 * Split from the read so the resolution can be tested against fixtures rather
 * than against whatever happens to be in the catalog today.
 */
export function gameTiersFromRows(rows: AccessDoc[]): GameTierMap {
  const nodes: AccessNode[] = [];
  for (const row of rows) {
    const slug = String(row.slug || "");
    if (!slug) continue;
    nodes.push({
      id: accessId.game(slug),
      kind: "game",
      label: String(row.title || slug),
      access: catalogAccess(row),
      dependsOn: gameDependencies(row.access),
    });
  }

  const graph = buildAccessGraph(nodes);
  const map: GameTierMap = {};

  for (const node of nodes) {
    const resolution = resolveAccess(node.id, graph);
    /*
     * Only paid games get an entry. Free ones fall through to FREE_TIER, which
     * keeps the payload small — the overwhelming majority of the catalog is
     * free, and shipping an identical object per slug to the client would be
     * most of the map for none of the information.
     */
    if (resolution.tier === "FREE") continue;
    map[node.id.slice("game:".length)] = {
      tier: "VALUE",
      fromPriceCents: resolution.fromPriceCents,
      qualifyingPriceCents: resolution.qualifyingPriceCents,
      requires: resolution.paidDependencies.map((dep) => ({
        label: dep.label,
        slug: dep.id.startsWith("game:") ? dep.id.slice("game:".length) : null,
        qualifyingPriceCents: dep.qualifyingPriceCents,
        currentPriceCents: dep.currentPriceCents,
      })),
    };
  }

  return map;
}

async function computeGameTiers(): Promise<GameTierMap> {
  try {
    await dbConnect();
    /*
     * Every game, not only the visible ones. A published game may require a
     * game that is still in draft, and reading only visible rows would make
     * that dependency unresolvable — which the resolver correctly treats as
     * VALUE, but for a reason that is an artefact of the query rather than
     * anything true about the game.
     */
    const rows = await CatalogGame.find({}).select("slug title access multiPassExclusive").lean();
    const tiers = gameTiersFromRows(rows as AccessDoc[]);
    // Only physical-only titles opt in. Keep resale prices out of eligibility,
    // digital offers and sale calculations. A failed lookup must not reset tiers.
    await Promise.all(rows.filter(row=>needsPcDisc(row.slug)).map(async physical=>{
      const target=tiers[physical.slug];
      if(target?.tier!=="VALUE" || target.fromPriceCents)return;
      try {
        const {physicalCopies} = await import("@/lib/commerce/physicalCopies");
        const copies = await physicalCopies({slug:physical.slug, title:physical.title});
        const prices = copies.map(copy=>copy.priceCents).filter(n=>Number.isSafeInteger(n) && n>0);
        if (prices.length) {
          target.fromPriceCents = Math.min(...prices);
          target.priceSource = "ebay";
        }
      } catch { /* Keep the paid label while eBay is unavailable. */ }
    }));
    return tiers;
  } catch (err) {
    /*
     * A failed read must not make the catalog look paid. Falling back to an
     * empty map means everything reads FREE, which is what the catalog was
     * before any of this existed — the same direction the rest of the system
     * fails in.
     */
    console.error("[access] tier map read failed:", err);
    return {};
  }
}

export function gameAccessTiers(): Promise<GameTierMap> {
  return unstable_cache(computeGameTiers, ["catalog-access-tiers-v3"], {
    revalidate: 300,
    // Shares the catalog tag: classifying a game in admin drops this with it.
    tags: ["catalog"],
  })();
}
