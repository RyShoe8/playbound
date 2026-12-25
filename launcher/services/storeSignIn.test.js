"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { allowed, CANCELED } = require("./storeSignIn");
const { createOwnedImport } = require("./ownedImport");
const ID = "76561198000000001";

test("the store window shows only the store's own secure pages", () => {
  for (const [store, url] of [["steam", "https://store.steampowered.com/login/"], ["steam", "https://steamcommunity.com/x"], ["battlenet", "https://us.battle.net/login"], ["playstation", "https://my.account.sony.com/"], ["gog", "https://login.gog.com/auth"]])
    assert.equal(allowed(store, url), true, url);
  for (const [store, url] of [["steam", "http://store.steampowered.com/"], ["steam", "https://steampowered.com.evil.example/"], ["steam", "https://notsteampowered.com/"],
    ["gog", "https://store.steampowered.com/"], ["gog", "https://a:b@gog.com/"], ["steam", "steam://run/1"], ["steam", "nonsense"]])
    assert.equal(allowed(store, url), false, url);
});

function setup({ replies = {}, ...deps } = {}) {
  const sent = [];
  const run = createOwnedImport({
    request: async (path, { body } = {}) => { sent.push([path, body]); return replies[body ? body.action || "save" : "accounts"] ?? {}; },
    signIn: async () => ({ source: "steam-account", accountRef: "a".repeat(64), games: [{ id: "1" }] }),
    steamId: () => ID, galaxy: async () => null, parseLibrary: async (text) => JSON.parse(text), ...deps,
  });
  return { run, sent };
}

test("a public Steam library needs no sign-in, and importing shows it again if it was hidden", async () => {
  const { run, sent } = setup({ signIn: () => assert.fail("asked to sign in"), replies: {
    steam: { steam: { games: 12 } }, accounts: { accounts: [{ id: "x", revision: 3, steamId: ID, library: false }] }, connection: { ok: true } } });
  assert.deepEqual(await run("steam"), { status: "imported", count: 12, account: "0001" });
  assert.deepEqual(sent.at(-1)[1], { action: "connection", operation: "library", id: "x", revision: 3, enabled: true });
});

test("a private Steam library falls back to signing in, and a refused save is an error", async () => {
  const hidden = { steam: { error: "Hidden" } };
  assert.equal((await setup({ replies: { ...hidden, save: { count: 1 } } }).run("steam")).count, 1);
  await assert.rejects(setup({ replies: { ...hidden, save: { error: "Too many imports." } } }).run("steam"), /Too many imports/);
  const closed = async () => { throw Object.assign(new Error("closed"), { code: CANCELED }); };
  assert.deepEqual(await setup({ replies: hidden, signIn: closed }).run("steam"), { status: "canceled" });
});

test("GOG Galaxy on this PC is used first and keeps linked achievements", async () => {
  const accountRef = "b".repeat(64);
  const file = { source: "galaxy", accountRef, games: [{ id: "1" }], progress: [{ id: "p" }] };
  const { run, sent } = setup({ signIn: () => assert.fail("asked to sign in"),
    galaxy: async (all) => ({ name: "galaxy.json", text: JSON.stringify(all ? file : { ...file, progress: undefined }) }),
    replies: { accounts: { accounts: [{ source: "galaxy", hint: "bbbbbb", achievements: true }] }, save: { count: 1 } } });
  assert.equal((await run("gog")).count, 1);
  assert.deepEqual(sent.at(-1)[1].progress, file.progress);
  assert.equal(sent.at(-1)[1].auto, true);
});

test("Epic games take their install names from this PC, unless the name is ambiguous", async () => {
  const pc = (id, space) => ({ store: "Epic", id, title: id, epicArtifact: space + ":item:" + id });
  const { run, sent } = setup({ replies: { save: { count: 3 } },
    signIn: async () => ({ source: "epic-account", games: ["one", "two", "three"].map((id) => ({ store: "Epic", id, title: id })) }),
    epicCatalog: async () => ({ games: [pc("App1", "one"), pc("App2", "two"), pc("App2b", "two")] }) });
  assert.equal((await run("epic")).count, 3);
  assert.deepEqual(sent.at(-1)[1].games.map((game) => game.id), ["App1", "two", "three"]);
});

test("Amazon is read from this PC, and an unknown store is refused", async () => {
  const library = { source: "amazon-account", games: [{ id: "1" }] };
  const { run, sent } = setup({ signIn: () => assert.fail("asked to sign in"), amazon: async () => library, replies: { save: { count: 1 } } });
  assert.deepEqual(await run("amazon"), { status: "imported", count: 1, account: "" });
  assert.deepEqual(sent.at(-1)[1], library);
  for (const store of ["nope", "constructor"]) await assert.rejects(run(store), /Unknown store/);
});
