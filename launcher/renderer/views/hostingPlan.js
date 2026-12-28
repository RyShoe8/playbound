import { estimate, licenses, machinePackage, optionSupport } from "./planner.js";

/**
 * What someone is putting together on the hosting page, worked out from live
 * offers. Shared by the website and Electron, and free of page code so both
 * can test it. The server still checks every order.
 */
export const LEVELS = ["basic", "pro", "extreme"];
export const levelName = (key) => (key ? key[0].toUpperCase() + key.slice(1) : "");
export const money = (cents) => "$" + (cents / 100).toFixed(2).replace(/\.00$/, "");
export const plural = (n, word) => n + " " + word + (n === 1 ? "" : "s");
/** Arena runs one server for every eight player slots, rounded up. */
export const serversAtOnce = (slots) => Math.ceil(slots / 8);
export const listNames = (names) =>
  names.length < 2 ? names.join("") : names.slice(0, -1).join(", ") + " and " + names.at(-1);

const plansIn = (data, region) => data.plans.filter((p) => !region || p.region === region);
const fitsPlan = (plan, key) => {
  const most = Math.max(0, ...plan.packages.map((p) => p.slots));
  return Boolean(plan.sizes[key]?.some((n) => n <= most));
};

/** The lowest Arena level that can run one game, or "" when none can. */
export function levelOf(data, key, region = "") {
  return LEVELS.find((tier) => plansIn(data, region).some((p) => p.tier === tier && fitsPlan(p, key))) || "";
}

/** The lowest Arena level that covers every chosen game. */
export function levelFor(data, keys, region = "") {
  const levels = keys.map((key) => LEVELS.indexOf(levelOf(data, key, region)));
  return LEVELS[Math.max(0, ...levels)];
}

/** Chosen games a level can't run. */
export function missingAt(data, tier, keys, region = "") {
  return keys.filter((key) => !plansIn(data, region).some((p) => p.tier === tier && fitsPlan(p, key)));
}

/** Sizes on sale for a level. `needs` names games that are too big for a size. */
export function sizesFor(data, tier, keys = [], region = "") {
  const plans = plansIn(data, region).filter((p) => p.tier === tier);
  const bySlots = new Map();
  for (const plan of plans)
    for (const pkg of plan.packages) {
      const needs = keys.filter((key) => {
        const sizes = plan.sizes[key];
        return sizes?.length && Math.min(...sizes) > pkg.slots;
      });
      const known = bySlots.get(pkg.slots);
      if (!known || pkg.price < known.price) bySlots.set(pkg.slots, { slots: pkg.slots, price: pkg.price, needs });
    }
  return [...bySlots.values()].sort((a, b) => a.slots - b.slots);
}

/** Fewest and most players one server of this game takes on a plan. */
export function playerRange(data, tier, key, slots = Infinity, region = "") {
  const sizes = plansIn(data, region).find((p) => p.tier === tier && p.sizes[key])?.sizes[key].filter((n) => n <= slots);
  return sizes?.length ? { min: Math.min(...sizes), max: Math.max(...sizes) } : null;
}

export const optionName = (game) => (game.name === "Base game" ? "Original" : game.name);
/** The name of one server choice, on its own. */
export const fullName = (game) =>
  game.name === "Base game"
    ? game.title
    : game.name.toLowerCase().startsWith(game.title.toLowerCase())
      ? game.name
      : game.title + " · " + game.name;

/** One entry per game, holding every server choice the open tab can run. */
export function gameList(data, option, supportFor = (game) => option === "arena" ? levelOf(data, game.key) : optionSupport(data, game, option)) {
  const bySlug = new Map();
  for (const game of data.games) {
    const support = supportFor(game);
    if (!support) continue;
    const entry = bySlug.get(game.slug) || {
      slug: game.slug,
      title: game.title,
      cover: game.cover,
      genres: game.genres || [],
      words: [game.title, game.slug, ...(game.aliases || [])],
      choices: [],
    };
    entry.choices.push({ key: game.key, name: optionName(game), support });
    entry.words.push(game.name, game.edition);
    bySlug.set(game.slug, entry);
  }
  const order = (c) => LEVELS.indexOf(c.support);
  return [...bySlug.values()].map((entry) => {
    const choices = entry.choices.sort((a, b) => order(a) - order(b));
    return { ...entry, choices, support: choices[0].support, words: entry.words.join(" ").toLowerCase() };
  });
}

/** Genres with the number of games in each, biggest first. */
export function genreCounts(list) {
  const counts = new Map();
  for (const game of list) for (const genre of new Set(game.genres)) counts.set(genre, (counts.get(genre) || 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

export const SORTS = [
  ["popular", "Most popular"],
  ["name", "A to Z"],
  ["genre", "Genre"],
];
/**
 * Filter and order the list. Sorting by genre returns one group per genre.
 * @param {any[]} list
 * @param {{term?: string, genre?: string, sort?: string, popular?: string[]}} [view]
 * @returns {{name: string, games: any[]}[]}
 */
export function arrange(list, { term = "", genre = "", sort = "popular", popular = [] } = {}) {
  const query = term.trim().toLowerCase();
  const rank = (g) => popular.indexOf(g.slug) + 1 || popular.length + 1;
  const byName = (a, b) => a.title.localeCompare(b.title);
  const shown = list
    .filter((g) => (!query || g.words.includes(query)) && (!genre || g.genres.includes(genre)))
    .sort((a, b) => (sort === "popular" ? rank(a) - rank(b) : 0) || byName(a, b));
  if (sort !== "genre") return shown.length ? [{ name: "", games: shown }] : [];
  const groups = new Map();
  for (const game of shown) {
    const name = genre || game.genres[0] || "Other";
    groups.set(name, [...(groups.get(name) || []), game]);
  }
  return [...groups].sort((a, b) => a[0].localeCompare(b[0])).map(([name, games]) => ({ name, games }));
}

/** Round trip guessed from distance, the way the server browser does it. Not a real ping. */
export function pingBetween(from, to) {
  if (![from?.lat, from?.lon, to?.lat, to?.lon].every(Number.isFinite)) return null;
  const rad = (d) => (d * Math.PI) / 180;
  const a =
    Math.sin(rad(to.lat - from.lat) / 2) ** 2 +
    Math.cos(rad(from.lat)) * Math.cos(rad(to.lat)) * Math.sin(rad(to.lon - from.lon) / 2) ** 2;
  return Math.max(15, Math.round(15 + 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(a))) * 0.04));
}
export const pingWord = (ms) => (ms <= 45 ? "Excellent" : ms <= 80 ? "Great" : ms <= 130 ? "Playable" : "Far away");

/** Places to estimate from, for friends elsewhere or when we can't place you. */
export const AREAS = [
  ["US West", 37.8, -122.3],
  ["US Mountain", 39.7, -105],
  ["US Central", 41.9, -87.6],
  ["US South", 32.8, -96.8],
  ["US East", 40.7, -74],
  ["Canada", 43.7, -79.4],
  ["Mexico", 19.4, -99.1],
  ["Brazil", -23.6, -46.6],
  ["UK and Ireland", 51.5, -0.1],
  ["Western Europe", 48.9, 2.4],
  ["Eastern Europe", 52.2, 21],
  ["Middle East", 25.2, 55.3],
  ["India", 19.1, 72.9],
  ["Southeast Asia", 1.35, 103.8],
  ["Japan and Korea", 35.7, 139.7],
  ["Australia", -33.9, 151.2],
].map(([name, lat, lon]) => ({ name, lat, lon }));

/** Amazon Lightsail locations Orbit can set up. */
export const CLOUD_REGIONS = [
  ["us-east-1", "US East · Virginia", 38.9, -77.4],
  ["us-east-2", "US East · Ohio", 40, -83],
  ["us-west-2", "US West · Oregon", 45.8, -119.7],
  ["eu-west-2", "Europe · London", 51.5, -0.1],
  ["eu-central-1", "Europe · Frankfurt", 50.1, 8.7],
  ["ap-southeast-2", "Australia · Sydney", -33.9, 151.2],
].map(([key, label, lat, lon]) => ({ key, label, lat, lon }));

/**
 * Distinguish unmeasured games from missing packages and hardware shortfalls.
 * @param {any} data
 * @param {string[]} keys
 * @param {number} players
 * @param {{cores: number, ram: number, os: string, disk?: number, games?:string[], rooms?:number}} machine
 */
export function machineCheck(data, keys, players, machine, orbit = false) {
  const { cores, ram, disk } = machine;
  const byKey = new Map(data.games.map((g) => [g.key, g]));
  return keys.map((key) => {
    const game = byKey.get(key);
    if (!game) return { key, state: "system" };
    const pkg = machinePackage(game, machine, !orbit);
    if (!pkg) return { key, state: "system" };
    // Reuse the sizing reviews and headroom calculation without quoting Arena offers.
    const need = estimate({ games: [game], plans: [] }, [{ key, players, count: 1 }], true, machine)?.hardware;
    const required = {
      cores: need?.cores || 0,
      ram: Math.max(pkg.ram, need?.ram || 0),
      disk: Math.max(pkg.disk, need?.extra?.disk || 0),
    };
    const reasons = [];
    if (cores > 0 || ram > 0 || disk != null) {
      if (cores > 0 && required.cores > cores) reasons.push(Math.ceil(required.cores) + " CPU cores");
      if (ram > 0 && required.ram > ram) reasons.push(Math.ceil(required.ram) + " GB RAM");
      if (disk != null && required.disk > disk) reasons.push(Math.ceil(required.disk) + " GB free");
    }
    // The observed player count bounds the estimate. Do not extrapolate from an idle server.
    const measured = need?.samples[0];
    const through = !measured?.stale && Number.isInteger(measured?.players) ? Math.min(pkg.max, measured.players) : 0;
    const state = reasons.length ? "small" : players < pkg.min || players > pkg.max ? "players"
      : !need?.observed || (!orbit && cores === 0) ? "unknown" : "yes";
    return { key, state, pkg, required, need, reasons, through };
  });
}

export function validMachine({ os, cores, ram, disk }) {
  const valid = (v, max) => Number.isFinite(+v) && +v > 0 && +v <= max;
  return ["windows", "ubuntu"].includes(os) && valid(cores, 4096) && valid(ram, 65536) &&
    (disk == null || disk === "" || valid(disk, 1000000));
}

/** How hard one server works a machine, on the same three-step scale as the Arena levels. */
export const weightName = (key) => ({ basic: "Light", pro: "Medium", extreme: "Heavy" })[key] || "";
/** What Arena sets aside for one server at each level. Used where a game has no measurement of its own. */
const ROOM = {
  basic: { cores: 1, ram: 2, disk: 10 },
  pro: { cores: 2, ram: 4, disk: 10 },
  extreme: { cores: 2, ram: 8, disk: 10 },
};
function weightOf(data, check) {
  const known = check.required;
  if (known.ram > 4 || known.cores > 3) return "extreme";
  const level = levelOf(data, check.key);
  if (level) return level;
  // Nothing measured and not on Arena: plan for a medium server rather than a small one.
  return known.ram > 2 || known.cores > 1.5 || !(known.ram || known.cores) ? "pro" : "basic";
}
/** A comfortable allowance for one server: the known need, or the Arena room when that is bigger. */
export function roomPlan(data, check) {
  const room = ROOM[weightOf(data, check)];
  return {
    cores: Math.max(room.cores, check.required.cores),
    ram: Math.max(room.ram, check.required.ram),
    disk: Math.max(room.disk, check.required.disk),
  };
}
/** What the operating system keeps for itself, in GB. */
const SYSTEM_RAM = { windows: 4, ubuntu: 1 };
/** The machine to recommend for a mix of servers, rounded up to whole numbers. */
export function machineFor(data, checks, os, simultaneous = true) {
  if (!checks.length) return null;
  const rooms = checks.map((c) => ({ ...roomPlan(data, c), count: c.count }));
  const total = (field) => rooms.reduce((sum, r) => sum + r[field] * r.count, 0);
  const peak = (field) => (simultaneous ? total(field) : Math.max(...rooms.map((r) => r[field] * r.count)));
  return {
    cores: Math.max(2, Math.ceil(peak("cores"))),
    ram: Math.ceil(peak("ram") + SYSTEM_RAM[os]),
    disk: Math.ceil(total("disk")),
  };
}
/**
 * Compare a machine with the recommendation and with the least we know it needs.
 * @param {{cores:number, ram:number, disk:number}} need
 * @param {{cores:number, ram:number, disk:number}} least
 * @param {{cores:number, ram:number, disk?:number}} have
 */
export function machineFit(need, least, have) {
  const parts = ["cores", "ram", "disk"].filter((key) => have[key] != null).map((key) => ({
    key, need: need[key], have: have[key],
    grade: have[key] >= need[key] ? "good" : have[key] >= least[key] ? "tight" : "short",
  }));
  const grade = ["short", "tight"].find((g) => parts.some((p) => p.grade === g)) || "good";
  return { parts, grade };
}

/**
 * Amazon's list prices for Linux servers with a public IPv4 address, in US
 * dollars a month. Checked Dec 23 2026 against the Lightsail bundle list. The
 * launcher reads live prices before anything is created.
 */
export const LIGHTSAIL = [
  { ram: 4, cores: 2, disk: 80, usd: 24 },
  { ram: 8, cores: 2, disk: 160, usd: 44 },
  { ram: 16, cores: 4, disk: 320, usd: 84 },
  { ram: 32, cores: 8, disk: 640, usd: 164 },
  { ram: 64, cores: 16, disk: 1280, usd: 384 },
];
export const cloudSize = (need) =>
  need && LIGHTSAIL.find((s) => s.ram >= need.ram && s.cores >= need.cores && s.disk >= need.disk) || null;

/** The cheapest Arena plan for the same servers, or null when Arena can't run them all. */
export function arenaMatch(data, keys, slots) {
  if (!keys.length || keys.some((key) => !levelOf(data, key))) return null;
  const tier = levelFor(data, keys);
  const pkg = sizesFor(data, tier, keys).find((s) => !s.needs.length && s.slots >= slots);
  return pkg ? { tier, slots: pkg.slots, price: pkg.price } : null;
}

/** OS and edition decide eligibility first. Hardware can only narrow it. */
export function machineCatalog(data, host, orbit = false) {
  const checks = machineCheck(data, data.games.map((g) => g.key), 2, host, orbit);
  const entries = new Map(checks.map((c) => [c.key, c]));
  const list = gameList(data, orbit ? "orbit" : "forge", (game) => {
    const c = entries.get(game.key);
    return !c.pkg || c.state === "small" ? "" : weightOf(data, c);
  });
  return { list, entries };
}

// Each row represents copies of one exact edition. Alternating rooms
// share CPU and memory, but all installs still occupy storage.
export function serverMix(entries, rows, host, simultaneous = true, orbit = false) {
  const errors = [];
  const checks = [];
  const seen = new Set();
  for (const { key, players, count } of rows) {
    const c = entries.get(key);
    if (!c?.pkg || seen.has(key) || !Number.isInteger(players) || players < c.pkg.min || players > c.pkg.max ||
        !Number.isInteger(count) || count < 1 || count > c.pkg.rooms) {
      errors.push("Check the game, room count and slot limits for this operating system.");
      continue;
    }
    seen.add(key);
    checks.push({ ...c, count, players, measured: players <= c.through });
  }
  const total = (values) => values.reduce((a, b) => a + b, 0);
  const peak = (values) => simultaneous ? total(values) : Math.max(0, ...values);
  const sum = (field) => (field === "disk" ? total : peak)(checks.map((c) => c.required[field] * c.count));
  const rooms = peak(checks.map((c) => c.count));
  const slots = peak(checks.map((c) => c.players * c.count));
  const raw = { cores: sum("cores"), ram: Math.max(orbit ? 4 : 0, sum("ram")), disk: sum("disk") };
  const required = { cores: Math.ceil(raw.cores), ram: Math.ceil(raw.ram), disk: Math.ceil(raw.disk) };
  const missing = checks.filter((c) => !c.measured);
  const diskKnown = checks.every((c) => c.required.disk > 0);
  for (const [field, label] of [["cores", "CPU cores"], ["ram", "GB of memory"], ["disk", "GB of storage"]]) {
    if (host[field] != null && raw[field] > host[field])
      errors.push("Needs " + required[field] + " " + label + ". You have " + host[field] + ".");
  }
  return {
    checks, rooms, slots, required, missing, diskKnown, errors,
    exact: !!checks.length && !errors.length && !missing.length && diskKnown,
    allowed: !!checks.length && !errors.length,
  };
}

export function licensePrice(machines, yearly) {
  const offer = licenses.find((l) => l.machines === machines) || licenses[0];
  return {
    price: "$" + (yearly ? offer.annual : offer.monthly),
    per: yearly ? "year" : "month",
    saving: yearly ? "Saves $" + (offer.monthly * 12 - offer.annual).toFixed(2) + " a year over paying monthly" : "",
  };
}

/** A plan as address parameters, so it survives signing in and can be shared. */
export function planQuery({ keys, tier, slots, region }) {
  const query = new URLSearchParams();
  if (keys.length) query.set("games", keys.join(","));
  if (tier) query.set("tier", tier);
  if (slots) query.set("slots", String(slots));
  if (region) query.set("region", region);
  return query.toString();
}
export function readPlan(data, search) {
  const query = new URLSearchParams(search);
  const known = new Set(data.games.map((g) => g.key));
  const tier = query.get("tier") || "";
  const region = query.get("region") || "";
  const slots = Number(query.get("slots"));
  return {
    keys: [...new Set((query.get("games") || "").split(","))].filter((key) => known.has(key)),
    tier: LEVELS.includes(tier) ? tier : "",
    slots: data.plans.some((p) => p.packages.some((pkg) => pkg.slots === slots)) ? slots : 0,
    region: data.plans.some((p) => p.region === region) ? region : "",
  };
}

/** The questions people ask before they buy, answered from live settings. */
export function planQuestions(option, { data, boost, name = "" }) {
  if (option === "arena") {
    const idle = [...new Set(data.games.filter((g) => g.uncapped && levelOf(data, g.key)).map((g) => g.title))].sort();
    return [
      ["How long does it take to set up a server?", "You can create a server as soon as your payment goes through. Most games are ready within a couple of minutes. Very large games download first and can take 10 to 15 minutes the first time. My Servers shows the progress."],
      ["Do my servers really stay on when I’m offline?", "Yes. They run on our machines, so your PC can be off and your friends can keep playing. They stay on until you stop them." + (idle.length ? " The exception is games that can’t enforce a player limit. Those servers stop after 30 minutes with nobody on them, and you start them again from My Servers: " + listNames(idle) + "." : "")],
      ["How do I get support?", "Open a request in My Servers, or ask in the hosting support room on our Discord. Both are linked from this page."],
      ["How many servers can I run at once?", "One for every eight players on your plan, rounded up. A plan for 16 players runs two servers at the same time, and you split the players between them. You can save up to 10 servers and swap which ones are running."],
      ["Can I switch games later?", "Yes, as often as you like and at no charge. Stop one server and start another. You can play every game on your plan level, not just the ones you picked here."],
      ["Do my friends need to pay or sign up for a plan?", "No. Only the person renting the servers needs a plan. Everyone still needs their own copy of the game." + (boost?.enabled ? " Crew lets you bring up to " + boost.seats + " more friends into one party when community slots are free. It leaves your server size unchanged." : "")],
      ["How do my friends join?", "Send them the address from My Servers. Most servers are also listed on PlayBound’s Multiplayer page, where they can join in one click."],
      ["What can I control?", "Start, stop and restart servers, change settings and maps, manage players, and make backups, all from My Servers on the website or in the launcher. You can add up to three people as admins. The controls vary by game."],
      ["Are my worlds and settings saved?", "Yes. Stopped servers keep their files, and you can keep 3 backups per server on games that support them. If you end your plan, we hold your files for 14 days."],
      ["Can I change or cancel my plan?", "Yes. Move to more players whenever you like, or to fewer at your next renewal. Cancel any time and your servers keep running until the end of the period you’ve paid for. To move between Basic, Pro and Extreme, contact hosting support."],
    ];
  }
  const forge = option === "forge";
  const own = forge ? "your PC or server" : "your cloud account";
  const open = Boolean(data.software?.[option]);
  return [
    ...(open ? [] : [["Can I buy " + name + " today?", "Not yet. " + name + " is in a private pilot. You can plan your setup here now."]]),
    forge
      ? ["What do I need for Forge?", "A Windows PC or an Ubuntu machine, at home or rented. Some games only run on one of the two, and a few need your own game files. The game cards show which."]
      : ["What do I need for Orbit?", "An Amazon Lightsail account. PlayBound creates and sets up the server in it, and you own that server."],
    ["Do my servers stay on when I’m offline?", forge ? "They keep running after you close PlayBound, for as long as the machine is on. A home computer must stay awake. A rented server is always on." : "Yes. They run in the cloud, so your PC can be off. They stay on until you stop them."],
    ["How many servers and players can I have?", "The license covers the machines you connect. Each game and operating system has its own room and player limits. Add each game and set its slots. Choose whether the rooms run together or you switch between games."],
    forge
      ? ["Do I pay for anything else?", "Only what your machine costs you, such as power or your server rental. PlayBound charges for the license."]
      : ["What else do I pay for?", "Amazon bills you directly for the cloud server. PlayBound charges for the license."],
    ...(forge ? [] : [["How do I stop the cloud charges?", "Delete the server in your cloud account. Closing PlayBound, stopping a game or canceling your license doesn’t stop Amazon’s charges."]]),
    ["How long does setup take?", "It depends on your connection and the games you pick, because each game downloads to " + (forge ? "your machine" : "your cloud server") + " first. My Servers shows the progress."],
    ["Can I use one license for Forge and Orbit?", "No. Choose Forge for machines you manage, or Orbit for Amazon Lightsail. All machines on your license use the same product."],
    ["Can I switch games later?", "Yes. Add, stop and swap games on " + own + " whenever you like."],
    ["Is Crew included?", boost?.enabled ? "Crew is included with Arena. You can still start and join parties with " + name + "." : "No. You can still use parties with " + name + "."],
    ["How do I get support?", "Open My Servers, or ask in the hosting support room on our Discord."],
  ].slice(0, 10);
}
