"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { allowed, readGog, readSteam, steamIdFrom, CANCELED } = require("./storeSignIn");
const { createOwnedImport } = require("./ownedImport");
const ID = "76561198000000001";
const jwt = (sub) => "x." + Buffer.from(JSON.stringify({ sub })).toString("base64url") + ".y";
const page = () => new Response("<html>", { headers: { "content-type": "text/html" } });

test("the store window shows only the store's own secure pages", () => {
  for (const [store, url] of [["steam", "https://store.steampowered.com/login/"], ["steam", "https://steamcommunity.com/x"], ["gog", "https://login.gog.com/auth"]])
    assert.equal(allowed(store, url), true, url);
  for (const [store, url] of [["steam", "http://store.steampowered.com/"], ["steam", "https://steampowered.com.evil.example/"], ["steam", "https://notsteampowered.com/"],
    ["gog", "https://store.steampowered.com/"], ["gog", "https://a:b@gog.com/"], ["steam", "steam://run/1"], ["steam", "nonsense"]])
    assert.equal(allowed(store, url), false, url);
});

test("Steam waits for sign-in, then returns IDs and titles without the token", async () => {
  assert.equal(await readSteam(async () => page()), null);
  assert.equal(await readSteam(async () => Response.json({ success: 1, data: { webapi_token: "" } })), null);
  const asked = [];
  const library = await readSteam(async (url) => {
    asked.push(new URL(url));
    return Response.json(url.includes("ajaxget") ? { success: 1, data: { webapi_token: jwt(ID) } }
      : { response: { games: [{ appid: 10, name: " Half-Life " }, { appid: 0, name: "Bad" }, { appid: 20 }] } });
  });
  assert.equal(asked[1].searchParams.get("steamid"), ID);
  assert.deepEqual(library.games, [{ store: "Steam", id: "10", title: "Half-Life" }]);
  assert.match(library.accountRef, /^[a-f0-9]{64}$/);
  assert.ok(!JSON.stringify(library).includes(ID) && !JSON.stringify(library).includes(jwt(ID)));
  assert.equal(steamIdFrom(jwt("123")), null);
  assert.equal(steamIdFrom("garbage"), null);
});

test("GOG reads every page and refuses a partial library", async () => {
  assert.equal(await readGog(async () => Response.json({ isLoggedIn: false })), null);
  const site = (broken) => async (url) => {
    if (url.endsWith("userData.json")) return Response.json({ isLoggedIn: true, userId: "42" });
    const n = Number(new URL(url).searchParams.get("page"));
    return broken && n === 2 ? page() : Response.json({ totalPages: 2, products: [{ id: n, title: "Game " + n }] });
  };
  assert.deepEqual((await readGog(site())).games.map((g) => g.id), ["1", "2"]);
  await assert.rejects(readGog(site(true)), /whole library/);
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
