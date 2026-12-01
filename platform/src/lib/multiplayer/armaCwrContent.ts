import { getGame } from "@/lib/catalog";
import { listEditionsForGame } from "@/lib/editions";
import { listMods } from "@/lib/mods";
export const CWR_GAME = "arma-cold-war-assault-remastered";
export type CwrContentOption = { key: string; label: string; editionSlug: string; modSlugs: string[] };
const approvedMods = ["arma-cwr-mfcti", "arma-cwr-ww4", "arma-cwr-ffur", "arma-cwr-amazing-animation"];

/** Availability comes from the curated catalog, never from installed files. */
export async function availableCwrContent(includeTesting: boolean): Promise<CwrContentOption[]> {
  const game = await getGame(CWR_GAME, { includeTesting });
  if (!game) return [];
  const [editions, mods] = await Promise.all([
    listEditionsForGame(game, { includeInactive: false }),
    listMods({ baseGameSlug: CWR_GAME, includeTesting, view: "card" }),
  ]);
  return [
    { key:"official", label:"Remastered — base game", editionSlug:"official", modSlugs:[] },
    ...editions.filter(e => ["fdfmod","csla-ii"].includes(e.slug) && e.visibility !== "hidden" && e.status === "active")
      .map(e => ({key:e.slug,label:e.name,editionSlug:e.slug,modSlugs:[]})),
    ...mods.filter(m => approvedMods.includes(m.slug)).map(m => ({key:m.slug,label:m.title,editionSlug:"official",modSlugs:[m.slug]})),
  ];
}
