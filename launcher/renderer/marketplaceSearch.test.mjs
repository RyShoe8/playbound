import assert from "node:assert/strict";
import { test } from "node:test";

globalThis.window = { playbound: {} };
const { buildGameCommerceHtml } = await import("./views/detail.js");

test("free games display optional physical listings without a purchase price", () => {
  const html = buildGameCommerceHtml({ title: "Example", commerce: {
    requiresPurchase: false,
    physicalCopies: [{ priceCents: 699, title: "SimCity PC", url: "https://www.ebay.com/itm/123456789?campid=test", affiliate: true }],
  } });
  assert.match(html, /SimCity PC/);
  assert.match(html, /purchase is optional/);
  assert.match(html, /may earn a commission/);
  assert.doesNotMatch(html, /detail-commerce-amount|Get Game —/);
});

test("older API responses remain supported and physical listing labels and URLs are escaped", () => {
  assert.equal(buildGameCommerceHtml({ commerce: { requiresPurchase: false } }), "");
  const html = buildGameCommerceHtml({ commerce: {
    requiresPurchase: true,
    physicalCopies: [{ priceCents: 699, title: '<img src=x>', url: 'https://example.com/" onclick="bad' }],
  } });
  assert.doesNotMatch(html, /<img| onclick="bad/);
  assert.match(html, /&lt;img/);
});

test("a store sale shows the struck-through usual price and a percent-off badge", () => {
  const html = buildGameCommerceHtml({ title: "Bang Average Football", commerce: {
    requiresPurchase: true,
    buy: { retailer: "Steam", url: "https://store.steampowered.com/app/1", priceCents: 1199, listPriceCents: 1999, percentOff: 40 },
    sources: [{ retailer: "Steam", url: "https://store.steampowered.com/app/1", priceCents: 1199, listPriceCents: 1999, percentOff: 40 }],
  } });
  assert.match(html, /detail-commerce on-sale/);
  assert.match(html, /On sale at Steam · 40% off/);
  assert.match(html, /<s[^>]*>\$19\.99<\/s>/);
  assert.match(html, /−40%/);
});

test("no sale markup at full price", () => {
  const html = buildGameCommerceHtml({ title: "Example", commerce: {
    requiresPurchase: true,
    buy: { retailer: "Steam", url: "https://store.steampowered.com/app/1", priceCents: 1999 },
    sources: [],
  } });
  assert.doesNotMatch(html, /on-sale|sale-badge|<s[ >]/);
});

test("an owned game shows In Library instead of a price", () => {
  const detail = { title: "Paid", commerce: { requiresPurchase: true, buy: { url: "https://store.example/x", priceCents: 1999 } } };
  const owned = buildGameCommerceHtml(detail, { owned: true });
  assert.match(owned, /In Library/);
  assert.doesNotMatch(owned, /\$19\.99|Get Game/);
  const notOwned = buildGameCommerceHtml(detail);
  assert.match(notOwned, /Get Game/);
  assert.match(notOwned, /Add to Library/);
  assert.doesNotMatch(notOwned, /does not sell this game/);
});

test("an owned game keeps its eBay physical copies, like the website", () => {
  const copies = [{ priceCents: 1499, title: "StarCraft PC CD-ROM", url: "https://www.ebay.com/itm/123456789", affiliate: false }];
  const paid = buildGameCommerceHtml(
    { title: "Paid", commerce: { requiresPurchase: true, buy: { url: "https://store.example/x", priceCents: 1999 }, physicalCopies: copies } },
    { owned: true }
  );
  assert.match(paid, /In Library/);
  assert.match(paid, /Physical copies · eBay/);
  assert.match(paid, /StarCraft PC CD-ROM/);
  assert.doesNotMatch(paid, /\$19\.99|Get Game/);
  const free = buildGameCommerceHtml({ title: "Free", commerce: { requiresPurchase: false, physicalCopies: copies } }, { owned: true });
  assert.match(free, /StarCraft PC CD-ROM/);
  assert.equal(buildGameCommerceHtml({ title: "Free", commerce: { requiresPurchase: false } }, { owned: true }), "");
});

test("a Mac launcher shows the Mac listings, others the PC ones", () => {
  const detail = { title: "Myst", commerce: {
    requiresPurchase: false,
    physicalCopies: [{ priceCents: 600, title: "Myst PC CD-ROM", url: "https://www.ebay.com/itm/111111111" }],
    physicalCopiesMac: [{ priceCents: 800, title: "Myst Mac CD-ROM", url: "https://www.ebay.com/itm/222222222" }],
  } };
  assert.match(buildGameCommerceHtml(detail), /Myst PC CD-ROM/);
  globalThis.window.playbound.platform = { getOS: () => "macos" };
  try {
    const mac = buildGameCommerceHtml(detail);
    assert.match(mac, /Myst Mac CD-ROM/);
    assert.doesNotMatch(mac, /Myst PC CD-ROM/);
  } finally {
    delete globalThis.window.playbound.platform;
  }
});

test("search remains available to owners when eBay inventory is unavailable", () => {
  const commerce = { requiresPurchase: false, ebaySearch: { pc: { url: "https://www.ebay.com/sch/i.html?_nkw=Example+PC", affiliate: true }, mac: { url: "https://www.ebay.com/sch/i.html?_nkw=Example+Mac" } } };
  const prior = window.playbound.platform;
  try {
    for (const [os, label] of [["windows","PC"],["linux","PC"],["macos","Mac"]]) {
      window.playbound.platform = { getOS: () => os };
      const html = buildGameCommerceHtml({ title:"Example", commerce }, {owned:true});
      assert.ok(html.includes("Search eBay for " + label + " copies"));
      assert.ok(html.includes("Example+" + label));
      assert.doesNotMatch(html, /Includes listed US shipping/);
    }
  } finally { window.playbound.platform = prior; }
});
