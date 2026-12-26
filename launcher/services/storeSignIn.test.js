"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { allowed, CANCELED } = require("./storeSignIn");
const { createOwnedImport, activeSteamId64 } = require("./ownedImport");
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

test("Windows Steam import uses the live account even without a MostRecent entry", async () => {
  const read = (stdout, alive = pid => pid === 42) => activeSteamId64({
    platform: "win32", alive, run: async () => ({ stdout }),
  });
  const output = "    pid    REG_DWORD    0x2a\r\n    ActiveUser    REG_DWORD    0x1\r\n";
  assert.equal(await read(output), "76561197960265729");
  assert.equal(await read(output.replace("0x1", "0xffffffff")), "76561202255233023");
  assert.equal(await read(output.replace("0x1", "0x0")), null);
  assert.equal(await read(output.replace("0x1", "0x100000000")), null);
  assert.equal(await read(output, () => { throw Error("stale process"); }), null);
  assert.equal(await read(""), null);
  assert.equal(await activeSteamId64({ platform: "linux", run: () => assert.fail("used registry") }), null);
});

test("private, missing and unreachable stores never open a sign-in window on an import", async () => {
  const signIn = () => assert.fail("unexpected store sign-in");
  const { run, sent } = setup({ signIn, steamId: async () => ID,
    replies: { steam: { error: "Steam returned no visible games. Check your profile link and Game details privacy." } } });
  assert.deepEqual(await run("steam"), { status: "private", account: "0001" });
  assert.equal(sent.length, 1);
  assert.equal(sent[0][1].profile, ID);
  assert.equal((await setup({ signIn, steamId: () => null }).run("steam")).status, "unavailable");
  await assert.rejects(setup({ signIn, replies: { steam: { error: "Try again later" } } }).run("steam"), /Try again later/);
  await assert.rejects(setup({ signIn, request: async () => {throw Error("Offline");} }).run("steam"), /Offline/);
  for (const store of ["epic", "gog", "ea", "battlenet", "playstation", "itch", "humble"]) {
    assert.equal((await run(store)).status, "unavailable");
    assert.equal((await run(store, "true")).status, "unavailable");
  }
});

test("only explicit sign-in imports a private library and canceling keeps saved games", async () => {
  const { run, sent } = setup({ replies: { save: { count: 1 } } });
  assert.equal((await run("steam", true)).count, 1);
  assert.deepEqual(sent.map(([path]) => path), ["/api/library/owned"]);
  await assert.rejects(setup({ replies: { save: { error: "Too many imports." } } }).run("steam", true), /Too many imports/);
  const closed = async () => { throw Object.assign(new Error("closed"), { code: CANCELED }); };
  assert.deepEqual(await setup({ signIn: closed }).run("steam", true), { status: "canceled" });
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
  assert.equal((await run("epic", true)).count, 3);
  assert.deepEqual(sent.at(-1)[1].games.map((game) => game.id), ["App1", "two", "three"]);
});

test("Amazon is read from this PC, and an unknown store is refused", async () => {
  const library = { source: "amazon-account", games: [{ id: "1" }] };
  const { run, sent } = setup({ signIn: () => assert.fail("asked to sign in"), amazon: async () => library, replies: { save: { count: 1 } } });
  assert.deepEqual(await run("amazon"), { status: "imported", count: 1, account: "" });
  assert.deepEqual(sent.at(-1)[1], library);
  for (const store of ["nope", "constructor"]) await assert.rejects(run(store), /Unknown store/);
});
