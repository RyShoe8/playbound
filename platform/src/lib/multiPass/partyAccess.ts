import { gameRequiresPurchase } from "@/lib/access/resolver";
import { needsPcDisc } from "@/lib/access/discOnly";
import type { Game } from "@/lib/data/types";
import type { GameTier } from "@/lib/access/tierMap";

export type Rights = {
  owned: string[];
  games: Array<{ slug: string; included: boolean }>;
};
export type PartyGame = Pick<Game, "slug" | "multiPassExclusive" | "access">;
export function canShowParty(
  game: PartyGame,
  tier: GameTier,
  standalone = false,
  rights?: Rights,
) {
  if (game.multiPassExclusive)
    return !!rights?.games.some((g) => g.slug === game.slug && g.included);
  if (standalone) return true;
  const required = game.access?.requiresGameSlugs ?? [];
  const paid =
    gameRequiresPurchase(game.access) ||
    needsPcDisc(game.slug) ||
    tier.priceSource === "ebay";
  if (
    !paid &&
    tier.tier === "FREE" &&
    !tier.requires.length &&
    !required.length &&
    !game.access?.requiredExternalGameName
  )
    return true;
  if (!rights) return false;
  const owns = (slug: string) => {
    const exclusive = rights.games.find((g) => g.slug === slug);
    return exclusive ? exclusive.included : rights.owned.includes(slug);
  };
  if (tier.requires.length)
    return tier.requires.every((r) => owns(r.slug || game.slug));
  if (required.length)
    return (
      required.every(owns) &&
      (!paid || game.access?.priceType === "FREE" || owns(game.slug))
    );
  return owns(game.slug);
}
