"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { route } = require("./repository-checks.cjs");
const { selectTests } = require("./related-launcher-tests.cjs");
const { buildPlan } = require("./launcher-build-plan.cjs");
const { version } = require("../../launcher/package.json");

function jobs(...paths) {
  const { platform, launcher, host } = route(paths);
  return [platform && "platform", launcher.length && "launcher", host && "host"].filter(Boolean);
}

test("changes select only the affected jobs, including both sides of moves", () => {
  assert.deepEqual(jobs("launcher/docs/building.md", "docs/plan.md", "README.md"), []);
  assert.deepEqual(jobs("platform/src/app/game-page.css"), ["platform"]);
  assert.deepEqual(jobs("platform/src/lib/gameHost/installationCoverage.test.ts"), ["platform"]);
  assert.deepEqual(jobs("launcher/renderer/views/detail.js"), ["launcher"]);
  assert.deepEqual(jobs("platform/game-host/roomRestart.js"), ["host"]);
  assert.deepEqual(jobs("self-hosted/ci/connector_test.py"), ["host"]);
  assert.deepEqual(jobs("launcher/renderer/app.js", "platform/public/app.js"), ["platform", "launcher"]);
  assert.deepEqual(jobs("unknown.config.js"), ["platform", "launcher", "host"]);
});

test("shared contracts keep their consumers covered", () => {
  assert.deepEqual(jobs("platform/src/lib/artwork/links.json"), ["platform", "launcher"]);
  assert.deepEqual(jobs("platform/game-host/dedicatedRecipes.js"), ["platform", "host"]);
  assert.deepEqual(jobs("platform/game-host/recipes.js"), ["platform", "launcher", "host"]);
  assert.deepEqual(jobs("launcher/services/selfHosted/games.json"), ["platform", "launcher", "host"]);
  assert.deepEqual(jobs("launcher/services/saveLocations.js"), ["platform", "launcher"]);
  for (const path of ["src/app/api/events/[id]/route.ts", "src/app/api/friends/message/route.ts",
    "src/lib/events/partyPreparation.ts", "src/lib/events/friendPlan.ts", "src/lib/devices/transfer.ts",
    "src/lib/entitlements/pool.ts", "src/lib/friends/availabilityService.ts", "scripts/smoke-party-plans.cjs",
    "src/lib/discoverListing.ts", "src/lib/editionListing.ts", "src/components/DiscoveryPick.tsx",
    "src/components/SearchGameResults.tsx", "scripts/smoke-discovery-pick.cjs"]) {
    assert.deepEqual(jobs("platform/" + path), ["platform", "launcher"], path);
  }
  assert.deepEqual(jobs("platform/public/library-owned/storeModel.mjs"), ["platform", "launcher"]);
  assert.deepEqual(jobs("platform/src/components/DiscoverFilters.tsx"), ["platform", "launcher"]);
  assert.deepEqual(jobs("launcher/renderer/views/catalogToolbar.js"), ["platform", "launcher"]);
  assert.deepEqual(jobs("launcher/renderer/views/serversPage.js"), ["platform", "launcher"]);
  assert.deepEqual(jobs("launcher/renderer/hosting-flow.css"), ["platform", "launcher"]);
  assert.deepEqual(jobs("launcher/renderer/views/hostGames.js"), ["platform", "launcher"]);
  assert.deepEqual(jobs(".github/scripts/hosting-shared.json"), ["platform"]);
  assert.deepEqual(jobs("platform/src/app/achievements.css"), ["platform", "launcher"]);
  assert.deepEqual(jobs("docs/cloud-save-candidates.json"), ["platform", "launcher"]);
});

test("select changed tests, indirect imports, deletions and file-based checks", () => {
  const sources = new Map([
    ["launcher/services/player.js", "require('./storage')"],
    ["launcher/services/play.test.js", "require('./player')"],
    ["launcher/renderer/page.test.mjs", "import { play } from '../services/player.js'"],
    ["launcher/renderer/icon.test.mjs", "load('icon.svg')"],
    ["launcher/services/security.test.js", ""],
  ]);
  assert.deepEqual(selectTests(["launcher/services/storage.js"], sources),
    ["launcher/services/play.test.js", "launcher/renderer/page.test.mjs"]);
  assert.deepEqual(selectTests(["launcher/assets/icon.svg"], sources), ["launcher/renderer/icon.test.mjs"]);
  assert.deepEqual(selectTests(["launcher/services/play.test.js"], sources), ["launcher/services/play.test.js"]);
  assert.deepEqual(selectTests(["launcher/new.css"], sources), ["launcher/services/security.test.js"]);
  assert.equal(selectTests(["*"], sources).length, 4);
});

test("only build requested packages with newer versions and never treat a broken feed as outdated", async () => {
  const manifest = live => new Response("version: " + live + "\r\n");
  assert.deepEqual(await buildPlan("both", url => manifest(url.includes("linux") ? "0.0.1" : version)),
    { linux: true, mac: false });
  assert.deepEqual(await buildPlan("mac", url => {
    assert.match(url, /admin-mac\.yml$/);
    return manifest("999.0.0");
  }), { linux: false, mac: false });
  assert.deepEqual(await buildPlan("linux", () => new Response("", { status: 404 })), { linux: true, mac: false });
  await assert.rejects(buildPlan("both", () => new Response("", { status: 503 })), /unavailable/);
  await assert.rejects(buildPlan("linux", () => manifest("unknown")), /Invalid/);
});
