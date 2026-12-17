"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { catalogTitleKeys, storeRecordMatchesEntry } = require("./catalogStoreMatch");
const { normalizeExeHint } = require("./exeCandidates");

test("a store install matches its catalog game by title, ignoring case, punctuation and a leading The", () => {
  const thief = { slug: "thief-gold", title: "Thief Gold" };
  assert.ok(storeRecordMatchesEntry(thief, { store: "gog", title: "Thief™ Gold", dir: "C:/GOG Games/Thief Gold" }));
  const kotor = { slug: "kotor", title: "STAR WARS™: Knights of the Old Republic™" };
  assert.ok(storeRecordMatchesEntry(kotor, { store: "steam", title: "STAR WARS Knights of the Old Republic" }));
  const zelda = { slug: "zsdx", title: "The Legend of Zelda: Mystery of Solarus DX" };
  assert.ok(storeRecordMatchesEntry(zelda, { title: "Legend of Zelda Mystery of Solarus DX" }));
});

test("the NORCO full game cannot claim Act One via its GOG folder or title", () => {
  const game = { title: "NORCO Act One", gogPresenceId: "1882498589" };
  assert.ok(storeRecordMatchesEntry(game, { store: "gog", storeId: 1882498589, title: "NORCO" }));
  assert.equal(storeRecordMatchesEntry(game, { store: "gog", storeId: 1234567890, title: game.title }), false);
});

test("sequels, prefixes and short names never claim an install", () => {
  const thief = { slug: "thief-gold", title: "Thief Gold" };
  assert.equal(storeRecordMatchesEntry(thief, { store: "gog", title: "Thief II: The Metal Age", dir: "C:/GOG Games/Thief 2" }), false);
  assert.equal(storeRecordMatchesEntry({ title: "Prey" }, { title: "Prey 2" }), false);
  assert.equal(storeRecordMatchesEntry({ title: "Ion" }, { title: "Ion" }), false);
  assert.equal(catalogTitleKeys({ title: "The Sims" }).has("sims"), false);
});

test("a Steam app id matches whatever the store calls the game", () => {
  assert.ok(storeRecordMatchesEntry({ title: "Counter-Strike 2" }, { store: "steam", storeId: "730", title: "CS2" }, { steamAppId: 730 }));
  assert.equal(storeRecordMatchesEntry({ title: "Counter-Strike 2" }, { store: "gog", storeId: "730", title: "CS2" }, { steamAppId: 730 }), false);
});

test("registryTitles and storeFolderNames add the store's own names", () => {
  const entry = { title: "F.E.A.R. Platinum", registryTitles: ["F.E.A.R. Platinum Collection"] };
  assert.ok(storeRecordMatchesEntry(entry, { title: "F.E.A.R. Platinum Collection" }));
  assert.ok(storeRecordMatchesEntry(entry, { title: "Something", dir: "D:/GOG/fearplatinumcollection2" }, { storeFolderNames: ["fearplatinumcollection2"] }));
});

test("exe hints saved as patterns read as the file names they mean", () => {
  assert.equal(normalizeExeHint("solarus-run\\.exe"), "solarus-run.exe");
  assert.equal(normalizeExeHint("^8bit_killer\\.exe$"), "8bit_killer.exe");
  assert.equal(normalizeExeHint("a.exe|^b\\.exe$"), "a.exe|b.exe");
  assert.equal(normalizeExeHint("SorR.exe"), "SorR.exe");
  assert.equal(normalizeExeHint("ysoccer|ysoccer19"), "ysoccer|ysoccer19");
  assert.equal(normalizeExeHint("bin\\Game.exe"), "bin\\Game.exe");
  assert.equal(normalizeExeHint(""), undefined);
  assert.equal(normalizeExeHint(undefined), undefined);
});
