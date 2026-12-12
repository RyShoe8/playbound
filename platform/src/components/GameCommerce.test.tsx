import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { Game } from "@/lib/data/types";
import { FREE_ACCESS } from "@/lib/access/types";
import { FREE_TIER } from "@/lib/access/tierMap";
import { GameCommerce } from "./GameCommerce";

vi.mock("@/components/AccessTiersProvider", () => ({ useGameTier: () => FREE_TIER }));

const game = { slug: "example", title: "Example", access: FREE_ACCESS } as Game;
const affiliates = { eBay: { id: "test-account", param: "campid" } };

describe("GameCommerce marketplace", () => {
  it("offers a sponsored search on free games while explaining that purchase is optional", () => {
    const html = renderToStaticMarkup(<GameCommerce game={game} affiliates={affiliates} />);
    expect(html).toContain("Search eBay");
    expect(html).toContain("campid=test-account");
    expect(html).toContain('rel="sponsored noopener noreferrer"');
    expect(html).toContain("purchase is optional");
    expect(html).toContain("may earn a commission");
    expect(html).not.toContain("Get Game —");
  });

  it("retains marketplace access for owned paid games without asking the owner to buy again", () => {
    const paid = { ...game, access: { ...FREE_ACCESS, priceType: "PAID" as const, purchaseRequired: true, qualifyingPriceCents: 999 } };
    const html = renderToStaticMarkup(<GameCommerce game={paid} affiliates={affiliates} marketplaceOnly />);
    expect(html).toContain("Search eBay");
    expect(html).not.toContain("9.99");
    expect(html).not.toContain("To play Example");
    expect(html).not.toContain("available to play free");
  });
});
