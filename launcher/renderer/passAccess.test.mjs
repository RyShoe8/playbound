import { test } from "node:test";
import assert from "node:assert/strict";
import { partyAllowed } from "./passAccess.mjs";
const game = { slug: "example", accessTier: "VALUE" };
const account = {
  connected: true,
  entitlements: { owned: ["example"], games: [] },
};
test("only free or owned titles have a party action", () => {
  assert.equal(partyAllowed({ ...game, accessTier: "FREE" }), true);
  assert.equal(
    partyAllowed({
      ...game,
      accessTier: "FREE",
      commerce: { requiresPurchase: true },
    }),
    false,
  );
  assert.equal(partyAllowed({ ...game, saved: true }), false);
  assert.equal(partyAllowed(game, account), true);
  assert.equal(partyAllowed(game, null, true), true);
});
test("standalone releases do not unlock dependent editions", () => {
  const edition = { slug: "port", isStandalone: true };
  assert.equal(partyAllowed(game, null, false, edition), true);
  assert.equal(
    partyAllowed(game, null, false, { ...edition, requiresBaseGame: true }),
    false,
  );
  assert.equal(
    partyAllowed(game, null, false, { ...edition, installMethod: "steam" }),
    false,
  );
});
test("installed exclusives require current rights", () => {
  const title = { ...game, multiPassExclusive: true };
  assert.equal(partyAllowed(title, account, true), false);
  assert.equal(
    partyAllowed(title, {
      connected: true,
      entitlements: { games: [{ slug: game.slug, included: true }] },
    }),
    true,
  );
});
import { exclusiveAccess } from "./passAccess.mjs";
test("membership states never confuse expired installations with a permanent purchase", () => {
  const player = { connected: true };
  assert.equal(exclusiveAccess(game.slug, null), "signed-out");
  assert.equal(exclusiveAccess(game.slug, player), "checking");
  player.entitlements = { error: true };
  assert.equal(exclusiveAccess(game.slug, player), "unavailable");
  const item = { slug: game.slug, included: true };
  player.entitlements = { games: [item] };
  assert.equal(exclusiveAccess(game.slug, player), "included");
  item.included = false;
  assert.equal(exclusiveAccess(game.slug, player), "locked");
  item.owned = true;
  item.included = true;
  assert.equal(exclusiveAccess(game.slug, player), "owned");
});
test("dependent editions check every requirement and refresh private access", () => {
  const release = { ...game, partyRequirements: ["commercial", "private"] };
  const rights = {
    owned: ["commercial", "private"],
    games: [{ slug: "private", included: false }],
  };
  const player = { connected: true, entitlements: rights };
  assert.equal(partyAllowed(release, player, true), false);
  rights.games[0].included = true;
  assert.equal(partyAllowed(release, player), true);
  rights.owned = [];
  assert.equal(partyAllowed(release, player), false);
});
