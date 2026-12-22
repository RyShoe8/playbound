import assert from "node:assert/strict";
import { test } from "node:test";

globalThis.window = { playbound: { platform: { getOS: () => "windows" } }, addEventListener() {} };
const { createGameCard } = await import("./cards.js");
const { homeEditionCard } = await import("./home.js");
const { api, state } = await import("./shared.js");

test("popular cards open base games and real editions through their own routes", () => {
  globalThis.document = {
    createElement: () => Object.assign(new globalThis.EventTarget(), {
      style: {}, setAttribute(k,v){this[k]=String(v)}, click(){this.dispatchEvent(new globalThis.Event("click"))}, appendChild() {}, querySelectorAll: () => [],
    }),
  };
  state.currentView = "home";
  const clicks = [];
  api.openGameDetail = (...args) => clicks.push(["game", ...args]);
  api.openEditionDetail = (...args) => clicks.push(["edition", ...args]);
  for (const slug of ["mega-man-unlimited", "arma-3", "star-wars-jedi-knight-ii"]) {
    const game = { slug, title: slug };
    const item=createGameCard(game);
    assert.equal(item.tabIndex,0);
    assert.equal(item["aria-label"],slug);
    item.dispatchEvent(Object.assign(new globalThis.Event("keydown"),{key:"Enter"}));
    assert.deepEqual(clicks.pop(), ["game", slug, "home"]);
    createGameCard({ ...game, editionSlug: "official" }).dispatchEvent(new globalThis.Event("click"));
    assert.deepEqual(clicks.pop(), ["game", slug, "home"]);
    for (const edition of [null, { slug: "official" }, { slug: "default", type: "official" }]) {
      homeEditionCard({ game, edition }).dispatchEvent(new globalThis.Event("click"));
      assert.deepEqual(clicks.pop(), ["game", slug, "home"]);
    }
  }
  homeEditionCard({ game: { slug: "openra", title: "OpenRA" }, edition: { slug: "combined-arms" } })
    .dispatchEvent(new globalThis.Event("click"));
  assert.deepEqual(clicks, [["edition", "openra", "combined-arms"]]);
});
