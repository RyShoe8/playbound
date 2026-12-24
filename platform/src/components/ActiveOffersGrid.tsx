"use client";

import { useMemo } from "react";
import { useProgressiveList } from "@/hooks/useProgressiveList";
import { Gift } from "@/components/icons";
import type { FreeOfferRecord } from "@/lib/freeOffers/types";
import { FreeGameCard } from "@/components/FreeGameCard";
import { EmptyHint } from "@/components/ui/bits";
import { useCompatibilityFilter } from "@/hooks/useCompatibilityFilter";
import { isGameCompatible } from "@/lib/compatibility/compatibility";
import { offerToGameLike } from "@/lib/freeOffers/compatibility";

export function ActiveOffersGrid({ offers, landscape = false }: { offers: FreeOfferRecord[]; landscape?: boolean }) {
  const { mode, device } = useCompatibilityFilter();

  const filteredOffers = useMemo(() => {
    if (mode === "all") return offers;
    return offers.filter((offer) => isGameCompatible(offerToGameLike(offer), device.type));
  }, [offers, mode, device.type]);
  // Giveaways appear in batches as the reader scrolls; no pagination.
  const { visible: shownOffers, sentinel } = useProgressiveList(filteredOffers, {
    resetKey: `${mode}|${filteredOffers.length}`,
  });

  if (filteredOffers.length === 0) {
    return (
      <EmptyHint icon={Gift}>
        <p className="font-semibold">
          {mode === "compatible" && offers.length > 0
            ? `No active promotions compatible with ${device.type === "desktop" ? "PC" : device.type === "macos" ? "Mac" : device.type === "linux" ? "Linux" : "mobile"}`
            : "No active promotions right now"}
        </p>
        <p className="text-xs">
          {mode === "compatible" && offers.length > 0
            ? "Switch Device Compatibility to All Games to view giveaways for all platforms."
            : "Check back soon! New giveaways are added weekly."}
        </p>
      </EmptyHint>
    );
  }

  return (
    <>
      <div className={landscape ? "phone-card-grid grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4" : "phone-card-grid grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"}>
        {shownOffers.map((offer) => (
          <div key={`${offer.store}-${offer.externalId}`} className="cv-card">
            <FreeGameCard offer={offer} landscape={landscape} className="w-full" />
          </div>
        ))}
      </div>
      {sentinel}
    </>
  );
}
