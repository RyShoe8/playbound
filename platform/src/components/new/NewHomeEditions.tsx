"use client";

import Link from "next/link";
import type { HomeCardGame } from "@/lib/discoverListing";
import type { Edition } from "@/lib/editionTypes";
import { GameArt, POSTER_ART_SIZES } from "@/components/GameArt";
import { useFilteredGames } from "@/components/compatibility/useFilteredGames";
import { useCompatibilityFilter } from "@/hooks/useCompatibilityFilter";
import { isEditionCompatible } from "@/lib/compatibility/compatibility";
import { editionPagePath } from "@/lib/editionRedirects";

/**
 * The handful of edition fields the card reads. The page used to send whole
 * Edition documents — long description, FAQ, steps, credits — for 24
 * candidates, most of it never rendered, in the page payload of the busiest
 * route on the site.
 */
export type HomeCardEdition = Pick<Edition, "id" | "slug" | "name" | "shortDescription" | "platforms" | "virtual"> & {
  branding: Pick<Edition["branding"], "heroImage" | "logo">;
};

export function NewHomeEditions({ candidates, title }: { candidates: { game: HomeCardGame; edition: HomeCardEdition }[]; title?: string }) {
  const accessible = new Set(useFilteredGames(candidates.map(c => c.game)).map(g => g.slug));
  const { mode, device } = useCompatibilityFilter();
  const visible = candidates.filter(({ game, edition }) => accessible.has(game.slug) &&
    (mode === "all" || isEditionCompatible(edition, game, device.type))).slice(0, title ? 24 : 8);
  if (!visible.length) return null;
  return <section><div className="new-section-heading"><h2>{title ?? "Newest Editions"}</h2><Link href={title ? "/discover" : "/editions"}>See all</Link></div>
    <div className="new-card-grid">{visible.map(({ game, edition }) => <Link key={edition.id} className="new-panel home-edition overflow-hidden" href={editionPagePath(game.slug, edition)}>
      <GameArt game={{ ...game, title: edition.name, coverImage: edition.branding.heroImage || edition.branding.logo || game.coverImage }} showTitle={false} className="aspect-video" sizes={POSTER_ART_SIZES} />
      <div className="new-pad">{!edition.virtual && <p className="new-eyebrow">{game.title}</p>}<h3>{edition.name}</h3><p className="line-clamp-2">{edition.shortDescription}</p></div>
    </Link>)}</div>
  </section>;
}
