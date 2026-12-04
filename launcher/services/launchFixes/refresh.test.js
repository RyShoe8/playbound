"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { refreshEditionFixes } = require("./refresh");
const { checkCatalogFixes } = require("../../scripts/check-catalog-fixes");
const { reconcileCatalog, startupCatalog } = require("../catalogMerge");

test("installed editions receive changed and revoked recipes on Play", async () => {
  const base = { gameFixes: { args: [{ add: ["base"] }] }, cachedEditionFixes: { args: [{ add: ["old"] }] }, editionSlug: "enhanced" };
  const fresh = { args: [{ add: ["new"] }] };
  const result = await refreshEditionFixes({ ...base, loadEdition: async () => ({ installConfig: { playbound_installer: { fixes: fresh } } }) });
  assert.deepEqual(result.fixes, fresh);
  assert.equal(result.refreshed, true);
  const revoked = await refreshEditionFixes({ ...base, loadEdition: async () => ({ installConfig: { playbound_installer: {} } }) });
  assert.deepEqual(revoked.fixes, base.gameFixes);
  assert.equal(revoked.editionFixes, null);
});

test("offline editions retain the last successful recipe including revocations", async () => {
  for (const cachedEditionFixes of [null, { env: [{ name: "TEST", value: "yes" }] }]) {
    const result = await refreshEditionFixes({ cachedEditionFixes, editionSlug: "enhanced", loadEdition: async () => { throw new Error("offline"); } });
    assert.equal(result.refreshed, false);
    assert.deepEqual(result.editionFixes, cachedEditionFixes);
  }
});

test("all build paths reject incomplete migration, but permit explicit rollback", () => {
  assert.throws(() => checkCatalogFixes([{ slug: "holocure" }]), /holocure/);
  assert.throws(() => checkCatalogFixes([{ slug: "holocure", fixes: null }]), /holocure/);
  assert.throws(() => checkCatalogFixes([{ slug: "holocure", fixes: {} }]), /save recipes/);
  assert.doesNotThrow(() => checkCatalogFixes([{ slug: "holocure", fixes: { saves: false } }]));
  assert.doesNotThrow(() => checkCatalogFixes([{ slug: "another-game" }]));
});

test("revoked fixes do not reappear from the bundle, cache, or offline restart", () => {
  const bundled = [{ slug: "game", fixes: { args: [{ add: ["old"] }] } }];
  for (const fixes of [null, {}]) {
    const { games } = reconcileCatalog({ bundled, cached: bundled, remote: [{ slug: "game", fixes }] });
    assert.deepEqual(games[0].fixes, fixes);
    assert.deepEqual(startupCatalog({ bundled, cached: games })[0].fixes, fixes);
  }
});
