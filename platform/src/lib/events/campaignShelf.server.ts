import dbConnect from "@/lib/db";
import ImportedDeviceLibrary from "@/lib/models/ImportedDeviceLibrary";
import LibraryEntry from "@/lib/models/LibraryEntry";
import { getGame } from "@/lib/catalog";
import { getDiscoveryContext } from "@/lib/access/discover";
import { filterBySlugAccess } from "@/lib/access/discoveryMode";
import { tierFor } from "@/lib/access/tierMap";
import { ownedSources } from "@/lib/library/ownedSources";
import type { CampaignShelf } from "../../../public/library-owned/campaignBrowse.mjs";
import { previewCards,visibleCampaigns } from "../../../public/library-owned/campaignSamples.mjs";

const slugs = [...new Set(previewCards.map(card => card.slug))];
type Row = { gameSlug: string; installed?: boolean; source?: string };

/**
 * Which campaign games this player already has. An edition counts as its game:
 * the campaign opens the edition it needs. A store redirect is only a guess
 * that somebody installed something, so it never says "Installed".
 */
export async function ownedCampaignGames(userId: string): Promise<Omit<CampaignShelf, "paid">> {
  await dbConnect();
  const [rows, devices, stores] = await Promise.all([
    LibraryEntry.find({ userId, gameSlug: { $in: slugs }, $or: [{ installed: true }, { saved: true }, { "savedEditions.0": { $exists: true } }] })
      .select("gameSlug installed source -_id").lean<Row[]>(),
    ImportedDeviceLibrary.find({ userId, "games.slug": { $in: slugs } }).select("games.slug -_id").lean<{ games: { slug: string }[] }[]>(),
    // Read what is stored. Opening this page must not wait for Steam.
    ownedSources(userId, false).catch(() => ({ libraries: [] })),
  ]);
  const installed = new Set(rows.filter(row => row.installed && row.source !== "store_redirect").map(row => row.gameSlug));
  const owned = new Set([
    ...rows.map(row => row.gameSlug),
    ...devices.flatMap(device => device.games.map(game => game.slug)),
    ...stores.libraries.flatMap(library => library.games.map(game => game.catalogSlug)),
  ]);
  return { installed: slugs.filter(slug => installed.has(slug)), owned: slugs.filter(slug => owned.has(slug) && !installed.has(slug)) };
}

export type CampaignCatalog = { shelf: CampaignShelf; covers: Record<string, string>; visible: string[]; signedIn: boolean };

/** Everything the campaign list needs to put this player's own games first. */
export async function campaignCatalog(userId?: string, testing=false): Promise<CampaignCatalog> {
  const available=[...new Set(visibleCampaigns(testing).map(card=>card.slug))];
  const [{ mode, tiers }, games, own] = await Promise.all([
    getDiscoveryContext(),
    Promise.all(available.map(slug => getGame(slug))),
    // The page is still useful without a library, so never fail it for one.
    userId ? ownedCampaignGames(userId).catch(error => { console.error("[campaigns] library read failed:", error); return null; }) : null,
  ]);
  return {
    signedIn: Boolean(userId),
    visible: filterBySlugAccess(available, mode, tiers, slug => slug),
    covers: Object.fromEntries(games.flatMap(game => game?.coverImage ? [[game.slug, game.coverImage]] : [])),
    shelf: { installed: own?.installed.filter(s=>available.includes(s)) ?? [], owned: own?.owned.filter(s=>available.includes(s)) ?? [], paid: available.filter(slug => tierFor(tiers, slug).tier === "VALUE") },
  };
}
