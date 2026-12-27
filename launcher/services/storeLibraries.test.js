"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const lib = require("./storeLibraries");
const { readGog, readSteam, steamIdFrom } = lib;
const ID = "76561198000000001";
const jwt = (sub) => "x." + Buffer.from(JSON.stringify({ sub })).toString("base64url") + ".y";
const page = () => new Response("<html>", { headers: { "content-type": "text/html" } });
const names = (library) => library.games.map((game) => game.title);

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

test("every store waits quietly while the player is signed out", async () => {
  for (const [store, { read }] of Object.entries(lib.STORES))
    for (const answer of [page, () => new Response("", { status: 401 }), () => new Response("", { status: 403 }), () => Response.json({ error: "login_required" })])
      assert.equal(await read(async () => answer()), null, store);
});

test("Epic lists games once and leaves out add-ons, currency and refunds", async () => {
  const orders = [[{ items: [{ description: "Control Ultimate Edition", namespace: "a" }, { description: "1,000 V-Bucks", namespace: "fn" }] },
    { orderStatus: "REFUNDED", items: [{ description: "Returned", namespace: "r" }] }],
  [{ items: [{ description: "Control", namespace: "a" }, { description: "Hades", namespace: "b" }, { description: "Hades Soundtrack", namespace: "b" }] }]];
  const site = (broken) => async (url) => {
    const next = new URL(url).searchParams.get("nextPageToken");
    return next && broken ? page() : Response.json(next ? { orders: orders[1] } : { orders: orders[0], nextPageToken: "2" });
  };
  assert.deepEqual((await lib.readEpic(site())).games, [{ store: "Epic", id: "a", title: "Control" }, { store: "Epic", id: "b", title: "Hades" }]);
  await assert.rejects(lib.readEpic(site(true)), /whole library/);
});

test("EA keeps its token to EA and matches the ID of an installed game", async () => {
  const asked = [];
  const site = (items) => async (url, init) => {
    asked.push([new URL(url).hostname, init.headers.authorization]);
    return Response.json(url.includes("connect/auth") ? { access_token: "secret" } : { data: { me: { ownedGameProducts: { items } } } });
  };
  const library = await lib.readEa(site([{ originOfferId: "Origin.OFR.50.1", product: { name: "Dead Space" } }]));
  const installed = "custom-ea-" + require("node:crypto").createHash("sha256").update("Origin.OFR.50.1").digest("hex").slice(0, 24);
  assert.equal("custom-ea-" + library.games[0].id, installed);
  assert.deepEqual(asked, [["accounts.ea.com", undefined], ["service-aggregation-layer.juno.ea.com", "Bearer secret"]]);
  assert.ok(!JSON.stringify(library).includes("secret"));
  await assert.rejects(lib.readEa(site(null)), /whole library/);
});

test("Battle.net includes older games, and does without them if that list fails", async () => {
  const site = (older) => async (url) => url.includes("classic") ? older() : Response.json({ gameAccounts: [{ titleId: 5272175, localizedGameName: "Overwatch" }, { titleId: 5272175, localizedGameName: "Overwatch" }] });
  assert.deepEqual(names(await lib.readBattleNet(site(() => Response.json({ classicGames: [{ localizedGameName: "Diablo II" }] })))), ["Overwatch", "Diablo II"]);
  assert.deepEqual(names(await lib.readBattleNet(site(() => new Response("", { status: 500 })))), ["Overwatch"]);
});

test("Humble lists downloadable games, never keys, and refuses a partial library", async () => {
  const site = (broken) => async (url) => {
    if (url.includes("user/order")) return Response.json([{ gamekey: "k1" }, { gamekey: "k2" }]);
    if (broken && url.includes("k2")) return page();
    return Response.json({ gamekey: "k1", subproducts: [{ machine_name: "fez", human_name: "FEZ", downloads: [{ platform: "windows" }] },
      { machine_name: "fez_ost", human_name: "FEZ Soundtrack", downloads: [{ platform: "audio" }] }, { machine_name: "book", human_name: "Book", downloads: [{ platform: "ebook" }] }] });
  };
  assert.deepEqual((await lib.readHumble(site())).games, [{ store: "Humble", id: "fez", title: "FEZ" }]);
  await assert.rejects(lib.readHumble(site(true)), /whole library/);
});

test("itch.io reads each page of purchases and stops if it can't recognize one", async () => {
  const cell = (id, title) => `<div class="game_cell" data-game_id="${id}"><a class="thumb_link" href="#"></a><a class="title game_link" href="#">${title}</a></div>`;
  const pages = [cell(1, "A &amp; B") + cell(2, "Celeste &#39;C&#39;"), cell(3, "Third")];
  const get = async (url) => { const html = pages[new URL(url).searchParams.get("page") - 1]; return Response.json(html ? { num_items: 1, content: html } : { num_items: 0, content: "" }); };
  assert.deepEqual((await lib.readItch(get)).games.map((g) => [g.id, g.title]), [["1", "A & B"], ["2", "Celeste 'C'"], ["3", "Third"]]);
  await assert.rejects(lib.readItch(async () => Response.json({ num_items: 5, content: "<p>New design</p>" })), /whole library/);
});

test("PlayStation joins the PS4 and PS5 versions of a game across pages", async () => {
  const first = Array.from({ length: 100 }, (_row, i) => ({ conceptId: String(i), productId: "p" + i, name: "Game " + i }));
  const get = async (url) => {
    const { start } = JSON.parse(new URL(url).searchParams.get("variables"));
    return Response.json({ data: { purchasedTitlesRetrieve: { games: start ? [{ conceptId: "0", productId: "other", name: "Game 0" }, { conceptId: null, productId: "x", name: "Last" }, { conceptId: "9999", name: "Soon", isPreOrder: true }] : first } } });
  };
  const { games } = await lib.readPlayStation(get);
  assert.equal(games.length, 101);
  assert.deepEqual(games.at(-1), { store: "PlayStation", id: "x", title: "Last" });
});
