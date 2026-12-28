import { Suspense } from "react";
import { GameHardwareCompatibility } from "@/components/hardware/GameHardwareCompatibility";
import type { Game } from "@/lib/data/types";
import type { Edition } from "@/lib/editionTypes";
import { externalPrerequisite } from "@/lib/editionInstalled";
import { hardwareFacts } from "@/lib/publicFacts/details";
import { pcCheckHtml, pcListing, type PcListing } from "../../../public/library-owned/pcCheck.mjs";

export function SystemRequirements({ game, edition, showDetails }: {
  game: Game;
  edition?: Edition;
  showDetails: boolean;
}) {
  const listing = pcListing(
    edition ? edition.requirements : game.systemRequirements,
    edition && !externalPrerequisite(edition) ? game.systemRequirements : undefined,
    showDetails ? hardwareFacts({game, edition}) : [],
    game.title
  );
  return <PerformancePanel gameSlug={game.slug} editionSlug={edition?.slug} listing={listing} />;
}

export function PerformancePanel({ gameSlug, editionSlug, modSlugs, listing, scope }: {
  gameSlug: string;
  editionSlug?: string;
  modSlugs?: string[];
  listing: PcListing;
  scope?: string;
}) {
  return (
    <section id="system-requirements" className="game-panel game-specs scroll-mt-24">
      <h2>Will this game run?</h2>
      {scope && <p className="pc-scope">{scope}</p>}
      <Suspense fallback={<div className="pc-check" dangerouslySetInnerHTML={{__html: pcCheckHtml(listing)}} />}>
        <GameHardwareCompatibility key={[gameSlug, editionSlug, ...(modSlugs ?? [])].join("/")} gameSlug={gameSlug} editionSlug={editionSlug} modSlugs={modSlugs} listing={listing} />
      </Suspense>
    </section>
  );
}
