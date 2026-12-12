import assert from "node:assert/strict";
import { test } from "node:test";

globalThis.window = { playbound: {} };
const { buildGameCommerceHtml } = await import("./views/detail.js");

test("free games display optional eBay search without a purchase price", () => {
  const html = buildGameCommerceHtml({ title: "Example", commerce: {
    requiresPurchase: false,
    marketplaceSearches: [{ label: "Search eBay", url: "https://www.ebay.com/sch/i.html?campid=test", affiliate: true }],
  } });
  assert.match(html, /Search eBay/);
  assert.match(html, /purchase is optional/);
  assert.match(html, /may earn a commission/);
  assert.doesNotMatch(html, /detail-commerce-amount|Get Game —/);
});

test("older API responses remain supported and search labels and URLs are escaped", () => {
  assert.equal(buildGameCommerceHtml({ commerce: { requiresPurchase: false } }), "");
  const html = buildGameCommerceHtml({ commerce: {
    requiresPurchase: true,
    marketplaceSearches: [{ label: '<img src=x>', url: 'https://example.com/" onclick="bad' }],
  } });
  assert.doesNotMatch(html, /<img| onclick="bad/);
  assert.match(html, /&lt;img/);
});
