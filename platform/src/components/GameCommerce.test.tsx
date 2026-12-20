import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { Game } from "@/lib/data/types";
import { FREE_ACCESS } from "@/lib/access/types";
import { FREE_TIER } from "@/lib/access/tierMap";
import { GameCommerce, GetGameStoreButtons } from "./GameCommerce";

vi.mock("@/components/AccessTiersProvider", () => ({ useGameTier: () => FREE_TIER }));

const game = { slug: "example", title: "Example", access: FREE_ACCESS } as Game;
const affiliates = { eBay: { id: "test-account", param: "campid" } };

const copies = [{ id: "123", title: "Example PC CD", priceCents: 699, shippingCents: 0, url: "https://www.ebay.com/itm/123?campid=test-account", affiliate: true }];
describe("GameCommerce marketplace", () => {
  it("hides physical listings and fallback searches on free games, including owned games", () => {
    expect(renderToStaticMarkup(<GameCommerce copies={copies} game={game} affiliates={affiliates} />)).toBe("");
    expect(renderToStaticMarkup(<GameCommerce game={game} marketplaceOnly />)).toBe("");
    expect(renderToStaticMarkup(<GameCommerce game={{ ...game, access: undefined }} />)).toBe("");
  });

  it("ignores stale store offers on free games", () => {
    const offer = { retailer: "Store", url: "https://example.com", priceCents: 999,
      isActive: true, affiliate: false, lastCheckedAt: null, matchSource: "manual" as const };
    const free = { ...game, access: { ...FREE_ACCESS, offers: [offer] } };
    expect(renderToStaticMarkup(<GameCommerce game={free} />)).toBe("");
    expect(renderToStaticMarkup(<GetGameStoreButtons game={free} />)).toBe("");
  });

  it("keeps physical listings when paid base game assets are required", () => {
    const port = { ...game, access: { ...FREE_ACCESS, requiresBaseGameAssets: true } };
    const html = renderToStaticMarkup(<GameCommerce copies={copies} game={port} affiliates={affiliates} />);
    expect(html).toContain("Example PC CD");
    expect(html).toContain("campid=test-account");
    expect(html).toContain('rel="sponsored noopener noreferrer"');
    expect(html).toContain("may earn a commission");
  });

  it("shows a PC disc price for Crimson Skies without a digital offer",()=>{
    const paid={...game,slug:"crimson-skies",title:"Crimson Skies",access:{...FREE_ACCESS,priceType:"PAID" as const,purchaseRequired:true}};
    const html=renderToStaticMarkup(<GameCommerce game={paid} copies={[{...copies[0],priceCents:1495}]} />);
    expect(html).toContain("eBay · $14.95");
    expect(html).toContain("original PC disc");
    expect(html).not.toContain("free to play");
  });
  it("retains marketplace access for owned paid games without asking the owner to buy again", () => {
    const paid = { ...game, access: { ...FREE_ACCESS, priceType: "PAID" as const, purchaseRequired: true, qualifyingPriceCents: 999 } };
    const html = renderToStaticMarkup(<GameCommerce copies={copies} game={paid} affiliates={affiliates} marketplaceOnly />);
    expect(html).toContain("Example PC CD");
    expect(html).not.toContain("9.99");
    expect(html).not.toContain("To play Example");
    expect(html).not.toContain("available to play free");
  });
});

it("keeps tracked eBay search available without claiming a price or inventory", () => {
  const html = renderToStaticMarkup(<GameCommerce game={{...game, title: "A & B", access: { ...FREE_ACCESS, priceType: "PAID", purchaseRequired: true }}} affiliates={affiliates} marketplaceOnly />);
  expect(html).toContain("Search eBay for PC copies");
  expect(html).toContain("_nkw=A+%26+B+PC+game");
  expect(html).toContain("campid=test-account");
  expect(html).toContain('rel="sponsored noopener noreferrer"');
  expect(html).not.toContain("Includes listed US shipping");
});

it("does not send Firestorm players to Tiberian Sun discs", () => {
  const html = renderToStaticMarkup(<GameCommerce game={{...game, slug:"firestorm", title:"Firestorm", access: { ...FREE_ACCESS, priceType: "PAID", purchaseRequired: true }}} affiliates={affiliates} marketplaceOnly />);
  expect(html).not.toContain("eBay");
});
