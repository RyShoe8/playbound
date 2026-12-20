import assert from "node:assert/strict";
import { test } from "node:test";

globalThis.window = { playbound: {} };
const shared = await import("./shared.js");
await import("./views/detail.js");
shared.views.gameDetail = { innerHTML: "", querySelectorAll: () => [] };
shared.views.editionDetail = { innerHTML: "", querySelectorAll: () => [] };

test("edition lookup does not wait for a cold live-stats request", async () => {
  shared.state.currentView = "editionDetail";
  shared.cacheInvalidate();
  window.playbound.getEditions = async () => ({ editions: [] });
  window.playbound.getGameDetail = async () => null;
  window.playbound.getLiveStats = () => new Promise(() => {});
  const opened = [];
  shared.api.openGameDetail = (...args) => opened.push(args);
  await shared.api.renderEditionDetailView("slow-stats", "retired");
  assert.deepEqual(opened, [["slow-stats", undefined, { replace: true }]]);
  assert.equal(shared.state.currentEditionDetail, null);
});

test("editions start before a slow detail request finishes", async () => {
  shared.state.currentView = "gameDetail";
  shared.cacheInvalidate();
  let finish;
  let editionsStarted = false;
  window.playbound.getGameDetail = () => new Promise((resolve) => { finish = resolve; });
  window.playbound.getEditions = async () => {
    editionsStarted = true;
    return { editions: [] };
  };
  const render = shared.api.renderGameDetailView("slow-detail");
  await new Promise((resolve) => setImmediate(resolve));
  try {
    assert.equal(editionsStarted, true);
    assert.match(shared.views.gameDetail.innerHTML, /Loading game details/);
  } finally {
    finish(null);
    await render;
  }
});

test("an older failed request cannot overwrite a newer game page", async () => {
  shared.state.currentView = "gameDetail";
  shared.cacheInvalidate();
  const finish = new Map();
  window.playbound.getGameDetail = (slug) => new Promise((resolve) => finish.set(slug, resolve));
  window.playbound.getEditions = async () => ({ editions: [] });
  const oldRender = shared.api.renderGameDetailView("old-game");
  await new Promise((resolve) => setImmediate(resolve));
  const newRender = shared.api.renderGameDetailView("new-game");
  await new Promise((resolve) => setImmediate(resolve));
  try {
    finish.get("old-game")(null);
    await oldRender;
    assert.match(shared.views.gameDetail.innerHTML, /Loading game details/);
  } finally {
    finish.get("new-game")(null);
    await newRender;
  }
  assert.match(shared.views.gameDetail.innerHTML, /Game not found/);
});

test("cached base-game cards and virtual rows never require an edition page", () => {
  for (const gameSlug of ["mega-man-unlimited", "arma-3", "star-wars-jedi-knight-ii"]) {
    for (const row of [{slug: "official"}, {editionSlug: "official"}, {slug: "default", type: "official"},
      {slug: "legacy", id: "virtual:" + gameSlug}, {slug: "legacy", virtual: true}]) {
      assert.equal(shared.hasEditionDetail(row), false);
    }
  }
  assert.equal(shared.hasEditionDetail({editionSlug: "java", editionType: "official"}), true);
  assert.equal(shared.hasEditionDetail({editionSlug: "combined-arms"}), true);
});

test("a stale edition request cannot redirect a later selection", async () => {
  shared.state.currentView = "editionDetail";
  let resolve;
  window.playbound.getEditions = () => new Promise(done => { resolve = done; });
  window.playbound.getGameDetail = async () => null;
  shared.api.openGameDetail = () => assert.fail("left the newer view");
  const pending = shared.api.renderEditionDetailView("example", "old");
  shared.state.currentView = "home";
  resolve({ editions: [] });
  await pending;
});
