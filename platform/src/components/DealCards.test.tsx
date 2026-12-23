import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import type { FreeOfferRecord } from "@/lib/freeOffers/types";
import { FreeGameCard } from "./FreeGameCard";
import { DiscountedGameCard } from "./DiscountedGameCard";

vi.mock("@/components/compatibility/useFilteredGames", () => ({ useIncompatibilityLabel: () => null }));

it("keeps partial and zero key counts on the deal and home cards", () => {
  const offer = {
    store: "alienware_arena", unmatchedTitle: "Example", platforms: ["Windows"],
    claimUrl: "https://example.org", offerType: "free_to_keep",
    metadata: { remainingKeysByRegion: { US: 7, CA: -1, GB: 0 } },
  } as unknown as FreeOfferRecord;
  for (const landscape of [true, false]) {
    const html = renderToStaticMarkup(<FreeGameCard offer={offer} landscape={landscape} />);
    expect(html).toContain("US <span>7</span>");
    expect(html).toContain("UK <span>0</span>");
    expect(html).not.toContain("CA <span>");
  }
  const noData = renderToStaticMarkup(<FreeGameCard offer={{...offer, metadata: {}}} />);
  expect(noData).not.toContain("Keys left");
});

it("puts a legible percent-off label on a discount independently of catalog matching", () => {
  const html = renderToStaticMarkup(<DiscountedGameCard game={{
    slug: null, title: "Example", tagline: null, coverImage: null, art: null, genres: [],
    contentType: "game", regularPriceCents: 1000, currentPriceCents: 50, currency: "USD",
    percentOff: 95, storeName: "GOG", storeKey: "gog", storeUrl: "https://example.org"
  }} />);
  expect(html).toContain('class="deal-saving">95% off');
});
