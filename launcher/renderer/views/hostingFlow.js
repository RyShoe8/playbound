import { licenses, paths } from "./planner.js";
import {
  AREAS,
  CLOUD_REGIONS,
  LEVELS,
  LIGHTSAIL,
  SORTS,
  arenaMatch,
  arrange,
  cloudSize,
  fullName,
  gameList,
  genreCounts,
  levelFor,
  levelName,
  levelOf,
  licensePrice,
  listNames,
  machineCatalog,
  machineFit,
  machineFor,
  serverMix,
  validMachine,
  missingAt,
  money,
  pingBetween,
  pingWord,
  planQuestions,
  playerRange,
  plural,
  serversAtOnce,
  roomPlan,
  sizesFor,
  weightName,
} from "./hostingPlan.js";

const SVG = "http://www.w3.org/2000/svg";
/** Build a node. `on*` props are listeners, `hidden` style booleans are set as is. */
function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null) continue;
    if (key === "class") node.className = value;
    else if (key.startsWith("on") || typeof value === "boolean") node[key] = value;
    else node.setAttribute(key, value);
  }
  if (tag === "button" && !props.type) node.type = "button";
  node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}
function mark(d) {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 20 20");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", "hf-mark");
  const path = document.createElementNS(SVG, "path");
  path.setAttribute("d", d);
  svg.append(path);
  return svg;
}
const tick = () => mark("M4 10.5l4 4 8-9");
const cross = () => mark("M5 5l10 10M15 5L5 15");
const arrow = () => mark("M4 10h12M11 5l5 5-5 5");
const dot = () => mark("M10 9.99v.02");

const SAVE_KEY = "playbound.hosting.flow.v1";
const STEPS = {
  arena: [["games", "Games and players"], ["place", "Server location"], ["plan", "Your plan"]],
  forge: [["games", "Games and players"], ["place", "Your machine"], ["plan", "Your license"]],
  orbit: [["games", "Games and players"], ["place", "Cloud server"], ["plan", "Your license"]],
};
const FIRST_STEP = "games";
const SYSTEMS = [["windows", "Windows PC"], ["ubuntu", "Ubuntu server"]];
const SEATS = [2, 4, 8, 12, 16, 24];
const PITCH = {
  arena: {
    title: "Pick the games for your dedicated servers",
    copy: "Pick as many as you like. Your plan builds itself beside them.",
  },
  forge: {
    title: "Pick the games your machine will host",
    copy: "Light, Medium and Heavy show how hard each server works your machine. We’ll add it up and tell you what you need.",
  },
  orbit: {
    title: "Pick the games for your cloud server",
    copy: "Light, Medium and Heavy show how much of the server each game uses. We’ll size it and show what Amazon charges.",
  },
};

/**
 * All three options build the plan on one page: games and players, where it
 * runs, then the plan, with a live summary beside them.
 *
 * config supplies what differs between the website and the launcher:
 *   icons, popular, boost, partyGames, places [{key,label,lat,lon,point}],
 *   statePaths, image(src), locate(), stock(tier, region), checkout(order),
 *   scan(), hosts(), license(node, choice), signIn(), openServers(option), track(),
 *   tryPanel() opens the practice control panel, onChange({option, step}),
 *   resume reopens the last screen,
 *   start {option, step, keys, tier, slots, region, party}.
 */
export function mountHostingFlow(root, data, config = {}) {
  const image = config.image || ((src) => src);
  const popular = config.popular || [];
  const places = config.places || [];
  const partyGames = config.partyGames || [];
  const lists = { arena: gameList(data, "arena"), forge: [], orbit: [] };
  let catalog;
  let connected = null;
  const byKey = new Map(data.games.map((g) => [g.key, g]));
  const onSale = { arena: data.plans.length > 0, ...data.software };
  const state = {
    option: "arena",
    step: "games",
    keys: [],
    tier: "",
    slots: 0,
    region: "",
    cloud: "",
    // `budget` checks a machine someone has. `ok` is set once they accept it.
    forge: { os: "windows", budget: false, cores: "", ram: "", disk: "", ok: false },
    orbit: { os: "ubuntu", budget: false, cores: "", ram: "", disk: "" },
    // Players on each Forge or Orbit server, and any server set on its own.
    seats: 0,
    rooms: {},
    simultaneous: true,
    machines: 1,
    yearly: true,
    sort: "popular",
    genre: "",
    term: "",
    area: "",
  };
  let here = null; // {lat, lon} once the connection has been placed.
  let locating = "idle";
  let stock = null;
  let stockFor = "";
  let builder = null; // Mounted game picker, summary, location and plan for the open tab.
  let licenseForm = null; // Kept between redraws so it doesn't reload.

  const isArena = () => state.option === "arena";
  const forge = () => state.option === "forge";
  const setup = () => forge() ? state.forge : state.orbit;
  const machine = () => {
    const { os, budget, cores, ram, disk } = setup();
    const caps = forge() && connected ? { games: connected.games, rooms: connected.rooms } : {};
    if (!budget || !validMachine(setup())) return { os, ...caps };
    return { os, cores: +cores, ram: +ram, disk: disk === "" ? undefined : +disk,
      ...caps };
  };
  function refreshMachine() {
    if (isArena()) return;
    // Hardware is judged against the whole mix later, so only the system narrows the list.
    const { os, games, rooms } = machine();
    catalog = machineCatalog(data, { os, ...(games ? { games, rooms } : {}) }, !forge());
    lists[state.option] = catalog.list;
  }
  restore();
  refreshMachine();
  root.classList.add("hf");
  root.replaceChildren();
  const frame = h("div", { class: "hf-frame" });
  const tablist = h("div", { class: "hf-tabs", role: "tablist", "aria-label": "Choose how to host" });
  const panel = h("div", { class: "hf-panel", role: "tabpanel", id: "hf-panel" });
  const progress = h("ol", { class: "hf-progress", "aria-label": "Steps" });
  const screen = h("div", { class: "hf-screen" });
  const about = h("div", { class: "hf-about" });
  panel.append(about, progress, screen);
  frame.append(tablist, panel);
  root.append(frame);

  const icon = (name, style = "hf-icon") => {
    if (!config.icons?.[name]) return null;
    const svg = document.createElementNS(SVG, "svg");
    svg.setAttribute("viewBox", "0 0 256 256");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("class", style);
    svg.innerHTML = config.icons[name];
    return svg;
  };
  function art(game, style = "hf-art") {
    const box = h("span", { class: style });
    // Shown when there is no cover, or it fails to load.
    box.append(h("span", { class: "hf-art-name", "aria-hidden": "true" }, game.title));
    if (game.cover) {
      const img = h("img", { alt: "", loading: "lazy", decoding: "async", referrerpolicy: "no-referrer" });
      img.onerror = () => img.remove();
      img.src = image(game.cover);
      box.append(img);
    }
    return box;
  }

  // What is chosen that the open tab can run.
  const picks = () => state.keys.filter((key) => lists[state.option].some((g) => g.choices.some((c) => c.key === key)));
  const autoTier = () => levelFor(data, picks());
  const tier = () => state.tier || autoTier();
  const place = () => places.find((p) => p.key === state.region);
  const sizes = () => sizesFor(data, tier(), picks(), state.region);
  const size = () => sizes().find((s) => s.slots === state.slots && !s.needs.length);
  // Keep the current selections only while the catalog can still supply them.
  function reconcileArena() {
    const chosen = picks();
    if (!chosen.length || !sizesFor(data, tier(), chosen).some((s) => s.slots === state.slots && !s.needs.length)) state.slots = 0;
    if (!state.slots || !size()) state.region = "";
  }
  const names = (keys) => listNames(keys.map((key) => fullName(byKey.get(key))));
  const origin = () => AREAS.find((a) => a.name === state.area) || here;
  const systemName = () => (setup().os === "windows" ? "Windows" : "Ubuntu");
  const validSetup = () => !setup().budget || (validMachine(setup()) && (forge() || +setup().ram >= 4));
  function selection(key) {
    const { pkg } = catalog.entries.get(key);
    const saved = state.rooms[key] || {};
    const players = Number.isInteger(saved.players) ? saved.players : state.seats || 8;
    const count = Number.isInteger(saved.count) ? saved.count : 1;
    return { key, players: Math.max(pkg.min, Math.min(pkg.max, players)), count: Math.max(1, Math.min(pkg.rooms, count)) };
  }
  const summary = () => serverMix(catalog.entries, picks().map(selection), machine(), state.simultaneous, !forge());
  /** The machine to recommend for the picked servers. */
  const wanted = (mix = summary()) => machineFor(data, mix.checks, setup().os, state.simultaneous);
  const weightOf = (key) => lists[state.option].flatMap((g) => g.choices).find((c) => c.key === key)?.support || "";
  const ready = {
    games: () => true,
    place: () => picks().length > 0 && Boolean(isArena() ? size() : state.seats),
    plan: () => {
      if (!ready.place()) return false;
      if (isArena()) return Boolean(place());
      if (!validSetup() || !summary().allowed) return false;
      return forge() ? state.forge.ok : CLOUD_REGIONS.some((r) => r.key === state.cloud);
    },
  };

  function restore() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(SAVE_KEY) || "null");
      if (saved?.expires > Date.now() && Array.isArray(saved.keys))
        for (const key of Object.keys(state)) {
          if (key === "forge" || key === "orbit") {
            for (const field of Object.keys(state[key])) {
              if (typeof saved[key]?.[field] === typeof state[key][field]) state[key][field] = saved[key][field];
            }
          } else if (saved[key] != null && typeof saved[key] === typeof state[key]) state[key] = saved[key];
        }
      state.orbit.os = "ubuntu";
      if (!SYSTEMS.some(([key]) => key === state.forge.os)) state.forge.os = "windows";
    } catch {
      /* Storage may be disabled or hold an old plan. */
    }
    const start = config.start || {};
    // A link for one game starts over, unless that game is already in the plan.
    if (start.keys?.some((key) => !state.keys.includes(key))) {
      state.keys = [...start.keys];
      state.tier = "";
    }
    for (const key of ["tier", "slots", "region", "option"]) if (start[key]) state[key] = start[key];
    if (!Object.hasOwn(STEPS, state.option)) state.option = "arena";
    state.step = start.step || (config.resume ? state.step : FIRST_STEP);
    state.term = state.genre = "";
    state.keys = state.keys.filter((key) => byKey.has(key));
    if (!licenses.some((l) => l.machines === state.machines)) state.machines = 1;
    if (state.region && !places.some((p) => p.key === state.region)) state.region = "";
  }
  function save() {
    try {
      sessionStorage.setItem(SAVE_KEY, JSON.stringify({ ...state, ...(connected ? { forge: { ...state.forge, cores: "", ram: "", disk: "" } } : {}), term: "", expires: Date.now() + 2 * 3600000 }));
    } catch {
      /* Storage may be disabled. */
    }
  }
  const sent = new Set();
  function record(event, props = {}) {
    const key = event + JSON.stringify(props);
    if (!config.track || sent.has(key)) return;
    sent.add(key);
    config.track(event, props);
  }

  function scrollToSection(target, quiet = false, block = "start") {
    const smooth = !quiet && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target.scrollIntoView({ block, behavior: smooth ? "smooth" : "instant" });
    if (!quiet) target.focus({ preventScroll: true });
  }

  /** Open a step, or the furthest one the choices allow. */
  function go(step, { quiet = false, remount = false } = {}) {
    if (isArena()) reconcileArena();
    const order = STEPS[state.option].map(([key]) => key);
    let to = order.includes(step) ? step : order[0];
    while (!ready[to]()) to = order[order.indexOf(to) - 1];
    const mounted = !remount && builder !== null && root.dataset.hostOption === state.option;
    state.step = to;
    if (mounted) {
      root.dataset.step = to;
      save();
      drawProgress();
      builder.refresh();
    } else {
      refreshMachine();
      draw();
    }
    config.onChange?.({ option: state.option, step: to, quiet });
    if (builder && (mounted || to !== "games")) {
      // A short map can end before the sticky summary. Leave enough room for
      // both columns when scrolling to the last section of the builder.
      if (to === "place") {
        const gap = Math.max(0, builder.side.offsetHeight - builder.place.offsetHeight);
        builder.place.style.setProperty("--hf-map-gap", gap + "px");
      }
      scrollToSection(builder[to].querySelector("h2"), quiet);
      return;
    }
    if (quiet) return;
    const title = screen.querySelector("h2");
    // Leave the page where it is when the top of the flow is already in view.
    if (frame.getBoundingClientRect().top < 0) frame.scrollIntoView({ block: "start" });
    title?.focus({ preventScroll: true });
  }
  function open(option, step, quiet = false) {
    if (!Object.hasOwn(lists, option)) return;
    state.option = option;
    refreshMachine();
    state.genre = state.term = "";
    go(step || FIRST_STEP, { quiet });
  }

  function draw() {
    save();
    root.dataset.hostOption = state.option;
    root.dataset.step = state.step;
    drawTabs();
    drawProgress();
    builder = null;
    refreshPlace = () => {};
    refreshMachine();
    screen.replaceChildren();
    if (!data.games.length) {
      screen.append(h("p", { class: "hf-empty" }, data.online ? "No games are available to host right now." : "Hosting plans are taking a moment to load. Please try again shortly."));
      return;
    }
    drawBuilder();
  }

  /** What each way to host costs, includes and can't do. Counts and prices are live. */
  function cardFacts(key) {
    const packages = data.plans.flatMap((p) => p.packages);
    const most = Math.max(0, ...packages.map((p) => p.slots));
    const least = Math.min(...packages.map((p) => p.slots));
    const boost = config.boost?.enabled;
    const own = "$" + Math.min(...licenses.map((l) => l.annual));
    const machines = "1, 3 or 10 machines on a license";
    if (key === "arena")
      return {
        games: gameList(data, "arena").length,
        split: LEVELS.map((tier) => [gameList(data, "arena").filter((g) => LEVELS.indexOf(g.support) <= LEVELS.indexOf(tier)).length, tier]).filter(([, tier]) => data.plans.some((p) => p.tier === tier)).map(([n, tier]) => n + " on " + levelName(tier)).join(", "),
        copy: "We run the servers on our own hardware and keep them on around the clock. You pick games and invite people.",
        price: packages.length ? ["From " + money(Math.min(...packages.map((p) => p.price))), "a month"] : ["Check back soon", ""],
        features: ["Always on, even when your PC is off", "Swap games any time at no extra cost", boost ? { crew: "Bring your Crew for up to " + config.boost.seats + " extra party slots" } : "The full party system is included", "Share control with up to three admins"],
        limits: packages.length ? [least + " to " + most + " players at once", "One server for every 8 players, up to " + serversAtOnce(most), "A few games stop after 30 minutes with nobody on"] : [],
      };
    if (key === "forge")
      return {
        games: gameList(data, "forge").length,
        split: ["windows", "ubuntu"].map((os) => machineCatalog(data, { os }).list.length + (os === "windows" ? " on Windows" : " on Ubuntu")).join(", "),
        copy: "Turn a spare PC, your gaming PC or a server you rent into a game host. PlayBound installs and runs everything.",
        price: ["From " + own, "a year"],
        features: ["Use hardware you already have", "Add rooms until your machine is full", "Works on Windows and Ubuntu", "Manage every server from My Servers"],
        limits: ["Servers are on while the machine is on", "Player room depends on your hardware", machines],
      };
    return {
      games: gameList(data, "orbit").length,
      split: "Run as many as your server fits",
      copy: "PlayBound sets up a server in your own Amazon Lightsail account. It stays on without a PC at home, and you own it.",
      price: ["From " + own, "a year"],
      features: ["Always on in the cloud", "Choose from " + CLOUD_REGIONS.length + " locations worldwide", "Move to a bigger server as you grow", "Manage every server from My Servers"],
      limits: ["Amazon bills you separately, from $" + LIGHTSAIL[0].usd + " a month", "Player room depends on the size you rent", machines],
    };
  }
  function cardDetails(key) {
    const facts = cardFacts(key);
    const list = (items, style) => h("span", { class: "hf-facts " + style }, items.map(item =>
      h("span", {}, item.crew ? h("img", {class:"hf-mark",src:config.crewIcon || "/crew.svg", alt:"", width:20, height:20})
        : style === "hf-gets" ? tick() : dot(), h("span", {}, item.crew ?? item))));
    return [
      h("span", { class: "hf-tab-copy" }, facts.copy),
      h("span", { class: "hf-tab-games" }, h("strong", {}, String(facts.games)), h("span", {}, "dedicated server games", h("small", {}, facts.split))),
      list(facts.features, "hf-gets"),
      facts.limits.length > 0 && h("span", { class: "hf-limits" }, h("b", {}, "Good to know"), list(facts.limits, "hf-notes")),
    ].filter(Boolean);
  }
  function drawTabs() {
    tablist.replaceChildren(
      ...paths.map((path) => {
        const current = path.key === state.option;
        const facts = cardFacts(path.key);
        const status = onSale[path.key] ? "" : path.key === "arena" ? "Unavailable" : "Private pilot";
        return h(
          "button",
          {
            class: "hf-tab hf-" + path.key, role: "tab", id: "hf-tab-" + path.key, "aria-selected": String(current), "aria-controls": "hf-panel", tabindex: current ? "0" : "-1", "data-option": path.key,
            "aria-label": [path.name, path.where, facts.games + " games", facts.price.join(" "), status].filter(Boolean).join(", "), "aria-describedby": "hf-more-" + path.key,
            onclick: () => state.option !== path.key && open(path.key),
          },
          h("span", { class: "hf-tab-top" }, icon(path.key, "hf-tab-icon"), h("span", {}, h("strong", {}, path.name), h("span", {}, path.where))),
          h("span", { class: "hf-tab-price" }, h("strong", {}, facts.price[0]), h("span", {}, facts.price[1]), status && h("em", {}, status)),
          h("span", { class: "hf-tab-more", id: "hf-more-" + path.key }, cardDetails(path.key)),
        );
      }),
    );
    panel.setAttribute("aria-labelledby", "hf-tab-" + state.option);
    // Phones keep the cards short and show the open one's details here.
    about.replaceChildren(...cardDetails(state.option));
  }
  tablist.onkeydown = (event) => {
    const keys = paths.map((p) => p.key);
    const at = keys.indexOf(state.option);
    const next = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: keys.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    open(keys[(next + keys.length) % keys.length]);
    tablist.querySelector('[aria-selected="true"]').focus();
  };

  function drawProgress() {
    const steps = STEPS[state.option];
    const at = steps.findIndex(([key]) => key === state.step);
    progress.replaceChildren(
      ...steps.map(([key, label], i) =>
        h(
          "li",
          { "data-state": i < at ? "done" : i === at ? "now" : "next" },
          h("button", { disabled: !ready[key](), "aria-current": i === at ? "step" : undefined, onclick: () => go(key) }, h("span", { class: "hf-step-dot" }, i < at ? tick() : String(i + 1)), h("span", {}, label)),
        ),
      ),
    );
  }

  const optionName = () => paths.find((p) => p.key === state.option).name;
  const heading = (title, copy) => [h("h2", { tabindex: "-1" }, title), copy && h("p", { class: "hf-lead" }, copy)];
  const kicker = (text) => h("p", { class: "hf-kicker" }, text);
  /** A row of choices where one is on. */
  function choices(label, items, current, pick, style = "") {
    return h(
      "div",
      { class: "hf-choices " + style, role: "group", "aria-label": label },
      items.map((item) =>
        h(
          "button",
          { "aria-pressed": String(item.key === current), disabled: Boolean(item.off), title: item.off || undefined, "data-key": String(item.key), onclick: () => pick(item.key) },
          h("strong", {}, item.name),
          item.note && h("span", {}, item.note),
        ),
      ),
    );
  }
  /** Redraw this screen and put the focus back on the choice someone pressed. */
  function redraw(focus) {
    refreshMachine();
    if (builder) {
      save();
      builder.refresh();
    } else draw();
    if (focus) screen.querySelector(focus)?.focus({ preventScroll: true });
  }

  /* ── Screen 1: games and players ── */
  const badgeText = (support) => (isArena() ? levelName(support) : weightName(support));
  const badge = (support) => h("span", { class: "hf-badge", "data-level": support }, badgeText(support));

  function drawBuilder() {
    const list = lists[state.option];
    const pitch = PITCH[state.option];
    const grid = h("div", { class: "hf-library" });
    const status = h("p", { class: "hf-count", role: "status" });
    const side = h("aside", { class: "hf-side", "aria-label": "Your " + optionName() + " plan" });
    const dock = h("div", { class: "hf-dock" });
    const search = h("input", { type: "search", placeholder: "Search " + list.length + " games", "aria-label": "Search games" });
    search.value = state.term;
    search.oninput = () => {
      state.term = search.value;
      paint();
    };
    const sort = h("select", { "aria-label": "Sort games" }, SORTS.map(([key, name]) => h("option", { value: key }, "Sort: " + name)));
    sort.value = state.sort;
    sort.onchange = () => {
      state.sort = sort.value;
      save();
      paint();
    };
    // A game may only run on one system, so the choice sits with the games.
    const systems = forge() && h("div", { class: "hf-systems" }, h("span", {}, "Host on"),
      choices("Operating system", SYSTEMS.map(([key, name]) => ({ key, name })), state.forge.os, (os) => {
        connected = null;
        Object.assign(state.forge, { os, ok: false });
        draw();
        screen.querySelector('.hf-systems [data-key="' + os + '"]').focus({ preventScroll: true });
      }, "hf-pair"));
    const chips = h("div", { class: "hf-genres", role: "group", "aria-label": "Filter by genre" });

    function toggle(game, key) {
      const chosen = key ? [key] : game.choices.map((c) => c.key).filter((k) => state.keys.includes(k));
      if (chosen.length && chosen.every((k) => state.keys.includes(k))) state.keys = state.keys.filter((k) => !chosen.includes(k));
      else {
        const added = key || game.choices[0].key;
        state.keys = [...state.keys, added];
      }
      // Picking games sets the level again. It can be changed on the plan.
      state.tier = "";
      record("hosting_planner_started");
      if (isArena()) reconcileArena();
      if (state.step !== "games") {
        state.step = root.dataset.step = "games";
        config.onChange?.({ option: state.option, step: state.step, quiet: false });
      }
      save();
      drawProgress();
      paintSide();
      for (const card of grid.querySelectorAll('[data-slug="' + CSS.escape(game.slug) + '"]')) setOn(card, visible.find((g) => g.slug === game.slug) || game);
    }
    function setOn(card, game) {
      const on = game.choices.some((c) => state.keys.includes(c.key));
      card.dataset.on = String(on);
      card.querySelector(".hf-card-main").setAttribute("aria-pressed", String(on));
      for (const chip of card.querySelectorAll("[data-key]")) chip.setAttribute("aria-pressed", String(state.keys.includes(chip.dataset.key)));
    }
    function card(game) {
      const primary = isArena() ? null : catalog.entries.get(game.choices[0].key);
      const tags = [
        ...(primary?.pkg.files ? ["Needs your files"] : []),
        ...(game.choices.length > 1 ? [game.choices.length + " versions"] : []),
        ...game.genres,
      ];
      const node = h(
        "article",
        { class: "hf-card", "data-slug": game.slug },
        h(
          "button",
          { class: "hf-card-main", "aria-label": game.title + ", " + (isArena() ? "Arena " + badgeText(game.support) : badgeText(game.support).toLowerCase() + " server"), onclick: () => toggle(game) },
          art(game),
          badge(game.support),
          h("span", { class: "hf-card-tick" }, tick()),
          h("span", { class: "hf-card-copy" }, h("strong", {}, game.title), h("span", {}, tags.slice(0, 2).join(" · "))),
        ),
        (game.choices.length > 1 || game.choices[0].name !== "Original") &&
          h(
            "div",
            { class: "hf-card-choices", role: "group", "aria-label": game.title + " versions" },
            game.choices.map((c) =>
              h("button", { "data-key": c.key, onclick: () => toggle(game, c.key) }, h("span", {}, c.name), c.support !== game.support && h("em", {}, badgeText(c.support))),
            ),
          ),
      );
      setOn(node, game);
      return node;
    }
    const visible = list;
    function paint() {
      const groups = arrange(visible, { ...state, popular });
      const shown = new Set(groups.flatMap((g) => g.games.map((x) => x.slug))).size;
      status.textContent = shown === list.length ? list.length + " games to choose from" : shown + " of " + list.length + " games";
      chips.replaceChildren(
        ...[["", visible.length], ...genreCounts(visible)].map(([name, count]) =>
          h(
            "button",
            {
              "aria-pressed": String(state.genre === name),
              onclick: (event) => {
                state.genre = name;
                paint();
                const at = [...chips.children].findIndex((c) => c.getAttribute("aria-pressed") === "true");
                if (event.detail === 0) chips.children[at]?.focus();
              },
            },
            name || "All genres",
            h("span", {}, String(count)),
          ),
        ),
      );
      const filtered = Boolean(state.term.trim() || state.genre || state.sort === "genre");
      grid.replaceChildren(
        ...groups.map((group) => h("section", {}, group.name && h("h3", {}, group.name, h("span", {}, String(group.games.length))), h("div", { class: "hf-grid", "data-short": String(!filtered) }, group.games.map(card)))),
      );
      if (!groups.length) grid.append(h("p", { class: "hf-empty" }, "No games match. Try another name or genre."));
      // Keep the next section close even with a large catalog.
      else if (!filtered && list.length > 12)
        grid.append(
          h("button", { class: "hf-more", onclick: (event) => { grid.querySelector(".hf-grid").dataset.short = "false"; event.currentTarget.remove(); } }, "Show all " + list.length + " games"),
        );
    }
    function paintSide() {
      const chosen = picks();
      side.replaceChildren(...(isArena() ? arenaSide(chosen) : softwareSide(chosen)).filter(Boolean));
      const label = chosen.length ? plural(chosen.length, "game") : "No games yet";
      const pkg = isArena() && ready.place() && size();
      const set = ready.place();
      const cost = licensePrice(state.machines, state.yearly);
      dock.replaceChildren(
        h("span", {}, h("strong", {}, isArena() && chosen.length ? "Arena " + levelName(tier()) : optionName()),
          h("span", {}, pkg ? pkg.slots + " players · " + money(pkg.price) + "/mo" : ready.plan() ? cost.price + " a " + cost.per : label)),
      );
      if (!set) dock.append(h("button", { class: "hf-primary", disabled: !chosen.length, onclick: () => scrollToSection(side.querySelector(".hf-ask")) }, "Next: players", arrow()));

      builder.place.hidden = !set;
      builder.plan.hidden = !ready.plan();
      if (!set) {
        builder.plan.replaceChildren();
        return;
      }
      if (builder.place.childElementCount) refreshPlace();
      else if (forge()) drawMachine(builder.place);
      else drawPlaces(builder.place);
      if (ready.plan()) {
        if (isArena()) drawArenaPlan(builder.plan, side, dock);
        else drawSoftwarePlan(builder.plan, side, dock);
        return;
      }
      builder.plan.replaceChildren();
      side.append(h("dl", { class: "hf-details" }, row(forge() ? "Machine" : "Location", locationButton(true))));
      if (pkg) side.append(total(pkg));
      dock.append(locationButton());
    }
    function locationButton(inSummary = false) {
      const choose = () => {
        const first = builder.place.querySelector(".hf-place:enabled");
        if (first && state.step === "place") scrollToSection(first, false, "nearest");
        else go("place");
      };
      return h("button", { class: inSummary ? "hf-change" : "hf-primary", onclick: choose }, forge() ? "Choose your machine" : "Choose location", !inSummary && arrow());
    }
    function chosenGames(chosen) {
      if (!chosen.length) return h("p", { class: "hf-none" }, "Pick your first game and your plan appears here. Choose as many as you want.");
      return h(
        "ul",
        { class: "hf-chosen", "aria-label": "Games you picked" },
        chosen.map((key) => {
          const game = byKey.get(key);
          const entry = lists[state.option].find((g) => g.slug === game.slug);
          return h("li", {}, art(game, "hf-thumb"), h("span", {}, fullName(game)), badge(isArena() ? levelOf(data, key) : weightOf(key)), h("button", { "aria-label": "Remove " + fullName(game), onclick: () => { toggle(entry, key); side.querySelector("h3")?.focus({ preventScroll: true }); } }, cross()));
        }),
      );
    }
    function askPlayers(items, note, seats = false) {
      return h(
        "div",
        { class: "hf-players" },
        h("h3", { class: "hf-ask", tabindex: "-1" }, seats ? "Players on each server" : "Players at once"),
        choices("Players", items, seats ? state.seats : state.slots, (n) => {
          if (seats) {
            state.seats = n;
            for (const room of Object.values(state.rooms)) delete room.players;
          } else state.slots = n;
          if (seats ? !ready.plan() && state.step === "games" : !size() || !place() || state.step === "games") go("place");
          else redraw('.hf-sizes [data-key="' + n + '"]');
        }, "hf-sizes"),
        h("p", { class: "hf-fine" }, note),
      );
    }
    function arenaSide(chosen) {
      const level = tier();
      const at = LEVELS.indexOf(level);
      const why = at > 0 ? chosen.filter((key) => levelOf(data, key) === level) : [];
      const count = lists.arena.filter((g) => LEVELS.indexOf(g.support) <= at).length;
      const packages = sizesFor(data, level, chosen);
      const local = sizes();
      const blocked = packages.some((s) => s.needs.length);
      return [
        kicker("Your Arena plan"),
        h("div", { class: "hf-level", "aria-live": "polite", "data-level": chosen.length ? level : "" },
          h("h3", { tabindex: "-1" }, chosen.length ? "Arena " + levelName(level) : "Not started yet"),
          h("div", { class: "hf-ladder", "aria-hidden": "true" }, LEVELS.map((key, i) => h("span", { "data-level": key, "data-on": String(chosen.length > 0 && i <= at) }, levelName(key)))),
          chosen.length > 0 && !ready.place() && h("p", {}, why.length ? "Needed for " + (why.length > 2 ? names(why.slice(0, 2)) + " and " + (why.length - 2) + " more" : names(why)) + ". You also get every other game on this level, " + count + " in all." : "Covers everything you picked. You get all " + count + " games on this level."),
        ),
        chosenGames(chosen),
        askPlayers(
          packages.map((s) => {
            const offer = local.find((p) => p.slots === s.slots);
            const full = offer && stockFor === level + state.region && stock && !stock.includes(s.slots);
            return { key: s.slots, name: String(s.slots), note: !chosen.length ? "players" : full ? "Full" : money((offer || s).price) + "/mo",
              off: !chosen.length ? "Pick a game first" : s.needs.length ? names(s.needs) + " needs a bigger plan" : "" };
          }),
          chosen.length && (blocked || !ready.place()) ? sizeNote(packages) : "",
        ),
      ];
    }
    function softwareSide(chosen) {
      const review = summary();
      const blocked = state.keys.filter((key) => !chosen.includes(key));
      const need = wanted(review);
      const heavy = LEVELS[Math.max(0, ...chosen.map((key) => LEVELS.indexOf(weightOf(key))))];
      const pkgs = chosen.map((key) => ({ key, ...catalog.entries.get(key).pkg }));
      const seats = SEATS.filter((n) => !pkgs.length ? n <= 16 : pkgs.some((p) => n >= p.min && n <= p.max));
      const short = pkgs.filter((p) => state.seats > p.max);
      const update = (focus) => {
        save();
        builder.refresh();
        side.querySelector(focus)?.focus({ preventScroll: true });
      };
      function roomRow(c) {
        const title = fullName(byKey.get(c.key));
        function picker(field, label, min, max) {
          const id = label + " for " + title;
          const select = h("select", { "aria-label": id }, Array.from({ length: max - min + 1 }, (_, i) => h("option", { value: String(min + i) }, String(min + i))));
          select.value = String(c[field]);
          select.onchange = () => {
            state.rooms[c.key] = { ...selection(c.key), [field]: Number(select.value) };
            update('[aria-label="' + CSS.escape(id) + '"]');
          };
          return h("label", {}, label, select);
        }
        return h("li", {}, h("strong", {}, title),
          h("div", { class: "hf-pair" }, picker("players", "Players", c.pkg.min, c.pkg.max), c.pkg.rooms > 1 ? picker("count", "Servers", 1, c.pkg.rooms) : h("span", {}, "One server")));
      }
      const each = h("details", { class: "hf-each", open: eachOpen, ontoggle: () => { eachOpen = each.open; } }, h("summary", {}, "Set each game separately"), h("ul", { class: "hf-rooms" }, review.checks.map(roomRow)));
      return [
        kicker("Your " + optionName() + " plan"),
        h("div", { class: "hf-level", "aria-live": "polite", "data-level": chosen.length ? heavy : "" },
          h("h3", { tabindex: "-1" }, chosen.length ? plural(review.rooms, "server") + (state.seats ? ", " + review.slots + " players" : "") : "Not started yet"),
          chosen.length > 1 && state.seats > 0 && h("p", {}, state.simultaneous ? "All running together." : "Running one game at a time.")),
        chosenGames(chosen),
        blocked.length > 0 && h("p", { class: "hf-fine" }, "Left out, because " + (connected ? "your connected machine doesn’t have " : systemName() + " can’t host ") + names(blocked) + "."),
        askPlayers(seats.map((n) => ({ key: n, name: String(n), note: "players", off: chosen.length ? "" : "Pick a game first" })), short.length ? listNames(short.map((p) => fullName(byKey.get(p.key)) + " stops at " + p.max)) + "." : "", true),
        chosen.length > 1 && state.seats > 0 && choices("When will these servers run?", [
          { key: true, name: "All together" }, { key: false, name: "One at a time" },
        ], state.simultaneous, (v) => {
          state.simultaneous = v;
          update('.hf-timing [data-key="' + v + '"]');
        }, "hf-timing"),
        chosen.length > 0 && state.seats > 0 && each,
        need && state.seats > 0 && h("div", { class: "hf-need" }, h("strong", {}, forge() ? "Your machine should have" : "Your server should have"), specs(need)),
      ];
    }

    const games = h("header", { class: "hf-pitch" }, ...heading(pitch.title, pitch.copy));
    const build = h("div", { class: "hf-build" }, h("section", { class: "hf-pick", "aria-label": "Games" }, systems, h("div", { class: "hf-tools" }, status, search, sort), chips, grid), side);
    builder = {
      games, side, refresh: paintSide,
      place: h("section", { class: "hf-location", "aria-label": STEPS[state.option][1][1] }),
      plan: h("section", { class: "hf-plan", "aria-label": "Review your plan" }),
    };
    build.append(builder.place, builder.plan);
    screen.append(games, build, dock);
    paint();
    paintSide();
  }
  let eachOpen = false;
  /** Processor, memory and storage as three figures. */
  function specs(need) {
    return h("div", { class: "hf-requirements" },
      [[need.cores, "", forge() ? "CPU cores" : "vCPUs"], [need.ram, " GB", "memory"], [need.disk, " GB", "storage"]].map(([value, unit, label]) =>
        h("div", { class: "hf-stat" }, h("strong", {}, value + unit), h("span", {}, label))));
  }
  function sizeNote(list) {
    const blocked = list.filter((s) => s.needs.length);
    if (!blocked.length) return "Players on all your servers at the same time.";
    const needs = [...new Set(blocked.flatMap((s) => s.needs))];
    return names(needs) + (needs.length === 1 ? " needs" : " need") + " a plan for " + list.find((s) => !s.needs.length)?.slots + " or more.";
  }

  /* ── Screen 2: where it runs ── */
  async function locate() {
    if (locating !== "idle" || !config.locate) return;
    locating = "busy";
    here = await config.locate().catch(() => null);
    if (!Number.isFinite(here?.lat) || !Number.isFinite(here?.lon)) here = null;
    locating = "done";
    refreshPlace();
  }
  let refreshPlace = () => {};
  function ping(to) {
    const ms = pingBetween(origin(), to);
    if (ms === null) return h("span", { class: "hf-ping", "data-grade": "none" }, h("strong", {}, locating === "done" || !config.locate ? "—" : "…"), h("span", {}, locating === "done" || !config.locate ? "Choose where you are" : "Estimating"));
    const word = pingWord(ms);
    return h("span", { class: "hf-ping", "data-grade": word.toLowerCase().replace(" ", "-") }, h("strong", {}, "~" + ms, h("small", {}, " ms")), h("span", {}, word));
  }
  /** Enter a machine's numbers. Shared by a PC for Forge and a rented server for Orbit. */
  function specInputs(onInput) {
    const spec = setup();
    const inputs = {};
    const field = (label, key, max, example) => {
      const input = h("input", { type: "number", min: "1", max: String(max), step: "any", inputmode: "decimal", placeholder: "e.g. " + example });
      input.value = spec[key];
      input.oninput = () => {
        spec[key] = input.value;
        onInput();
      };
      inputs[key] = input;
      return h("label", {}, label, input);
    };
    const node = h("div", { class: "hf-specs" },
      field(forge() ? "CPU cores" : "vCPUs", "cores", 4096, 6), field("Memory (GB)", "ram", 65536, 16), field(forge() ? "Free storage (GB)" : "Storage (GB)", "disk", 1000000, 100));
    return { node, inputs };
  }
  const GRADES = {
    good: ["This will run it comfortably", "There’s room for everything you picked."],
    tight: ["This should work, but it’s tight", "It covers what we’ve measured, with less room to spare than we suggest. Running one game at a time helps."],
    short: ["This isn’t enough for these servers", "Run one game at a time, pick fewer games or use a bigger machine."],
  };
  /** How someone's own machine compares with what the picked servers need. */
  function verdict() {
    if (!validSetup()) return [h("p", { class: "hf-fine" }, !forge() && +setup().ram > 0 && +setup().ram < 4 ? "Orbit needs at least 4 GB of memory." : "Enter your cores and memory to see how it does.")];
    const mix = summary();
    const { parts, grade } = machineFit(wanted(mix), mix.required, machine());
    const [title, copy] = GRADES[grade];
    const label = { cores: "CPU cores", ram: "Memory", disk: "Storage" };
    return [
      h("h3", { "data-grade": grade }, title), h("p", {}, copy),
      h("ul", { class: "hf-meters" }, parts.map((part) => {
        const unit = part.key === "cores" ? "" : " GB";
        const bar = h("i", {});
        bar.style.setProperty("--fill", Math.min(100, Math.round((part.need / part.have) * 100)) + "%");
        return h("li", { "data-grade": part.grade }, h("span", {}, label[part.key]), h("span", { class: "hf-meter", "aria-hidden": "true" }, bar), h("strong", {}, "Needs " + part.need + unit + " of " + part.have + unit));
      })),
    ];
  }
  /** Amazon's price for the server this plan needs, or for the one someone described. */
  function cloudCard() {
    const box = h("div", { class: "hf-box hf-host" });
    const result = h("div", { class: "hf-verdict", "aria-live": "polite" });
    const spec = state.orbit;
    const { node } = specInputs(() => builder.refresh());
    const modes = h("div", {});
    box.append(h("h3", {}, "Your Lightsail server"), modes, node, result);
    return { box, paint() {
      const focused = modes.contains(document.activeElement);
      modes.replaceChildren(choices("Lightsail server", [{ key: false, name: "Set up a new one" }, { key: true, name: "Use one I rent" }], spec.budget, (budget) => {
        spec.budget = budget;
        redraw('.hf-host [data-key="' + budget + '"]');
      }, "hf-pair"));
      if (focused) modes.querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
      node.hidden = !spec.budget;
      if (spec.budget) return result.replaceChildren(...verdict());
      const need = wanted();
      const found = cloudSize(need);
      result.replaceChildren(...(found ? [
        h("p", { class: "hf-cloud-price" }, h("strong", {}, "$" + found.usd), h("span", {}, "a month, paid to Amazon")),
        h("p", {}, "The smallest Lightsail server that fits everything you picked: " + found.ram + " GB of memory, " + found.cores + " vCPUs and " + found.disk + " GB of storage."),
        h("p", { class: "hf-fine" }, "Amazon’s list price in December 2026, before tax. You’ll see the live price before anything is created."),
      ] : [
        h("p", { class: "hf-alert" }, "These servers need more than one Lightsail server can give: " + need.cores + " vCPUs and " + need.ram + " GB of memory."),
        h("p", {}, "Run one game at a time, or split the games between two servers with a 3 machine license."),
      ]));
    } };
  }
  function drawPlaces(target) {
    const cloud = state.option === "orbit";
    const options = cloud ? CLOUD_REGIONS : places;
    const cards = h("div", { class: "hf-places" });
    const server = cloud && cloudCard();
    const from = h("select", { "aria-label": "Estimate ping from" }, h("option", { value: "" }, "My connection"), AREAS.map((a) => h("option", { value: a.name }, a.name)));
    from.value = state.area;
    from.onchange = () => {
      state.area = from.value;
      save();
      paint();
    };
    const status = h("p", { class: "hf-fine", role: "status" });
    function paint() {
      if (server) server.paint();
      const can = !cloud || (validSetup() && summary().allowed);
      const available = cloud ? (can ? options : []) : options.filter((p) => sizesFor(data, tier(), picks(), p.key).some((s) => s.slots === state.slots && !s.needs.length));
      const best = origin() && [...available].sort((a, b) => (pingBetween(origin(), a) ?? 1e9) - (pingBetween(origin(), b) ?? 1e9))[0];
      cards.replaceChildren(
        ...options.map((p) =>
          h(
            "button",
            { class: "hf-place", "data-key": p.key, disabled: !available.includes(p), "aria-pressed": String(p.key === (cloud ? state.cloud : state.region)), onclick: () => { state[cloud ? "cloud" : "region"] = p.key; go("plan"); } },
            h("span", { class: "hf-place-name" }, h("strong", {}, p.label), best === p && options.length > 1 && h("em", {}, "Closest")),
            ping(p),
            h("span", { class: "hf-place-go" }, (cloud ? state.cloud : state.region) === p.key ? "Selected" : !available.includes(p) ? (cloud ? "Finish your server first" : "Unavailable for this size") : "Put my servers here", (cloud ? state.cloud : state.region) === p.key ? tick() : arrow()),
          ),
        ),
      );
      const latency = builder?.plan.querySelector(".hf-latency");
      const at = cloud ? CLOUD_REGIONS.find((r) => r.key === state.cloud) : place();
      if (latency && at) latency.replaceWith(pingStat(at));
      status.textContent = locating === "done" && !here && !state.area ? "We couldn’t work out where you are. Choose the closest area above." : "Estimated from distance. Your real ping depends on your internet provider.";
    }
    refreshPlace = paint;
    const map = !cloud && config.statePaths?.length && options.some((p) => p.point) ? drawMap(options) : null;
    target.append(
      h("header", { class: "hf-pitch" }, ...heading(cloud ? "Your cloud server" : "Where do you want your servers?", cloud ? "It runs in your own Amazon account. Pick the location that’s closest to most of your group." : options.length === 1 ? "We host in one location today. Check your ping, then choose it." : "Closer means less lag. Pick the one that’s best for most of your group.")),
      h("div", { class: cloud ? "hf-where hf-cloud" : "hf-where", "data-map": String(Boolean(map)) },
        server ? server.box : map,
        h("div", { class: "hf-where-list" }, h("label", { class: "hf-from" }, "Estimate ping from", from), cards, status),
      ),
    );
    paint();
    void locate();
  }
  function drawMap(options) {
    const svg = document.createElementNS(SVG, "svg");
    svg.setAttribute("viewBox", "0 0 800 430");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "Server locations: " + options.map((p) => p.label).join(", "));
    const add = (tag, attrs, text) => {
      const node = document.createElementNS(SVG, tag);
      for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
      if (text) node.textContent = text;
      svg.append(node);
    };
    for (const d of config.statePaths) add("path", { d, class: "hf-land" });
    for (const { point, label } of options) {
      if (!point) continue;
      add("circle", { cx: point.x, cy: point.y, r: 30, class: "hf-pin-glow" });
      add("circle", { cx: point.x, cy: point.y, r: 8, class: "hf-pin" });
      add("text", { x: point.x + 16, y: point.y + 6, class: "hf-pin-label" }, label);
    }
    return h("div", { class: "hf-map" }, svg);
  }

  /** In everyday words, the kind of computer that meets a recommendation. */
  function machineKind({ cores, ram }) {
    if (cores <= 4 && ram <= 8) return "An older desktop or a mini PC is enough.";
    if (cores <= 8 && ram <= 16) return "Most gaming PCs from the last few years can do this.";
    if (cores <= 16 && ram <= 32) return "That’s a strong desktop or a mid-size rented server.";
    return "That’s a big machine. Running one game at a time brings it down a lot.";
  }
  function drawMachine(target) {
    const spec = state.forge;
    const note = h("p", { class: "hf-fine", role: "status" });
    const advice = h("div", { class: "hf-box hf-advice", "aria-live": "polite" });
    const modes = h("div", {});
    const result = h("div", { class: "hf-verdict", "aria-live": "polite" });
    const accept = h("button", { class: "hf-primary", onclick: () => { spec.ok = true; go("plan"); } }, "Continue with this machine", arrow());
    const { node: inputs, inputs: fields } = specInputs(() => {
      if (connected) note.textContent = "Using your machine’s games with the resources you entered.";
      builder.refresh();
    });
    const fill = (detected, message, caps = null) => {
      if (!modes.isConnected) return;
      const system = detected.os && detected.os !== spec.os;
      connected = caps;
      Object.assign(spec, { os: detected.os || spec.os, budget: true });
      for (const key of ["cores", "ram", "disk"]) {
        spec[key] = detected[key] == null ? "" : String(detected[key]);
        fields[key].value = spec[key];
      }
      found = message;
      note.textContent = message;
      // Another system, or a machine with its own games, changes the list.
      if (system || caps) go("place", { quiet: false, remount: true });
      else builder.refresh();
    };
    const gb = (mb) => mb == null ? undefined : Math.floor(mb / 102.4) / 10;
    const quick = h("div", { class: "hf-quick" });
    if (found) note.textContent = found;
    if (config.scan)
      quick.append(h("button", { class: "hf-second", onclick: async () => {
        note.textContent = "Reading this PC…";
        try {
          const { profile } = await config.scan();
          if (!profile?.memory?.totalMB || !profile.cpu?.cores) throw Error();
          const os = profile.os?.family === "windows" ? "windows" : /ubuntu/i.test(profile.os?.name || "") ? "ubuntu" : "";
          if (!os) {
            note.textContent = "Forge runs on Windows and Ubuntu, and this computer has neither. Enter the numbers of the one you’ll host on.";
            return;
          }
          fill({ os, cores: profile.cpu.cores, ram: gb(profile.memory.availableMB ?? profile.memory.totalMB), disk: gb(profile.storage?.installDrive?.freeMB) },
            profile.memory.availableMB == null ? "Memory shows the total installed." : "Memory shows what’s free right now, so close anything you won’t run beside the servers.");
        } catch {
          note.textContent = "Couldn’t read this PC. Enter the numbers below.";
        }
      } }, "Check this PC"));
    if (config.hosts) {
      const find = h("button", { class: "hf-second", onclick: async () => {
        find.disabled = true;
        note.textContent = "Looking for your machines…";
        try {
          const { machines = [] } = await config.hosts();
          const live = machines.filter((m) => m.pairedAt && m.capabilities?.system && Date.now() - Date.parse(m.lastSeen) < 90000);
          note.textContent = live.length ? "" : "No connected machine is online right now.";
          for (const old of quick.querySelectorAll("[data-machine]")) old.remove();
          for (const m of live) {
            const caps = m.capabilities;
            quick.append(h("button", { class: "hf-second", "data-machine": "", onclick: () => fill({
              os: caps.system, cores: Math.floor((caps.idleCores ?? caps.cores ?? 0) * 10) / 10,
              ram: gb(caps.availableMB), disk: gb(caps.free / 1048576),
            }, "Showing the games and free resources on " + m.name + ".", caps) }, m.name));
          }
        } catch {
          note.textContent = "Sign in with a connected machine, or enter the numbers below.";
        } finally {
          find.disabled = false;
        }
      } }, "Use a connected machine");
      quick.append(find);
    }
    function paint() {
      const need = wanted();
      if (!need) return;
      const focused = modes.contains(document.activeElement);
      modes.replaceChildren(choices("Your machine", [
        { key: false, name: "I’ll get one that fits" }, { key: true, name: "Check one I have" },
      ], spec.budget, (budget) => {
        Object.assign(spec, { budget, ok: false });
        redraw('.hf-host [data-key="' + budget + '"]');
      }, "hf-pair"));
      if (focused) modes.querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
      advice.replaceChildren(kicker("What your servers need"), specs(need), h("p", {}, machineKind(need)),
        h("p", { class: "hf-fine" }, "This leaves " + (spec.os === "windows" ? "4 GB for Windows" : "1 GB for Ubuntu") + ". If you’ll also play on this machine, add what your game needs."));
      for (const part of [inputs, quick, note]) part.hidden = !spec.budget;
      result.replaceChildren(...(spec.budget ? verdict() : [h("p", {}, "Any " + (spec.os === "windows" ? "Windows PC" : "Ubuntu machine") + " with these numbers works, at home or rented. Keep it on while people play.")]));
      accept.disabled = !validSetup() || !summary().allowed;
      accept.hidden = ready.plan();
    }
    refreshPlace = paint;
    target.append(
      h("header", { class: "hf-pitch" }, ...heading("Your machine", "Forge runs on a PC at home or a server you rent. Here’s what these games ask for.")),
      h("div", { class: "hf-where hf-machine" }, advice, h("div", { class: "hf-box hf-host" }, modes, quick, note, inputs, result, accept)),
    );
    paint();
  }
  let found = "";

  /* ── Screen 3: the plan ── */
  const stat = (value, label, note) => h("div", { class: "hf-stat" }, h("strong", {}, value), h("span", {}, label), note && h("small", {}, note));
  function pingStat(at) {
    const ms = pingBetween(origin(), at);
    const result = ms === null ? stat(at.label.split(" · ").at(-1), "server location") : stat("~" + ms + " ms", "estimated ping", at.label);
    result.classList.add("hf-latency");
    return result;
  }
  const setting = (label, control, note) => h("div", { class: "hf-setting" }, h("h3", {}, label), control, note && h("p", { class: "hf-fine" }, note));
  function gameStrip(list, chosen, title, text, openAll) {
    const mine = list.filter((g) => g.choices.some((c) => chosen.includes(c.key)));
    const lead = [...mine, ...arrange(list, { popular }).flatMap((g) => g.games).filter((g) => !mine.includes(g))];
    return h("section", { class: "hf-box" }, h("div", { class: "hf-box-head" }, h("div", {}, h("h3", {}, title), h("p", {}, text)), h("button", { class: "hf-second", onclick: openAll }, "See all " + list.length + " games")), h("div", { class: "hf-strip", "aria-hidden": "true" }, lead.slice(0, 8).map((g) => h("span", { "data-mine": String(mine.includes(g)) }, art(g)))));
  }
  function partyBox(boost) {
    const covers = partyGames.filter((g) => g.cover).slice(0, 6);
    return h(
      "div",
      { class: "hf-duo" },
      h(
        "section",
        { class: "hf-box hf-party" },
        h("div", { class: "hf-box-title" }, icon("friends"), h("h3", {}, "The full party system is included")),
        h("p", {}, "Invite friends, chat and jump into the same game together. " + (isArena() ? "Party servers run on your plan’s free player spots and hand them back when you’re done." : "Your dedicated servers can stay up while your party plays.")),
        covers.length > 0 && h("div", { class: "hf-mini", "aria-hidden": "true" }, covers.map((g) => art(g, "hf-thumb"))),
        partyGames.length > 0 && h("button", { class: "hf-second", onclick: showParty }, "See all " + partyGames.length + " party games"),
      ),
      boost,
    );
  }
  /** What running a server looks like, with a practice server to try. */
  function panelBox() {
    if (!config.tryPanel) return null;
    const people = [["Sidewinder", "24 ms"], ["Gizmo", "31 ms"], ["Northline", "42 ms"]];
    return h(
      "section",
      { class: "hf-box hf-control" },
      h("div", { class: "hf-control-copy" },
        h("div", { class: "hf-box-title" }, icon("servers"), h("h3", {}, "Run it all from one control panel")),
        h("p", {}, isArena() ? "Change maps, manage players, make backups and use the console from My Servers. Try it now on a practice server. Nothing you do there is real." : "Start servers, manage players and make backups from My Servers. The practice server shows Arena’s panel, and nothing you do there is real."),
        h("button", { class: "hf-second", onclick: () => config.tryPanel() }, "Try the control panel", arrow()),
      ),
      h("div", { class: "hf-screen-shot", "aria-hidden": "true" },
        h("div", {}, h("b", {}, "Practice server"), h("i", {}, "Online · 3 of 8")),
        h("div", {}, ["Players", "Maps", "Backups", "Console"].map((name, i) => h("span", { "data-on": String(i === 0) }, name))),
        people.map(([name, ms]) => h("div", {}, h("b", {}, name), h("small", {}, ms), h("span", {}, "Kick"))),
      ),
    );
  }
  function questionsBox() {
    const path = paths.find((p) => p.key === state.option);
    return h(
      "details",
      { class: "hf-box hf-questions" },
      h("summary", {}, h("h3", {}, "Questions"), h("span", {}, "Setup, support, switching games and more")),
      h("div", {}, planQuestions(state.option, { data, boost: config.boost, name: path.name }).map(([q, a]) => h("details", {}, h("summary", {}, q), h("p", {}, a)))),
    );
  }

  const total = (pkg) => h("p", { class: "hf-total", "aria-live": "polite" }, h("span", {}, "Monthly total"), h("strong", {}, money(pkg.price)));

  function drawArenaPlan(review, side, dock) {
    const chosen = picks();
    const level = tier();
    const pkg = size();
    const at = place();
    const missing = missingAt(data, level, chosen, state.region);
    const list = lists.arena.filter((g) => g.choices.some((c) => LEVELS.indexOf(c.support) <= LEVELS.indexOf(level)));
    const full = stock && stockFor === level + state.region ? (n) => !stock.includes(n) : () => false;
    const error = h("p", { class: "hf-error", role: "alert", hidden: true });
    const opened = h("p", { class: "hf-fine", role: "status" });
    const label = config.signIn ? "Sign in to check out" : "Continue to checkout";
    const buys = [];
    const buyButton = () => {
      const b = h("button", { class: "hf-primary hf-buy", disabled: full(pkg.slots), onclick: () => buy() }, full(pkg.slots) ? "Full right now" : label, !full(pkg.slots) && arrow());
      buys.push(b);
      return b;
    };
    async function buy() {
      if (config.signIn) return config.signIn();
      for (const b of buys) {
        b.disabled = true;
        b.textContent = "Opening checkout…";
      }
      error.hidden = true;
      try {
        const note = await config.checkout({ tier: level, slots: pkg.slots, price: pkg.price, region: at.key, keys: chosen });
        opened.textContent = note || "";
        for (const b of buys) b.textContent = "Checkout opened";
        setTimeout(() => {
          for (const b of buys) {
            b.disabled = false;
            b.replaceChildren(label, arrow());
          }
        }, 4000);
      } catch (cause) {
        error.textContent = cause?.message || "Could not start checkout. Please try again.";
        error.hidden = false;
        for (const b of buys) {
          b.disabled = false;
          b.replaceChildren(label, arrow());
        }
        error.scrollIntoView({ block: "center" });
      }
    }
    const setLevel = (key) => {
      state.tier = key === autoTier() ? "" : key;
      // Sizes can differ between levels, so keep the closest one that fits.
      const next = sizes().filter((s) => !s.needs.length);
      if (!next.length) {
        state.region = "";
        reconcileArena();
        go(ready.place() ? "place" : "games");
        return;
      }
      if (!size()) state.slots = (next.find((s) => s.slots >= state.slots) || next.at(-1)).slots;
      redraw('.hf-levels [data-key="' + key + '"]');
    };
    const levels = LEVELS.filter((key) => sizesFor(data, key, chosen, state.region).some((s) => !s.needs.length)).map((key) => {
      const same = sizesFor(data, key, [], state.region).find((s) => s.slots === pkg.slots);
      return { key, name: levelName(key), note: same ? money(same.price) + "/mo" : "" };
    });
    const count = (key) => lists.arena.filter((g) => LEVELS.indexOf(g.support) <= LEVELS.indexOf(key)).length;
    const boost = config.boost?.enabled
      ? h("section", { class: "hf-box hf-crew" },
          h("div", { class: "hf-box-title" }, h("img", {src:config.crewIcon || "/crew.svg", alt:"", width:36, height:36}), h("h3", {}, "Bring your Crew"), h("span", { class: "hf-plus" }, "+" + config.boost.seats + " spots")),
          h("p", {}, "When your party fills up, Crew can make room for up to " + config.boost.seats + " more friends. The extra slots come from the community pool."),
          h("p", { class: "hf-fine" }, "You and your admins share Crew across one party at a time. Game limits apply. Your rented server keeps the same number of slots."))
      : null;

    review.dataset.level = level;
    review.replaceChildren(...[
      h("header", { class: "hf-plan-head" },
        icon("arena", "hf-plan-icon"),
        h("div", {}, kicker("Your always-on dedicated servers"), h("h2", { tabindex: "-1" }, "Arena " + levelName(level)), h("p", {}, "Runs on our machines in " + at.label + ", even when you’re offline.")),
        h("div", { class: "hf-price" }, h("strong", {}, money(pkg.price)), h("span", {}, "per month")),
      ),
      h("div", { class: "hf-stats" },
        stat(String(pkg.slots), "players at once"),
        stat(String(serversAtOnce(pkg.slots)), serversAtOnce(pkg.slots) === 1 ? "server at once" : "different servers at once"),
        stat(String(list.length), "games included"),
        pingStat(at),
      ),
      missing.length > 0 && h("div", { class: "hf-warn", role: "status" }, h("p", {}, h("strong", {}, "Arena " + levelName(level) + " doesn’t include " + names(missing) + ".")), h("button", { class: "hf-second", onclick: () => setLevel(autoTier()) }, "Go back to " + levelName(autoTier()))),
      h("div", { class: "hf-plan-main" },
        h("section", { class: "hf-box hf-settings" },
          setting("Plan level", choices("Plan level", levels.map((l) => ({ ...l, note: [count(l.key) + " games", l.note].filter(Boolean).join(" · ") })), level, setLevel, "hf-levels")),
          h("div", { class: "hf-edits" },
            h("button", { class: "hf-second", onclick: () => go("games") }, "Change games"),
            h("button", { class: "hf-second", onclick: () => scrollToSection(side.querySelector(".hf-ask")) }, "Change players"),
            h("button", { class: "hf-second", onclick: () => go("place") }, "Change location"),
          ),
        ),
        gameStrip(list, chosen, "Play any of these " + list.length + " games", "Swap games whenever you like at no extra cost.", () => showGames(list, level, pkg.slots)),
        panelBox(),
        partyBox(boost),
        questionsBox(),
      ),
    ].filter(Boolean));
    side.append(...[
      h("dl", { class: "hf-details" }, row("Players", pkg.slots + " at once"), row("Servers", serversAtOnce(pkg.slots) + " at once"),
        row("Location", h("button", { class: "hf-change", onclick: () => go("place"), "aria-label": "Change location, currently " + at.label }, at.label)),
        config.boost?.enabled && row("Crew", "Up to " + config.boost.seats + " extra party slots")),
      total(pkg),
      buyButton(),
      full(pkg.slots) && h("p", { class: "hf-fine" }, "This size is full in " + at.label + " right now. Try another size or level."),
      opened,
      error,
      h("ul", { class: "hf-assure" }, ["No setup fee", "Cancel any time", "Secure checkout with Stripe"].map((t) => h("li", {}, tick(), t))),
    ].filter(Boolean));
    dock.firstChild.append(h("span", {}, at.label));
    dock.append(buyButton());
    record("hosting_planner_result", { outcome: "arena", sizing: "unknown" });
    void checkStock(level);
  }
  const row = (name, value) => h("div", {}, h("dt", {}, name), h("dd", {}, value));
  async function checkStock(level) {
    const key = level + state.region;
    if (!config.stock || stockFor === key) return;
    stockFor = key;
    stock = null;
    const found = await config.stock(level, state.region).catch(() => null);
    if (stockFor !== key || !Array.isArray(found)) return;
    stock = found;
    // Only redraw when it changes what can be bought.
    if (builder && isArena() && ready.plan() && sizes().some((s) => !stock.includes(s.slots))) builder.refresh();
  }

  function drawSoftwarePlan(review, side, dock) {
    const own = forge();
    const name = optionName();
    const chosen = picks();
    const list = lists[state.option];
    const cost = licensePrice(state.machines, state.yearly);
    const mix = summary();
    const need = wanted(mix);
    const cloud = own ? null : cloudSize(need);
    const at = CLOUD_REGIONS.find((r) => r.key === state.cloud);
    const spot = at?.label.split(" · ").at(-1);
    const pilot = !onSale[state.option];
    const period = state.yearly ? "year" : "month";
    const arenaPlan = arenaMatch(data, chosen, mix.slots);
    const toArena = () => {
      if (arenaPlan) state.slots = arenaPlan.slots;
      open("arena");
    };
    let form = null;
    if (!pilot && config.license) {
      const key = [state.option, state.machines, period].join();
      if (licenseForm?.key !== key) {
        licenseForm = { key, node: h("div", { class: "hf-box pb-planner" }) };
        config.license(licenseForm.node, { machines: state.machines, period });
      }
      form = licenseForm.node;
    }
    const buyButton = () => pilot
      ? h("button", { class: "hf-primary hf-buy", onclick: toArena }, arenaPlan ? "Get this on Arena" : "See Arena", arrow())
      : form ? h("button", { class: "hf-primary hf-buy", onclick: () => form.scrollIntoView({ block: "center" }) }, "Continue to your license", arrow())
        : config.openServers ? h("button", { class: "hf-primary hf-buy", onclick: () => config.openServers(state.option, { machines: state.machines, period }) }, "Get your license", arrow())
          : config.signIn ? h("button", { class: "hf-primary hf-buy", onclick: () => config.signIn() }, "Sign in to continue", arrow())
            : null;
    const boost = config.boost?.enabled
      ? h("section", { class: "hf-box hf-crew" }, h("div", { class: "hf-box-title" }, h("img", {src:config.crewIcon || "/crew.svg", alt:"", width:36, height:36}), h("h3", {}, "Crew comes with Arena")), h("p", {}, "Bring up to " + config.boost.seats + " more friends when community slots are free. " + name + " includes regular parties."), h("button", { class: "hf-second", onclick: toArena }, "Compare with Arena"))
      : null;
    review.dataset.level = "";
    review.replaceChildren(...[
      h("header", { class: "hf-plan-head" },
        icon(state.option, "hf-plan-icon"),
        h("div", {}, kicker(own ? "Dedicated servers on your machine" : "Always-on servers in your cloud account"), h("h2", { tabindex: "-1" }, "Your " + name + " plan"),
          h("p", {}, own ? "PlayBound installs and runs the servers. You supply the machine." : "PlayBound sets up and runs the servers. Amazon hosts them in " + spot + ".")),
        h("div", { class: "hf-price" }, h("strong", {}, cost.price), h("span", {}, "per " + cost.per)),
      ),
      h("div", { class: "hf-stats" },
        stat(String(mix.slots), "players at once"),
        stat(String(mix.rooms), mix.rooms === 1 ? "server at once" : "servers at once"),
        stat(String(list.length), "games you can swap in"),
        own ? stat(systemName(), "operating system") : pingStat(at),
      ),
      h("div", { class: "hf-plan-main" },
        h("section", { class: "hf-box hf-settings" },
          setting("Machines on your license", choices("Machines", licenses.map((l) => ({ key: l.machines, name: plural(l.machines, "machine"), note: "$" + (state.yearly ? l.annual + "/year" : l.monthly + "/month") })), state.machines, (n) => { state.machines = n; redraw('.hf-machines [data-key="' + n + '"]'); }, "hf-machines"), "Each machine runs its own set of servers."),
          setting("Billing", choices("Billing", [{ key: true, name: "Yearly" }, { key: false, name: "Monthly" }], state.yearly, (v) => { state.yearly = v; redraw('.hf-billing [data-key="' + v + '"]'); }, "hf-billing"), cost.saving),
          h("div", { class: "hf-edits" },
            h("button", { class: "hf-second", onclick: () => go("games") }, "Change games"),
            h("button", { class: "hf-second", onclick: () => go("place") }, own ? "Change machine" : "Change cloud server"),
          ),
        ),
        needBox(mix, need, cloud),
        form,
        gameStrip(list, chosen, "Play any of these " + list.length + " games", own ? "Swap games on the same machine whenever you like." : "Swap games on the same server whenever you like.", () => showGames(list)),
        panelBox(),
        partyBox(boost),
        questionsBox(),
      ),
    ].filter(Boolean));
    side.append(...[
      h("dl", { class: "hf-details" },
        row(own ? "Machine" : "Location", h("button", { class: "hf-change", onclick: () => go("place"), "aria-label": own ? "Change machine" : "Change location, currently " + spot }, own ? systemName() + (setup().budget ? ", " + setup().ram + " GB" : "") : spot)),
        row("License", plural(state.machines, "machine")),
        !own && row("Amazon", state.orbit.budget ? "Your current bill" : cloud ? "$" + cloud.usd + " a month" : "Billed separately")),
      h("p", { class: "hf-total", "aria-live": "polite" }, h("span", {}, state.yearly ? "Yearly license" : "Monthly license"), h("strong", {}, cost.price)),
      pilot && h("div", { class: "hf-pilot" }, h("strong", {}, name + " is in a private pilot"),
        h("p", {}, arenaPlan ? "You can’t buy it yet. Arena runs these same games for you today, from " + money(arenaPlan.price) + " a month." : "You can’t buy it yet. Arena runs servers for you today.")),
      buyButton(),
    ].filter(Boolean));
    const buy = buyButton();
    if (buy) dock.append(buy);
    record("hosting_planner_result", { outcome: state.option, sizing: mix.exact ? "measured" : "estimated" });
    if (!own) void locate();
  }
  /** The working behind the recommendation, one line per game. */
  function needBox(mix, need, cloud) {
    return h("section", { class: "hf-box hf-review" },
      h("div", { class: "hf-box-head" }, h("div", {}, h("h3", {}, forge() ? "What your machine needs" : "What your cloud server needs"),
        h("p", {}, !forge() && cloud && !state.orbit.budget ? "A " + cloud.ram + " GB Lightsail server covers this for $" + cloud.usd + " a month." : state.simultaneous || mix.checks.length < 2 ? "With everything running at the same time." : "With one game running at a time."))),
      specs(need),
      h("ul", { class: "hf-checks" }, mix.checks.map((c) => {
        const each = roomPlan(data, c);
        const facts = [plural(c.count, "server") + " for " + c.players + " players", c.pkg.files && "needs your own server files"].filter(Boolean).join(", ");
        return h("li", {}, art(byKey.get(c.key), "hf-thumb"), h("span", {}, fullName(byKey.get(c.key)), h("small", {}, facts)), badge(weightOf(c.key)), h("em", {}, Math.ceil(each.ram * c.count) + " GB memory"));
      })),
      h("p", { class: "hf-fine" }, "Estimates come from servers we’ve run, with room to spare. Busy worlds and mods can need more."),
    );
  }

  /* ── Game lists, opened over the page ── */
  function dialog(title, lead, games, detail) {
    const count = h("p", { class: "hf-count", role: "status" });
    const grid = h("div", { class: "hf-grid" });
    const search = h("input", { type: "search", placeholder: "Search games", "aria-label": "Search " + title });
    const paint = () => {
      const term = search.value.trim().toLowerCase();
      const shown = games.filter((g) => (g.words || g.title.toLowerCase()).includes(term));
      count.textContent = shown.length === games.length ? plural(games.length, "game") : shown.length + " of " + games.length + " games";
      grid.replaceChildren(...shown.map((g) => h("article", { class: "hf-card" }, h("div", { class: "hf-card-main" }, art(g), g.support && badge(g.support), h("span", { class: "hf-card-copy" }, h("strong", {}, g.title), h("span", {}, detail(g)))))));
      if (!shown.length) grid.append(h("p", { class: "hf-empty" }, "No games match."));
    };
    search.oninput = paint;
    const box = h("dialog", { class: "hf-dialog", "aria-label": title },
      h("header", {}, h("div", {}, h("h2", {}, title), h("p", {}, lead)), h("button", { class: "hf-close", "aria-label": "Close", onclick: () => box.close() }, cross())),
      h("div", { class: "hf-tools" }, count, search),
      h("div", { class: "hf-dialog-body" }, grid),
    );
    box.onclick = (event) => event.target === box && box.close();
    box.onclose = () => box.remove();
    paint();
    root.append(box);
    box.showModal();
  }
  function showGames(list, level, slots) {
    const detail = (g) => {
      if (!level) return g.genres.slice(0, 2).join(" · ");
      const range = g.choices.map((c) => playerRange(data, level, c.key, slots, state.region)).filter(Boolean);
      const most = Math.max(0, ...range.map((r) => r.max));
      return most ? "Up to " + most + " players a server" : "Needs a bigger plan";
    };
    dialog(level ? "Games on Arena " + levelName(level) : "Games you can host", level ? "You can run any of these on your plan." : "Every game this option can run today.", arrange(list, { sort: "name" }).flatMap((g) => g.games), detail);
  }
  function showParty() {
    dialog("Party games", "Everything you can play with a party on PlayBound. Each person needs their own copy, and game limits apply.", partyGames, (g) => (g.origin === "lan" ? "LAN game, now online" : g.origin === "couch" ? "Couch co-op, now online" : "Party play"));
  }

  go(state.step, { quiet: true });
  if (config.start?.party && partyGames.length) showParty();
  function cloudPlan() {
    if (state.option !== "orbit" || state.step !== "plan" || !ready.plan()) return null;
    const mix = summary();
    return { region: state.cloud, ...wanted(mix), exact: mix.exact };
  }
  return { open, go: (step) => go(step, { quiet: true }), state, cloudPlan };
}
