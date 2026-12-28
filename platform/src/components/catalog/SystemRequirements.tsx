import { Suspense } from "react";
import { GameHardwareCompatibility } from "@/components/hardware/GameHardwareCompatibility";
import type { Game } from "@/lib/data/types";
import type { Edition } from "@/lib/editionTypes";
import { externalPrerequisite } from "@/lib/editionInstalled";
import { hardwareFacts } from "@/lib/publicFacts/details";
import { pcCheckHtml, pcListing } from "../../../public/library-owned/pcCheck.mjs";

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
  return (
    <section id="system-requirements" className="game-panel game-specs scroll-mt-24">
      <h2>Will this game run?</h2>
      <Suspense fallback={<div className="pc-check" dangerouslySetInnerHTML={{__html: pcCheckHtml(listing)}} />}>
        <GameHardwareCompatibility key={edition?.slug ?? game.slug} gameSlug={game.slug} editionSlug={edition?.slug} listing={listing} />
      </Suspense>
    </section>
  );
}
