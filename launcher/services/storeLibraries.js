"use strict";
/**
 * Reads the games an account owns from each store, using a session the player
 * just signed in to (see storeSignIn.js).
 *
 * Every reader takes that session's `fetch` and answers null until the player
 * has signed in. None of these stores offers a public API for this, so a reader
 * uses what the store's own website uses, and refuses anything it doesn't
 * recognize: a partial list would replace a complete one.
 */
const crypto = require("node:crypto");
const accountRef = (store, id) => crypto.createHash("sha256").update(store + "-account:" + id).digest("hex");
const MAX_PAGES = 200;
// Extras that stores list next to games.
const EXTRA = /\b(dlc|soundtrack|artbook|season pass|expansion pass|battle pass|starter pack|demo|trial|playtest|test server|editor|v-?bucks|(?:coins?|credits?|points?|gems|tokens?) pack|\d[\d,.]* (?:coins|credits|points|gems|tokens))\b/i;

/** Null when the store sends a web page or a refusal, which is how it answers someone who is signed out. */
async function json(fetch, url, { headers, ...init } = {}) {
  const res = await fetch(url, { credentials: "include", headers: { accept: "application/json", ...headers }, signal: AbortSignal.timeout(20000), ...init });
  if (res.status === 401 || res.status === 403) return null;
  if (!res.ok) throw new Error("The store answered " + res.status + ". Try again in a few minutes.");
  return /json/i.test(res.headers.get("content-type") || "") ? res.json() : null;
}

const incomplete = (name) => new Error(name + " didn’t return your whole library. Try again.");
const text = (value) => typeof value === "string" ? value.trim().slice(0, 256) : "";
/** Games with an ID and a title, one per ID. */
function list(store, rows) {
  const games = new Map();
  for (const { id, title, ...rest } of rows) {
    const key = String(id ?? "").trim();
    if (key && key.length <= 180 && text(title) && !games.has(key)) games.set(key, { store, id: key, title: text(title), ...rest });
  }
  return [...games.values()];
}

function steamIdFrom(token) {
  try {
    const { sub } = JSON.parse(Buffer.from(String(token).split(".")[1], "base64url").toString("utf8"));
    return /^7656119\d{10}$/.test(sub) ? sub : null;
  } catch { return null; }
}

async function readSteam(fetch) {
  const config = await json(fetch, "https://store.steampowered.com/pointssummary/ajaxgetasyncconfig");
  const token = config?.data?.webapi_token ?? config?.webapi_token;
  const steamId = steamIdFrom(token);
  if (!steamId) return null;
  const query = new URLSearchParams({ access_token: token, steamid: steamId, include_appinfo: "1", include_played_free_games: "1" });
  const rows = (await json(fetch, "https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/?" + query))?.response?.games;
  if (!Array.isArray(rows)) throw new Error("Steam didn’t return any games for this account.");
  return { source: "steam-account", accountRef: accountRef("steam", steamId),
    games: list("Steam", rows.filter((g) => Number.isSafeInteger(g?.appid) && g.appid > 0).map((g) => ({ id: g.appid, title: g.name }))) };
}

async function readGog(fetch) {
  const user = await json(fetch, "https://www.gog.com/userData.json");
  if (!user?.isLoggedIn || !user.userId) return null;
  const rows = [];
  for (let page = 1, total = 1; page <= total && page <= MAX_PAGES; page++) {
    const data = await json(fetch, "https://www.gog.com/account/getFilteredProducts?mediaType=1&page=" + page);
    if (!Array.isArray(data?.products)) throw incomplete("GOG");
    total = Number(data.totalPages) || 1;
    rows.push(...data.products.filter((item) => /^\d+$/.test(String(item?.id))));
  }
  return { source: "gog-account", accountRef: accountRef("gog", String(user.userId)), games: list("GOG", rows.map(({ id, title }) => ({ id, title }))) };
}

/** Epic's order history. It includes free claims, and names a product by namespace. */
async function readEpic(fetch) {
  const products = new Map();
  let next = "";
  for (let page = 0; page < MAX_PAGES; page++) {
    const data = await json(fetch, "https://www.epicgames.com/account/v2/payment/ajaxGetOrderHistory?" + new URLSearchParams({ locale: "en-US", nextPageToken: next }));
    if (!Array.isArray(data?.orders)) { if (page) throw incomplete("Epic"); return null; }
    for (const order of data.orders) {
      if (/refund|cancel/i.test([order?.orderStatus, order?.orderType].join(" "))) continue;
      for (const item of order?.items || []) {
        const title = text(item?.description), id = item?.namespace;
        if (typeof id !== "string" || !title || EXTRA.test(title)) continue;
        // Add-ons share their game's namespace, and the game has the shortest name.
        if (!products.has(id) || title.length < products.get(id).length) products.set(id, title);
      }
    }
    if (!data.nextPageToken || data.nextPageToken === next) break;
    next = data.nextPageToken;
  }
  return { source: "epic-account", games: list("Epic", [...products].map(([id, title]) => ({ id, title }))) };
}

const EA_GAMES = `query { me { ownedGameProducts(locale: "DEFAULT", entitlementEnabled: true, storefronts: [EA],
  type: [DIGITAL_FULL_GAME, PACKAGED_FULL_GAME], platforms: [PC], paging: { limit: 9999 }) { items { originOfferId product { name } } } } }`;
async function readEa(fetch) {
  const login = await json(fetch, "https://accounts.ea.com/connect/auth?client_id=ORIGIN_JS_SDK&response_type=token&redirect_uri=nucleus:rest&prompt=none");
  if (!login?.access_token) return null;
  const data = await json(fetch, "https://service-aggregation-layer.juno.ea.com/graphql?" + new URLSearchParams({ query: EA_GAMES }),
    { headers: { authorization: "Bearer " + login.access_token } });
  const items = data?.data?.me?.ownedGameProducts?.items;
  if (!Array.isArray(items)) throw incomplete("EA");
  // The same ID that eaInventory.js gives an installed game, so the two meet on the shelf.
  const id = (offer) => crypto.createHash("sha256").update(offer).digest("hex").slice(0, 24);
  return { source: "ea-account", games: list("EA", items.filter((item) => item?.originOfferId).map((item) => ({ id: id(item.originOfferId), title: item.product?.name }))) };
}

async function readBattleNet(fetch) {
  const data = await json(fetch, "https://account.battle.net/api/games-and-subs");
  if (!Array.isArray(data?.gameAccounts)) return null;
  const games = data.gameAccounts.map((game) => ({ id: game?.titleId, title: game?.localizedGameName }));
  // StarCraft, Diablo II and other older games are listed apart, and only some accounts have any.
  const older = await json(fetch, "https://account.battle.net/api/classic-games").catch(() => null);
  for (const game of older?.classicGames || []) {
    const title = text(game?.localizedGameName);
    games.push({ id: "classic-" + title.toLowerCase().replace(/[^a-z0-9]+/g, "-"), title });
  }
  return { source: "battlenet-account", games: list("Battle.net", games) };
}

/** Games with a download at Humble. Keys for other stores show up in those stores once redeemed, and are never read. */
async function readHumble(fetch) {
  const orders = await json(fetch, "https://www.humblebundle.com/api/v1/user/order?ajax=true");
  if (!Array.isArray(orders)) return null;
  const keys = orders.map((order) => order?.gamekey).filter((key) => /^\w+$/.test(key || ""));
  const rows = [];
  await Promise.all(Array.from({ length: 5 }, async () => {
    while (keys.length) {
      const order = await json(fetch, "https://www.humblebundle.com/api/v1/order/" + keys.pop() + "?ajax=true");
      if (!Array.isArray(order?.subproducts)) throw incomplete("Humble");
      for (const item of order.subproducts) {
        if (!item?.downloads?.some((file) => ["windows", "mac", "linux"].includes(file?.platform)) || EXTRA.test(item.human_name)) continue;
        rows.push({ id: item.machine_name, title: item.human_name });
      }
    }
  }));
  return { source: "humble-account", games: list("Humble", rows) };
}

const unescape = (html) => html.replace(/<[^>]*>/g, "").replace(/&#(\d+);/g, (_all, code) => String.fromCodePoint(Math.min(Number(code), 0x10ffff)))
  .replace(/&(amp|lt|gt|quot);/g, (_all, name) => ({ amp: "&", lt: "<", gt: ">", quot: '"' })[name]);
async function readItch(fetch) {
  const rows = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const data = await json(fetch, "https://itch.io/my-purchases?format=json&page=" + page);
    if (typeof data?.content !== "string") { if (page > 1) throw incomplete("itch.io"); return null; }
    if (!data.num_items) break;
    const cells = data.content.split(/(?=<div[^>]*\bdata-game_id=)/).map((cell) => ({
      id: /\bdata-game_id="(\d+)"/.exec(cell)?.[1], title: unescape(/<a[^>]*class="[^"]*\btitle\b[^"]*"[^>]*>([\s\S]*?)<\/a>/.exec(cell)?.[1] || ""),
    })).filter((cell) => cell.id && cell.title);
    if (!cells.length) throw incomplete("itch.io");
    rows.push(...cells);
  }
  return { source: "itch-account", games: list("itch.io", rows) };
}

// Sony's site names its own library query by this hash. It is the one library.playstation.com sends.
const PLAYSTATION_QUERY = "827a423f6a8ddca4107ac01395af2ec0eafd8396fc7fa204aaf9b7ed2eefa168";
async function readPlayStation(fetch) {
  const rows = [], size = 100;
  for (let page = 0; page < MAX_PAGES; page++) {
    const query = new URLSearchParams({ operationName: "getPurchasedGameList",
      variables: JSON.stringify({ isActive: true, platform: ["ps4", "ps5"], size, start: page * size, sortBy: "ACTIVE_DATE", sortDirection: "desc" }),
      extensions: JSON.stringify({ persistedQuery: { version: 1, sha256Hash: PLAYSTATION_QUERY } }) });
    const data = await json(fetch, "https://web.np.playstation.com/api/graphql/v1/op?" + query, { headers: { "content-type": "application/json" } });
    const games = data?.data?.purchasedTitlesRetrieve?.games;
    if (!Array.isArray(games)) { if (page) throw incomplete("PlayStation"); return null; }
    // The PS4 and PS5 versions of a game share a concept.
    rows.push(...games.filter((game) => !game?.isPreOrder).map((game) => ({ id: game?.conceptId || game?.productId || game?.titleId, title: game?.name })));
    if (games.length < size) break;
  }
  return { source: "playstation-account", games: list("PlayStation", rows) };
}

/** `start` is the page a player signs in on, `hosts` the only sites that window may show. */
const STORES = {
  steam: { name: "Steam", start: "https://store.steampowered.com/login/", read: readSteam, hosts: ["steampowered.com", "steamcommunity.com"] },
  gog: { name: "GOG", start: "https://www.gog.com/en##openlogin", read: readGog, hosts: ["gog.com"] },
  epic: { name: "Epic Games", start: "https://www.epicgames.com/id/login", read: readEpic, hosts: ["epicgames.com"] },
  ea: { name: "EA", start: "https://www.ea.com/login", read: readEa, hosts: ["ea.com"] },
  battlenet: { name: "Battle.net", start: "https://account.battle.net/games", read: readBattleNet, hosts: ["battle.net", "blizzard.com"] },
  humble: { name: "Humble", start: "https://www.humblebundle.com/login", read: readHumble, hosts: ["humblebundle.com"] },
  itch: { name: "itch.io", start: "https://itch.io/login", read: readItch, hosts: ["itch.io"] },
  playstation: { name: "PlayStation", start: "https://library.playstation.com/recently-purchased", read: readPlayStation, hosts: ["playstation.com", "sony.com", "sonyentertainmentnetwork.com"] },
};

module.exports = { STORES, steamIdFrom, readSteam, readGog, readEpic, readEa, readBattleNet, readHumble, readItch, readPlayStation };
