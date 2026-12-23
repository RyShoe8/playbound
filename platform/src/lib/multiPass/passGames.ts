import { listGames } from "@/lib/catalog";
import { loadHostingMarketing } from "@/lib/dedicatedHosting/marketing";
import { supportsLauncherParty } from "@/lib/multiplayer/support";
import { gameHolds, type PassGame } from "./passPlan";

/** Games a party can start together, with how many people each one holds. */
export async function passGames() {
  const [marketing, games] = await Promise.all([loadHostingMarketing(), listGames()]);
  const catalog = new Map(games.map((game) => [game.slug, game]));
  const list = marketing.partyGames.flatMap((party): PassGame[] => {
    const game = catalog.get(party.slug);
    if (!game || !supportsLauncherParty(game)) return [];
    return [{
      slug: game.slug,
      title: game.title,
      cover: game.coverImage || undefined,
      genres: (game.genres || []).filter(Boolean),
      words: [game.title, game.slug, ...party.editions].join(" ").toLowerCase(),
      holds: gameHolds(game.maxPlayers),
    }];
  });
  return { games: list, boost: marketing.boost, free: marketing.freePartySize };
}
