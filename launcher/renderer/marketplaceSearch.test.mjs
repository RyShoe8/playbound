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
