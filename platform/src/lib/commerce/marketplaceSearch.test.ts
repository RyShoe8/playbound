import { describe, expect, it } from "vitest";
import { isPhysicalCopy, gameTarget, physicalCopyLink, parsePhysicalCopies } from "./marketplaceSearch";
import { toLauncherCommerce } from "@/lib/launcherCommerce";
import { FREE_ACCESS } from "@/lib/access/types";

const game = { slug: "test-game", title: "King's Quest & Friends + II", access: FREE_ACCESS };

const item = { id: "123456789012", title: "Example PC", priceCents: 699, shippingCents: 0 };
describe("eBay physical listings", () => {
  it("extracts the account from a full affiliate link with blank template and query param", () => {
    const search = physicalCopyLink(game.slug, item, { eBay: {
      id: "https://www.ebay.com/itm/123?campid=5331234567&mkcid=1", param: "", template: "",
    } });
    const url = new URL(search.url);
    expect(url.searchParams.get("campid")).toBe("5331234567");
    expect(url.pathname).toBe("/itm/" + item.id);
    expect(search.affiliate).toBe(true);
  });

  it("does not put an unresolved shortened link into campid", () => {
    const search = physicalCopyLink(game.slug, item, { eBay: { id: "https://ebay.us/example" } });
    expect(search.affiliate).toBe(false);
    expect(new URL(search.url).searchParams.has("campid")).toBe(false);
  });
  it("links directly to the listing and uses the configured campaign with required EPN fields", () => {
    const search = physicalCopyLink(game.slug, item, { eBay: { id: "test-campaign", param: "campid" } });
    const url = new URL(search.url);
    expect(url.hostname).toBe("www.ebay.com");
    expect(url.pathname).toBe("/itm/" + item.id);
    expect(url.searchParams.get("campid")).toBe("test-campaign");
    expect(url.searchParams.get("mkevt")).toBe("1");
    expect(url.searchParams.get("mkcid")).toBe("1");
    expect(url.searchParams.get("mkrid")).toBe("711-53200-19255-0");
    expect(url.searchParams.get("toolid")).toBe("10001");
    expect(url.searchParams.get("customid")).toBe("playbound-website-test-game");
    expect(search.affiliate).toBe(true);
  });

  it("does not invent an account or claim affiliation when configuration is absent", () => {
    const search = physicalCopyLink(game.slug, item);
    expect(search.affiliate).toBe(false);
    expect(new URL(search.url).searchParams.has("campid")).toBe(false);
  });

  it("uses the saved tracking template and keeps the item destination", () => {
    const search = physicalCopyLink(game.slug, item, { eBay: {
      template: "https://rover.ebay.com/rover/1/711-53200-19255-0/1?campid=test-account&mpre={url}",
    } }, "launcher");
    const outer = new URL(search.url);
    expect(outer.searchParams.get("campid")).toBe("test-account");
    const target = new URL(outer.searchParams.get("mpre")!);
    expect(target.pathname).toBe("/itm/" + item.id);
    expect(target.searchParams.get("utm_medium")).toBe("launcher");
  });

  it("adds physical listings for free games without changing purchase requirements, offers, or prices", () => {
    const commerce = toLauncherCommerce(game, null, {}, [physicalCopyLink(game.slug, item, { eBay: { id: "test-account" } })]);
    expect(commerce.requiresPurchase).toBe(false);
    expect(commerce.buy).toBeNull();
    expect(commerce.sources).toEqual([]);
    expect(commerce.fromPriceCents).toBeNull();
    expect(commerce.physicalCopies).toHaveLength(1);
    expect(commerce.physicalCopies[0]).toHaveProperty("priceCents", 699);
    expect(new URL(commerce.physicalCopies[0].url).searchParams.get("campid")).toBe("test-account");
  });

  it("filters unrelated games, digital keys, incomplete copies and unknown delivery, then ranks distinct totals", () => {
    const card = (id: number, price: string, ship = "Free shipping", title = "SimCity 2000 PC") =>
      `<li class="s-card" data-listingid=111111111${id}><div class=s-card__title><span>${title}</span></div><span class="s-card__price">$${price}</span> ${ship}</li>`;
    const html = [
      card(1, "2.00", "+$7.00 delivery"), card(2, "4.49"), card(2, "4.49"), card(3, "1.99", "+$1.00 delivery"),
      card(4, "0.99", "Free delivery", "SimCity 2000 PC key"), card(5, "1.00", "Free delivery", "SimCity 3000 PC"),
      card(6, "1.00", "Free shipping", "SimCity 2000 PC case only"), card(7, "1.00", "unknown"),
    ].join("");
    expect(parsePhysicalCopies(html, "SimCity 2000").map(c => c.priceCents)).toEqual([299,449]);
    expect(parsePhysicalCopies("", "SimCity 2000")).toEqual([]);
    expect(parsePhysicalCopies(card(8, "3.99", "Free delivery", "Doom II PC"), "Doom")).toEqual([]);
    expect(parsePhysicalCopies(card(9, "3.99", "Free delivery", "Freedoom PC"), "Doom")).toEqual([]);
  });
});

it.each([
  ["StarCraft", "StarCraft II: Wings of Liberty (Microsoft Windows, 2010) Star Craft Disc Only"],
  ["StarCraft", "StarCraft 2 PC - Star Craft Disc Only"],
  ["StarCraft", "StarCraft Brood War PC CD-ROM"],
  ["StarCraft", "1999 PC GAME STARCRAFT expansion set BROOD WAR"],
  ["RollerCoaster Tycoon", "RollerCoaster Tycoon: Corkscrew Follies (PC) DISC ONLY"],
  ["RollerCoaster Tycoon", "Loopy Landscapes RollerCoaster Tycoon PC"],
  ["The Elder Scrolls III: Morrowind", "The Elder Scrolls III: Morrowind PC, 2003 Disc Only TES Construction Set"],
  ["Example", "Example PC expansion set"],
])("rejects non-base listings for %s (%s)", (game, title) => {
  expect(isPhysicalCopy(title, gameTarget(game))).toBe(false);
});
it.each([
  ["Star Wars™: Jedi Knight™ II", "Jedi Outcast PC CD"],
  ["STAR WARS™ Knights of the Old Republic™ II: The Sith Lords™", "Star Wars KOTOR 2 PC"],
  ["Heroes of Might and Magic III: Complete", "HOMM 3 Complete PC"],
  ["The Elder Scrolls III: Morrowind", "TES 3 Morrowind PC"],
  ["Deus Ex GOTY Edition", "Deus Ex Game of the Year PC"],
  ["Villagers & Heroes", "Villagers and Heroes PC"],
  ["Thief™ 2: The Metal Age", "Thief II PC"],
  ["Caesar 3", "Caesar III PC"],
  ["Final Fantasy XI", "Final Fantasy 11 PC"],
])("matches the same release of %s under %s", (game, listing) => {
  expect(isPhysicalCopy(listing, gameTarget(game))).toBe(true);
});

it.each([
  ["League of Legends", "League of Legends Wild Rift PC"],
  ["Warframe", "Warframe Mobile PC"],
  ["The Elder Scrolls III: Morrowind", "Morrowind Bloodmoon PC"],
  ["Star Wars™: Jedi Knight™ II", "Jedi Academy PC"],
  ["STAR WARS™: Knights of the Old Republic", "Star Wars KOTOR II PC"],
  ["The Elder Scrolls III: Morrowind", "Morrowind Construction Set PC"],
  ["Deus Ex GOTY Edition", "Deus Ex Invisible War PC"],
  ["Heroes of Might and Magic III: Complete", "HOMM 3 PC"],
])("does not substitute a different release for %s", (game, listing) => {
  expect(isPhysicalCopy(listing, gameTarget(game))).toBe(false);
});

it("still matches a numbered game and a base game with a split title", () => {
  expect(isPhysicalCopy("StarCraft II PC", gameTarget("StarCraft II"))).toBe(true);
  expect(isPhysicalCopy("Star Craft PC CD-ROM Blizzard 1998", gameTarget("StarCraft"))).toBe(true);
});
