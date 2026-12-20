import { connection } from "next/server";
import { listGames } from "@/lib/catalog";
import { settleWithLimit } from "@/lib/settleWithLimit";
import { hasServerProvider, listServersForGame } from "@/lib/servers/registry";
import { populationSummary } from "@/lib/servers/populationSummary";
import { ensureCatalogIntegrations } from "@/lib/integrations/overlayLoader";
import { listAllJoinableCommunityServers } from "@/lib/communityHosting/discovery";
import { SITE_URL } from "@/lib/site";

type GameServerSummary = {
  slug: string;
  title: string;
  supported: boolean;
  serverCount: number;
  playerCount: number | null;
  license: string;
  url: string;
};

/**
 * Public, documented snapshot of live multiplayer activity across the catalog.
 *
 * Genuinely unique data — nobody else publishes normalised player counts for
 * free open-source games in one place. Being the only source of a verifiable,
 * dated dataset is one of the strongest routes to citation and inbound links,
 * so this is deliberately open and CORS-enabled.
 */
export async function GET() {
  // Resolve live populations at request time. The shared five-minute HTTP cache controls freshness.
  await connection();
  const games = await listGames();
  await ensureCatalogIntegrations();
  const multiplayer = games.filter((g) => g.launchMethods.includes("server") || hasServerProvider(g.slug));
  // One community-server read for the whole list, not one query per game.
  const hostedSnapshot = await listAllJoinableCommunityServers().catch(() => undefined);

  // A few upstream lists at a time; all at once expired every timeout together.
  const settled = await settleWithLimit(multiplayer, 6,
    async (game): Promise<GameServerSummary> => {
      const result = await listServersForGame(game.slug, hostedSnapshot);
      return {
        slug: game.slug,
        title: game.title,
        supported: Boolean(result.supported),
        ...populationSummary(result),
        license: game.license,
        url: `${SITE_URL}/games/${game.slug}/servers`,
      };
    }
  );

  const rows: GameServerSummary[] = [];
  for (const result of settled) {
    if (result.status === "fulfilled") rows.push(result.value);
  }
  rows.sort((a, b) => (b.playerCount ?? -1) - (a.playerCount ?? -1));

  return Response.json(
    {
      source: `PlayBound (${SITE_URL})`,
      documentation: `${SITE_URL}/llms.txt`,
      license: "CC BY 4.0 — attribution to PlayBound required",
      fetchedAt: new Date().toISOString(),
      totals: {
        games: rows.length,
        servers: rows.reduce((sum, g) => sum + g.serverCount, 0),
        players: rows.reduce((sum, g) => sum + (g.playerCount ?? 0), 0),
        gamesWithKnownCounts: rows.filter(g => g.playerCount !== null).length,
        gamesWithUnavailableCounts: rows.filter(g => g.playerCount === null).length,
      },
      games: rows,
    },
    {
      headers: {
        "cache-control": "public, max-age=300, s-maxage=300",
        "access-control-allow-origin": "*",
      },
    }
  );
}
