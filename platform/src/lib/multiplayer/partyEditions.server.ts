import type { Game } from "@/lib/data/types";
import { listEditionsForGames } from "@/lib/editions";
import { ensureCatalogIntegrations } from "@/lib/integrations/overlayLoader";

/** Even a cached catalog needs the current integration overrides before deciding eligibility. */
export async function partyEditionsForGames(games: Game[]) {
  const online = Boolean(process.env.MONGODB_URI);
  const [editions] = await Promise.all([
    listEditionsForGames(games, { includeInactive: false, strictBatch: online }),
    online && ensureCatalogIntegrations(),
  ]);
  return editions;
}
