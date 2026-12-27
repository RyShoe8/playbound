"use client";

import { useMemo } from "react";
import { Gift } from "@/components/icons";
import type { FreeOfferRecord } from "@/lib/freeOffers/types";
import { CatalogShelf } from "@/components/catalog/CatalogShelf";
import { FreeGameCard } from "@/components/FreeGameCard";
import { Badge } from "@/components/ui/bits";
import { useCompatibilityFilter } from "@/hooks/useCompatibilityFilter";
import { isGameCompatible } from "@/lib/compatibility/compatibility";
import { offerToGameLike } from "@/lib/freeOffers/compatibility";

export function FreeGamesSectionClient({ offers, diversifyStores = false }: { offers: FreeOfferRecord[]; diversifyStores?: boolean }) {
  const { mode, device } = useCompatibilityFilter();

  const filteredOffers = useMemo(() => {
    if (mode === "all") return offers;
    return offers.filter((offer) => isGameCompatible(offerToGameLike(offer), device.type));
  }, [offers, mode, device.type]);

  if (filteredOffers.length === 0) {
    // If all active giveaways are incompatible with current device and mode is "compatible",
    // gracefully hide the section on the homepage.
    return null;
  }

  const displayed = diversifyStores ? interleaveStores(filteredOffers) : filteredOffers;
  return (
    <section id="free-games-this-week">
      <CatalogShelf label="free games" trackClassName="phone-shelf -mx-1 flex snap-x items-stretch gap-4 overflow-x-auto px-1 pt-1 pb-2"
        heading={<div className="new-section-heading">
          <div>
            <Badge tone="play" className="mb-2">
              <Gift className="size-3" /> Free Games
            </Badge>
            <h2 className="text-xl font-bold tracking-tight">
              Free Games This Week
            </h2>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Claim these games before their free offers expire.
            </p>
          </div>
          <a href="/deals?type=free">See all</a>
        </div>}>
        {displayed.map((offer) => (
          <FreeGameCard
            key={`${offer.store}-${offer.externalId}`}
            offer={offer}
          />
        ))}
      </CatalogShelf>
    </section>
  );
}

/** Round-robin active stores so a large giveaway feed cannot bury the others. */
function interleaveStores(offers: FreeOfferRecord[]): FreeOfferRecord[] {
  const groups = new Map<string, FreeOfferRecord[]>();
  for (const offer of offers) groups.set(offer.store, [...(groups.get(offer.store) || []), offer]);
  const result: FreeOfferRecord[] = [];
  for (let i = 0; result.length < offers.length; i++) {
    for (const group of groups.values()) if (group[i]) result.push(group[i]);
  }
  return result;
}
