import { licenses, paths } from "./planner.js";
import {
  AREAS,
  CLOUD_REGIONS,
  LEVELS,
  SORTS,
  arrange,
  fullName,
  gameList,
  genreCounts,
  levelFor,
  levelName,
  levelOf,
  licensePrice,
  listNames,
  machineCatalog,
  measuredChoices,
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
  sizesFor,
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
const back = () => mark("M16 10H4M9 5l-5 5 5 5");

const SAVE_KEY = "playbound.hosting.flow.v1";
const STEPS = {
  arena: [["games", "Games and players"], ["place", "Server location"], ["plan", "Your plan"]],
  forge: [["place", "Host setup"], ["games", "Game servers"], ["plan", "Your license"]],
  orbit: [["system", "Cloud setup"], ["games", "Game servers"], ["place", "Region"], ["plan", "License"]],
};
const firstStep = (option) => STEPS[option][0][0];
const PITCH = {
  arena: {
    title: "Pick the games for your dedicated servers",
    copy: "These are real dedicated servers that we run for you. They stay on when you log off, so your friends can keep playing without you.",
    points: ["Always on, even when you're not", "We bring the hardware and software", "Change games at any time"],
  },
  forge: {
    title: "Build your server lineup",
    copy: "Pick games and editions. Set the slots for each room and see the hardware you’ll need.",
    points: ["Your own machine", "Change games any time", "Pay by machine"],
  },
  orbit: {
    title: "Build your cloud server",
    copy: "Choose rooms and set the slots for each one. We’ll check the mix against Lightsail.",
    points: ["Ubuntu 24.04", "Use an existing server or rent one", "Amazon bills you separately"],
  },
};

/**
 * Arena builds the plan inline. Forge and Orbit start with the host system.
 *
 * config supplies what differs between the website and the launcher:
 *   icons, popular, boost, partyGames, places [{key,label,lat,lon,point}],
 *   statePaths, image(src), locate(), stock(tier, region), checkout(order),
 *   scan(), hosts(), license(node), signIn(), openServers(option), track(),
 *   tryPanel() opens the practice control panel, onChange({option, step}),
 *   compact leaves out the opening text when the page around it has one,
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
    forge: { os: "", budget: false, cores: "", ram: "", disk: "" },
    orbit: { os: "ubuntu", budget: false, cores: "", ram: "", disk: "" },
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
  let arena = null; // Mounted game picker, location and review for the current Arena tab.

  const isArena = () => state.option === "arena";
  const forge = () => state.option === "forge";
  const setup = () => forge() ? state.forge : state.orbit;
  const machine = () => {
    const { os, budget, cores, ram, disk } = setup();
    if (!budget) return { os };
    return { os, cores: +cores, ram: +ram, disk: disk === "" ? undefined : +disk,
      ...(forge() && connected ? { games: connected.games, rooms: connected.rooms } : {}) };
  };
  function refreshMachine() {
    if (isArena()) return;
    catalog = machineCatalog(data, machine(), !forge());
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
  panel.append(progress, screen);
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
  const systemName = () => !forge() ? "Ubuntu 24.04" : setup().os === "windows" ? "Windows" : "Ubuntu";
  const machineLabel = () => systemName() + (setup().budget ? " · " + plural(+setup().cores, forge() ? "core" : "vCPU") + " · " + setup().ram + " GB RAM" : "");
  const validSetup = () => ["windows", "ubuntu"].includes(setup().os) &&
    (!setup().budget || (validMachine(setup()) && (forge() || +setup().ram >= 4)));
  function selection(key) {
    const { pkg, through } = catalog.entries.get(key);
    const saved = state.rooms[key] || {};
    const players = Number.isInteger(saved.players) ? saved.players : Math.min(8, through || pkg.max);
    const count = Number.isInteger(saved.count) ? saved.count : 1;
    return { key, players: Math.max(pkg.min, Math.min(pkg.max, players)), count: Math.max(1, Math.min(pkg.rooms, count)) };
  }
  const summary = () => serverMix(catalog.entries, picks().map(selection), machine(), state.simultaneous, !forge());
  const ready = {
    system: () => true,
    games: () => isArena() || (validSetup() && lists[state.option].length > 0),
    place: () => forge() || (isArena() ? picks().length > 0 && Boolean(size()) : ready.games() && summary().allowed),
    plan: () => isArena() ? ready.place() && Boolean(place()) :
      forge() ? ready.games() && summary().allowed : ready.place() && CLOUD_REGIONS.some((r) => r.key === state.cloud),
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
    state.step = start.step || (config.resume ? state.step : firstStep(state.option));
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
  function go(step, { quiet = false } = {}) {
    if (isArena()) reconcileArena();
    const order = STEPS[state.option].map(([key]) => key);
    let to = order.includes(step) ? step : order[0];
    while (!ready[to]()) to = order[order.indexOf(to) - 1];
    const inArena = isArena() && arena !== null;
    state.step = to;
    if (inArena) {
      root.dataset.step = to;
      save();
      drawProgress();
      arena.refresh();
    } else draw();
    config.onChange?.({ option: state.option, step: to, quiet });
    if (arena && (inArena || to !== "games")) {
      // A short map can end before the sticky summary. Leave enough room for
      // both columns when scrolling to the last section of the builder.
      if (to === "place") {
        const gap = Math.max(0, arena.side.offsetHeight - arena.place.offsetHeight);
        arena.place.style.setProperty("--hf-map-gap", gap + "px");
      }
      scrollToSection(arena[to].querySelector("h2"), quiet);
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
    go(step || firstStep(option), { quiet });
  }

  function draw() {
    save();
    root.dataset.hostOption = state.option;
    root.dataset.step = state.step;
    drawTabs();
    drawProgress();
    arena = null;
    refreshPings = () => {};
    screen.replaceChildren();
    if (!data.games.length) {
      screen.append(h("p", { class: "hf-empty" }, data.online ? "No games are available to host right now." : "Hosting plans are taking a moment to load. Please try again shortly."));
      return;
    }
    if (isArena() || state.step === "games") drawGames();
    else if (state.step === "plan") drawSoftwarePlan();
    else if (forge() || state.step === "system") drawMachine();
    else drawPlaces();
  }

  function drawTabs() {
    const prices = data.plans.flatMap((p) => p.packages.map((pkg) => pkg.price));
    tablist.replaceChildren(
      ...paths.map((path) => {
        const current = path.key === state.option;
        const from = path.key === "arena" ? (prices.length ? "From " + money(Math.min(...prices)) + "/month" : "Check back soon") : "From $" + Math.min(...licenses.map((l) => l.annual)) + "/year";
        return h(
          "button",
          { class: "hf-tab hf-" + path.key, role: "tab", id: "hf-tab-" + path.key, "aria-selected": String(current), "aria-controls": "hf-panel", tabindex: current ? "0" : "-1", "data-option": path.key, onclick: () => state.option !== path.key && open(path.key) },
          icon(path.key, "hf-tab-icon"),
          h("span", { class: "hf-tab-copy" }, h("strong", {}, path.name), h("span", {}, path.where)),
          h("span", { class: "hf-tab-price" }, from, !onSale[path.key] && h("em", {}, path.key === "arena" ? "Unavailable" : "Private pilot")),
        );
      }),
    );
    panel.setAttribute("aria-labelledby", "hf-tab-" + state.option);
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
    if (arena) {
      save();
      arena.refresh();
    } else draw();
    if (focus) screen.querySelector(focus)?.focus({ preventScroll: true });
  }

  /* ── Screen 1: games and players ── */
  const badgeText = (support) => (isArena() ? levelName(support) : support);
  const badge = (support) => h("span", { class: "hf-badge", "data-level": isArena() ? support : "machine" }, badgeText(support));

  function drawGames() {
    const list = lists[state.option];
    const pitch = PITCH[state.option];
    const grid = h("div", { class: "hf-library" });
    const status = h("p", { class: "hf-count", role: "status" });
    const side = h("aside", { class: "hf-side", "aria-label": "Your " + state.option + " plan" });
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
    let minSlots = 0;
    const slotFilter = h("select", { "aria-label": "Filter by measured slots" }, h("option", { value: "0" }, "All room sizes"));
    if (!isArena()) {
      const max = Math.max(0, ...list.flatMap((g) => g.choices.map((c) => catalog.entries.get(c.key).through)));
      for (let n = 1; n <= max; n++) {
        const count = measuredChoices(catalog, n).length;
        if (count) slotFilter.append(h("option", { value: n }, plural(n, "slot") + " measured (" + count + ")"));
      }
      slotFilter.onchange = () => {
        minSlots = Number(slotFilter.value);
        state.genre = "";
        paint();
      };
    }
    const chips = h("div", { class: "hf-genres", role: "group", "aria-label": "Filter by genre" });

    function toggle(game, key) {
      const chosen = key ? [key] : game.choices.map((c) => c.key).filter((k) => state.keys.includes(k));
      if (chosen.length && chosen.every((k) => state.keys.includes(k))) state.keys = state.keys.filter((k) => !chosen.includes(k));
      else {
        const added = key || game.choices[0].key;
        state.keys = [...state.keys, added];
        if (minSlots) state.rooms[added] = { players: minSlots, count: 1 };
      }
      // Picking games sets the level again. It can be changed on the plan.
      state.tier = "";
      record("hosting_planner_started");
      if (isArena()) {
        reconcileArena();
        if (state.step !== "games") {
          state.step = root.dataset.step = "games";
          config.onChange?.({ option: state.option, step: state.step, quiet: false });
        }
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
        ...(primary?.pkg.files && game.support !== "Bring files" ? ["Bring files"] : []),
        ...(game.choices.length > 1 ? [game.choices.length + " versions"] : primary && game.choices[0].name !== "Original" ? [game.choices[0].name] : []),
        ...game.genres,
      ];
      const node = h(
        "article",
        { class: "hf-card", "data-slug": game.slug },
        h(
          "button",
          { class: "hf-card-main", "aria-label": game.title + ", " + (isArena() ? "Arena " : "") + badgeText(game.support), onclick: () => toggle(game) },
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
    let visible = list;
    function paint() {
      visible = minSlots ? measuredChoices(catalog, minSlots) : list;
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
      const filtered = Boolean(minSlots || state.term.trim() || state.genre || state.sort === "genre");
      grid.replaceChildren(
        ...groups.map((group) => h("section", {}, group.name && h("h3", {}, group.name, h("span", {}, String(group.games.length))), h("div", { class: "hf-grid", "data-short": String(!filtered) }, group.games.map(card)))),
      );
      if (!groups.length) grid.append(h("p", { class: "hf-empty" }, "No games match. Try another name or genre."));
      // Keep the next section close even with a large Arena catalog.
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
      const title = paths.find((p) => p.key === state.option).name;
      dock.replaceChildren(
        h("span", {}, h("strong", {}, isArena() && chosen.length ? "Arena " + levelName(tier()) : title),
          h("span", {}, pkg ? pkg.slots + " players · " + money(pkg.price) + "/mo" : label)),
      );
      if (!pkg) dock.append(h("button", { class: "hf-primary", disabled: !chosen.length, onclick: () => scrollToSection(side.querySelector(".hf-ask")) }, isArena() ? "Next: players" : "Review rooms", arrow()));
      if (!arena) return;

      arena.place.hidden = !pkg;
      arena.plan.hidden = !ready.plan();
      if (!pkg) {
        arena.plan.replaceChildren();
        return;
      }
      if (!arena.place.childElementCount) drawPlaces(arena.place);
      else refreshPings();
      if (ready.plan()) drawArenaPlan(arena.plan, side, dock);
      else {
        arena.plan.replaceChildren();
        side.append(h("dl", { class: "hf-details" }, row("Location", locationButton(true))), total(pkg));
        dock.append(locationButton());
      }
    }
    function locationButton(inSummary = false) {
      const choose = () => {
        const first = arena.place.querySelector(".hf-place:enabled");
        if (first && state.step === "place") scrollToSection(first, false, "nearest");
        else go("place");
      };
      return h("button", { class: inSummary ? "hf-change" : "hf-primary", onclick: choose }, "Choose location", !inSummary && arrow());
    }
    function chosenGames(chosen) {
      if (!chosen.length) return h("p", { class: "hf-none" }, "Pick your first game and your plan appears here. Choose as many as you want.");
      return h(
        "ul",
        { class: "hf-chosen", "aria-label": "Games you picked" },
        chosen.map((key) => {
          const game = byKey.get(key);
          const entry = lists[state.option].find((g) => g.slug === game.slug);
          return h("li", {}, art(game, "hf-thumb"), h("span", {}, fullName(game)), isArena() && badge(levelOf(data, key)), h("button", { "aria-label": "Remove " + fullName(game), onclick: () => { toggle(entry, key); side.querySelector("h3")?.focus({ preventScroll: true }); } }, cross()));
        }),
      );
    }
    function askPlayers(items, note) {
      return h(
        "div",
        { class: "hf-players" },
        h("h3", { class: "hf-ask", tabindex: "-1" }, "Players at once"),
        choices("Players", items, state.slots, (n) => {
          state.slots = n;
          if (!size() || !place() || state.step === "games") go("place");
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
      const update = (label) => {
        save();
        drawProgress();
        paintSide();
        side.querySelector(label)?.focus({ preventScroll: true });
      };
      function roomRow(c) {
        const game = byKey.get(c.key);
        const title = fullName(game);
        function picker(field, label, min, max) {
          const id = label + " for " + title;
          const select = h("select", { "aria-label": id }, Array.from({ length: max - min + 1 }, (_, i) =>
            h("option", { value: String(min + i) }, String(min + i))));
          select.value = String(c[field]);
          select.onchange = () => {
            state.rooms[c.key] = { ...selection(c.key), [field]: Number(select.value) };
            update('[aria-label="' + CSS.escape(id) + '"]');
          };
          return h("label", {}, label, select);
        }
        const entry = list.find((g) => g.slug === game.slug);
        return h("li", {},
          h("div", { class: "hf-room-title" }, art(game, "hf-thumb"), h("strong", {}, title),
            h("button", { "aria-label": "Remove " + title, onclick: () => { toggle(entry, c.key); side.querySelector("h3")?.focus(); } }, cross())),
          h("div", { class: "hf-pair" }, picker("players", "Slots per room", c.pkg.min, c.pkg.max),
            c.pkg.rooms > 1 ? picker("count", "Rooms", 1, c.pkg.rooms) : h("span", {}, "1 room max")),
          h("p", { class: "hf-fine" }, checkNote(c)),
        );
      }
      return [
        kicker(forge() ? "Forge" : "Orbit"),
        h("div", { class: "hf-level" },
          h("h3", { class: "hf-ask", tabindex: "-1" }, machineLabel()),
          h("button", { class: "hf-back", onclick: () => go(firstStep(state.option)) }, back(), "Change setup")),
        blocked.length > 0 && h("p", { class: "hf-fine" }, "Excluded from this setup: " + names(blocked) + "."),
        chosen.length ? h("ul", { class: "hf-rooms" }, review.checks.map(roomRow)) :
          h("p", { class: "hf-none" }, "Pick a game to start. Each game can have a different number of slots."),
        chosen.length > 1 && choices("When will these games run?", [
          { key: true, name: "Together" }, { key: false, name: "One at a time" },
        ], state.simultaneous, (v) => {
          state.simultaneous = v;
          update('.hf-timing [data-key="' + v + '"]');
        }, "hf-timing"),
        chosen.length > 0 && totals(review),
        h("button", { class: "hf-primary", disabled: !review.allowed, onclick: () => go(forge() ? "plan" : "place") },
          forge() ? "Review your plan" : "Choose region", arrow()),
      ];
    }

    const games = h("header", { class: "hf-pitch" }, ...heading(pitch.title, (!config.compact || !isArena()) && pitch.copy), h("ul", { class: "hf-points" }, pitch.points.map((text) => h("li", {}, tick(), text))));
    const build = h("div", { class: "hf-build" }, h("section", { class: "hf-pick", "aria-label": "Games" }, h("div", { class: "hf-tools" }, status, search, slotFilter.options.length > 1 && slotFilter, sort), chips, grid, !isArena() && dock), side);
    if (isArena()) {
      arena = {
        games, side, refresh: paintSide,
        place: h("section", { class: "hf-location", "aria-label": "Server location" }),
        plan: h("section", { class: "hf-plan", "aria-label": "Review your plan" }),
      };
      build.append(arena.place, arena.plan);
    }
    screen.append(games, build);
    if (isArena()) screen.append(dock);
    paint();
    paintSide();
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
    refreshPings();
  }
  let refreshPings = () => {};
  function ping(to) {
    const ms = pingBetween(origin(), to);
    if (ms === null) return h("span", { class: "hf-ping", "data-grade": "none" }, h("strong", {}, locating === "done" || !config.locate ? "—" : "…"), h("span", {}, locating === "done" || !config.locate ? "Choose where you are" : "Estimating"));
    const word = pingWord(ms);
    return h("span", { class: "hf-ping", "data-grade": word.toLowerCase().replace(" ", "-") }, h("strong", {}, "~" + ms, h("small", {}, " ms")), h("span", {}, word));
  }
  function drawPlaces(target = screen) {
    const cloud = state.option === "orbit";
    const options = cloud ? CLOUD_REGIONS : places;
    const cards = h("div", { class: "hf-places" });
    const from = h("select", { "aria-label": "Estimate ping from" }, h("option", { value: "" }, "My connection"), AREAS.map((a) => h("option", { value: a.name }, a.name)));
    from.value = state.area;
    from.onchange = () => {
      state.area = from.value;
      save();
      paint();
    };
    const status = h("p", { class: "hf-fine", role: "status" });
    function paint() {
      const available = cloud ? options : options.filter((p) => sizesFor(data, tier(), picks(), p.key).some((s) => s.slots === state.slots && !s.needs.length));
      const best = origin() && [...available].sort((a, b) => (pingBetween(origin(), a) ?? 1e9) - (pingBetween(origin(), b) ?? 1e9))[0];
      cards.replaceChildren(
        ...options.map((p) =>
          h(
            "button",
            { class: "hf-place", "data-key": p.key, disabled: !available.includes(p), "aria-pressed": String(p.key === (cloud ? state.cloud : state.region)), onclick: () => { state[cloud ? "cloud" : "region"] = p.key; go("plan"); } },
            h("span", { class: "hf-place-name" }, h("strong", {}, p.label), best === p && options.length > 1 && h("em", {}, "Closest")),
            ping(p),
            h("span", { class: "hf-place-go" }, cloud ? "Review license" : !available.includes(p) ? "Unavailable for this size" : state.region === p.key ? "Selected" : "Put my servers here", !cloud && state.region === p.key ? tick() : arrow()),
          ),
        ),
      );
      const latency = arena?.plan.querySelector(".hf-latency");
      if (latency && place()) latency.replaceWith(pingStat(place()));
      status.textContent = locating === "done" && !here && !state.area ? "We couldn’t work out where you are. Choose the closest area above." : "Estimated from distance. Your real ping depends on your internet provider.";
    }
    refreshPings = paint;
    const map = !cloud && config.statePaths?.length && options.some((p) => p.point) ? drawMap(options) : null;
    target.append(
      h("header", { class: "hf-pitch" }, ...heading(cloud ? "Choose your Lightsail region" : "Where do you want your servers?", options.length === 1 ? "We host in one location today. Check your ping, then choose it." : "Closer means less lag. Pick the one that’s best for most of your group.")),
      h("div", { class: cloud ? "hf-where hf-cloud" : "hf-where", "data-map": String(Boolean(map)) },
        cloud ? sizeReview(summary()) : map,
        h("div", { class: "hf-where-list" }, h("label", { class: "hf-from" }, "Estimate ping from", from), cards, status),
      ),
    );
    if (cloud) target.append(h("button", { class: "hf-back", onclick: () => go("games") }, back(), "Back to games"));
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

  function drawMachine() {
    const spec = setup();
    const next = h("button", { class: "hf-primary", disabled: true, onclick: () => go("games") }, "Choose games", arrow());
    const result = h("div", { class: "hf-verdict", "aria-live": "polite" });
    const note = h("p", { class: "hf-fine", role: "status" });
    const field = (label, key, max) => {
      const input = h("input", { type: "number", min: "1", max: String(max), step: "any", inputmode: "decimal", placeholder: "e.g. " + ({ cores: 6, ram: 16, disk: 100 })[key] });
      input.value = spec[key];
      input.oninput = () => {
        spec[key] = input.value;
        if (forge() && connected) note.textContent = "Using your machine’s games with the resources you entered.";
        save();
        paint();
      };
      return [h("label", {}, label, input), input];
    };
    const [coresLabel, cores] = field(forge() ? "CPU cores" : "vCPUs", "cores", 4096);
    const [ramLabel, ram] = field("Memory (GB)", "ram", 65536);
    const [diskLabel, disk] = field("Free storage (GB, optional)", "disk", 1000000);
    const system = h("div", {});
    const modes = h("div", {});
    const inputs = h("div", { class: "hf-specs" },
      h("div", { class: "hf-pair" }, coresLabel, ramLabel), diskLabel,
      h("p", { class: "hf-fine" }, forge() ? "Enter what you can spare after other apps. Leave room for the game if you also play here." :
        "Use the resources on your Lightsail server. It needs at least 4 GB of RAM and a public IPv4 address."));
    function paintSystem() {
      system.replaceChildren(forge() ?
        choices("Operating system", [{ key: "windows", name: "Windows PC" }, { key: "ubuntu", name: "Ubuntu server" }], spec.os, (os) => {
          connected = null;
          note.textContent = "";
          spec.os = os;
          save();
          paintSystem();
          paint();
          system.querySelector('[data-key="' + os + '"]').focus();
        }) :
        h("div", { class: "hf-system" }, tick(), "Ubuntu 24.04 · Amazon Lightsail"));
      modes.replaceChildren(choices("How to plan", [
        { key: false, name: "Build from games", note: "What specs do I need?" },
        { key: true, name: "Check my hardware", note: "What can I run?" },
      ], spec.budget, (budget) => {
        spec.budget = budget;
        save();
        paintSystem();
        paint();
        modes.querySelector('[data-key="' + budget + '"]').focus();
      }));
      inputs.hidden = !spec.budget;
    }
    const fill = (detected, message, caps = null) => {
      if (!system.isConnected) return;
      connected = caps;
      spec.os = detected.os;
      spec.budget = true;
      for (const key of ["cores", "ram", "disk"]) spec[key] = detected[key] == null ? "" : String(detected[key]);
      cores.value = spec.cores;
      ram.value = spec.ram;
      disk.value = spec.disk;
      note.textContent = message;
      save();
      paintSystem();
      paint();
    };
    const gb = (mb) => mb == null ? undefined : Math.floor(mb / 102.4) / 10;
    const quick = h("div", { class: "hf-quick" });
    if (forge() && connected) note.textContent = "Using your connected machine. Choose an operating system to start a manual plan.";
    if (forge() && config.scan)
      quick.append(h("button", { class: "hf-second", onclick: async () => {
        note.textContent = "Reading this PC…";
        try {
          const { profile } = await config.scan();
          if (!profile?.memory?.totalMB || !profile.cpu?.cores) throw Error();
          const os = profile.os?.family === "windows" ? "windows" :
            /ubuntu/i.test(profile.os?.name || "") ? "ubuntu" : "";
          if (!os) {
            fill({ os: "" }, "We couldn’t confirm a supported system on this computer. Enter the details of a Windows PC or Ubuntu server.");
            return;
          }
          fill({ os, cores: profile.cpu.cores, ram: gb(profile.memory.availableMB ?? profile.memory.totalMB), disk: gb(profile.storage?.installDrive?.freeMB) },
            "Check the cores you can spare and the drive you’ll use. " + (profile.memory.availableMB == null ? "Memory shows the total installed." : "Memory shows what’s free right now."));
        } catch {
          note.textContent = "Couldn’t read this PC. Enter the numbers below.";
        }
      } }, "Check this PC"));
    if (forge() && config.hosts) {
      const find = h("button", { class: "hf-second", onclick: async () => {
        find.disabled = true;
        note.textContent = "Looking for your machines…";
        try {
          const { machines = [] } = await config.hosts();
          const live = machines.filter((m) => m.pairedAt && m.capabilities?.system && Date.now() - Date.parse(m.lastSeen) < 90000);
          note.textContent = live.length ? "" : "No connected machine is reporting right now.";
          for (const old of quick.querySelectorAll("[data-machine]")) old.remove();
          for (const m of live) {
            const caps = m.capabilities;
            quick.append(h("button", { class: "hf-second", "data-machine": "", onclick: () => fill({
              os: caps.system, cores: Math.floor((caps.idleCores ?? caps.cores ?? 0) * 10) / 10,
              ram: gb(caps.availableMB), disk: gb(caps.free / 1048576),
            }, "Showing the games and free resources reported by " + m.name + ". Select an operating system to plan a different machine.", caps) }, m.name));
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
      refreshMachine();
      const chosen = picks();
      drawProgress();
      next.disabled = !ready.games();
      const valid = validSetup();
      const list = lists[state.option];
      const blocked = data.games.filter((g) => !catalog.entries.get(g.key).pkg || catalog.entries.get(g.key).state === "small").map((g) => g.key);
      const measured = list.filter((g) => g.choices.some((c) => {
        const check = catalog.entries.get(c.key);
        return check.through >= check.pkg.min;
      })).length;
      const message = !spec.os ? "Choose your operating system" : !valid ? "Enter your available hardware" :
        !list.length ? "No matches on this machine" : plural(list.length, "game") + " to explore";
      result.replaceChildren(...[
        kicker(spec.budget ? "What can I run?" : "What do I need?"),
        h("h3", {}, message),
        !valid ? h("p", {}, !forge() && +spec.ram < 4 ? "Lightsail requires at least 4 GB of memory for this setup." :
          "We’ll check the server software first, then the resources each game needs.") :
          h("p", {}, "For " + systemName() + ". " + (measured ? plural(measured, "game") + " with measured slot counts. " : "") +
            (list.length > measured ? "We’ll flag games where we still need measurements." : "Choose different slot counts for each game.")),
        valid && list.length > 0 && h("div", { class: "hf-strip" }, arrange(list, { popular }).flatMap((g) => g.games).slice(0, 6).map((g) => h("span", { title: g.title }, art(g)))),
        valid && chosen.length > 0 && h("p", {}, "From your picks: " + names(chosen) + "."),
        valid && blocked.length > 0 && h("details", { class: "hf-blocked" },
          h("summary", {}, "Unavailable on this machine (" + blocked.length + ")"),
          h("ul", { class: "hf-checks" }, blocked.map((key) => {
            const check = catalog.entries.get(key);
            return h("li", { "data-state": check.state }, h("span", {}, fullName(byKey.get(key))),
              h("em", {}, check.reasons?.length ? "Needs " + listNames(check.reasons) : forge() && connected ? "Missing on this machine" : "Unavailable for " + systemName()));
          }))),
        valid && !list.length && h("p", {}, "Check your settings or choose Arena to use PlayBound’s hardware."),
        next,
      ].filter(Boolean));
    }
    screen.append(
      h("header", { class: "hf-pitch" }, ...heading(forge() ? "What will you host on?" : "Plan your Lightsail server",
        forge() ? "Choose your server’s operating system. Start with the games you want or check a machine you already have." :
          "Size a new Ubuntu server or check one you already rent. Amazon bills you for the machine separately.")),
      h("div", { class: "hf-machine" },
        h("div", { class: "hf-box" }, kicker("Operating system"), system,
          quick.childElementCount > 0 && quick, note, kicker("How do you want to plan?"), modes, inputs),
        h("div", { class: "hf-box" }, result),
      ),
    );
    paintSystem();
    paint();
  }
  function checkNote(c) {
    const files = c.pkg.files ? "Bring your server files. " : "";
    if (!c.through) return files + "No current slot measurements.";
    return files + (c.measured ? "Measured up to " : "Estimate only. Measured up to ") + plural(c.through, "slot") + ".";
  }
  function totals(review) {
    const { required, missing, diskKnown, rooms, slots, errors } = review;
    const budget = machine();
    function metric(field, label) {
      const value = required[field];
      const limit = budget[field];
      const unit = field === "cores" ? "" : " GB";
      const partial = field === "disk" ? !diskKnown : !!missing.length;
      return h("div", { class: "hf-stat" },
        h("strong", {}, value ? value + (partial ? "+" : "") + unit : "Unknown"),
        h("span", {}, label),
        limit != null && h("small", {}, "of " + limit + unit));
    }
    return h("div", { class: "hf-totals", "aria-live": "polite" },
      h("strong", {}, plural(rooms, "room") + " · " + plural(slots, "slot") + " at once"),
      h("div", { class: "hf-requirements" }, metric("cores", forge() ? "CPU cores" : "vCPUs"), metric("ram", "Memory"), metric("disk", "Storage")),
      errors.map((message) => h("p", { class: "hf-alert" }, message)),
      !errors.length && setup().budget && review.exact && h("p", { class: "hf-fit" }, tick(), budget.disk ? "Fits your hardware" : "Fits CPU and memory. Check storage."),
      missing.length > 0 && h("p", { class: "hf-fine" }, "Partial estimate. We don’t have measurements at this size for " + names(missing.map((c) => c.key)) + "."),
      !diskKnown && h("p", { class: "hf-fine" }, "Some install sizes are unknown. Leave extra storage."),
      h("p", { class: "hf-fine" }, state.simultaneous || review.checks.length === 1 ?
        "Measured loads include 20% headroom." : "Uses the busiest game’s CPU and RAM, plus storage for every install."),
    );
  }
  function sizeReview(review) {
    return h("section", { class: "hf-box hf-review" },
      kicker(machineLabel()),
      h("h3", {}, forge() ? "Hardware for your servers" : "Your Lightsail requirements"),
      totals(review),
      h("ul", { class: "hf-checks" }, review.checks.map((c) =>
        h("li", { "data-state": c.measured ? "yes" : "unknown" }, art(byKey.get(c.key), "hf-thumb"),
          h("span", {}, fullName(byKey.get(c.key)), h("small", {}, checkNote(c))),
          h("em", {}, plural(c.count, "room") + " × " + plural(c.players, "slot"))))),
      h("p", { class: "hf-fine" }, forge() ? "Keep this machine online while friends play. Each machine on your license has its own limits." :
        "Amazon bills separately. Use a running Ubuntu server with a public IPv4 address or compare monthly prices in the launcher. Lightsail plans start at 4 GB of memory."),
    );
  }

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
        h("p", {}, "Change maps, manage players, make backups and use the console from My Servers. Try it now on a practice server. Nothing you do there is real."),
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
      ? h("section", { class: "hf-box hf-boost" },
          h("div", { class: "hf-box-title" }, icon("multiplayer"), h("h3", {}, "Your Party Boost"), h("span", { class: "hf-plus" }, "+" + config.boost.seats + " spots")),
          h("p", {}, "Join any party and it can grow by " + config.boost.seats + " extra spots, even when every spot on your servers is taken. It’s included in your plan."),
          h("p", { class: "hf-fine" }, "One boost per party, and one party at a time. Your admins share it. Game limits and available capacity apply, and it doesn’t change the size of your dedicated servers."))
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
        config.boost?.enabled && row("Party Boost", "+" + config.boost.seats + " spots")),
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
    if (arena && ready.plan() && sizes().some((s) => !stock.includes(s.slots))) arena.refresh();
  }

  function drawSoftwarePlan() {
    const forge = state.option === "forge";
    const name = forge ? "Forge" : "Orbit";
    const chosen = picks();
    const list = lists[state.option];
    const cost = licensePrice(state.machines, state.yearly);
    const review = summary();
    const at = CLOUD_REGIONS.find((r) => r.key === state.cloud);
    const pilot = !onSale[state.option];
    const action = pilot
      ? h("div", { class: "hf-pilot" }, h("strong", {}, name + " isn’t on sale yet"), h("p", {}, "It’s in a private pilot. Want servers today? Arena runs them for you."), h("button", { class: "hf-primary", onclick: () => open("arena") }, "See this on Arena", arrow()))
      : config.license
        ? null
        : config.openServers
          ? h("button", { class: "hf-primary hf-buy", onclick: () => config.openServers(state.option, { machines: state.machines, period: state.yearly ? "year" : "month" }) }, "Review license in My Servers", arrow())
          : config.signIn
            ? h("button", { class: "hf-primary hf-buy", onclick: () => config.signIn() }, "Sign in to continue", arrow())
            : h("p", { class: "hf-fine" }, "This license isn’t available on your account yet.");
    const boost = config.boost?.enabled
      ? h("section", { class: "hf-box hf-boost" }, h("div", { class: "hf-box-title" }, icon("multiplayer"), h("h3", {}, "Party Boost comes with Arena")), h("p", {}, "Arena plans add " + config.boost.seats + " extra spots to any party you join. " + name + " doesn’t include it, but your parties work the same."), h("button", { class: "hf-second", onclick: () => open("arena") }, "Compare with Arena"))
      : null;
    const form = !pilot && config.license ? h("div", { class: "hf-box pb-planner" }) : null;
    screen.append(
      h("div", { class: "hf-plan" },
        h("header", { class: "hf-plan-head" },
          icon(state.option, "hf-plan-icon"),
          h("div", {}, kicker(forge ? "Dedicated servers on your machine" : "Always-on servers in your cloud account"), h("h2", { tabindex: "-1" }, name), h("p", {}, forge ? "PlayBound sets up and runs the servers. You supply the machine." : "PlayBound sets up and runs the servers. Amazon hosts them in " + at.label.split(" · ").at(-1) + ".")),
          h("div", { class: "hf-price" }, h("strong", {}, cost.price), h("span", {}, "per " + cost.per)),
        ),
        h("div", { class: "hf-stats" },
          stat(String(review.slots), "slots at once"),
          stat(String(chosen.length), chosen.length === 1 ? "game picked" : "games and editions picked"),
          stat(String(state.machines), state.machines === 1 ? "machine on your license" : "machines on your license"),
          forge ? stat(systemName(), "operating system") : pingStat(at),
        ),
        h("div", { class: "hf-plan-body" },
          h("div", { class: "hf-plan-main" },
            h("section", { class: "hf-box hf-settings" },
              h("button", { class: "hf-second", onclick: () => go("games") }, "Edit rooms and slots"),
              setting("Machines on your license", choices("Machines", licenses.map((l) => ({ key: l.machines, name: plural(l.machines, "machine"), note: "$" + (state.yearly ? l.annual + "/year" : l.monthly + "/month") })), state.machines, (n) => { state.machines = n; redraw('.hf-machines [data-key="' + n + '"]'); }, "hf-machines")),
              setting("Billing", choices("Billing", [{ key: true, name: "Yearly" }, { key: false, name: "Monthly" }], state.yearly, (v) => { state.yearly = v; redraw('.hf-billing [data-key="' + v + '"]'); }, "hf-billing"), cost.saving),
              !forge && setting("Cloud location", choices("Cloud location", CLOUD_REGIONS.map((r) => { const ms = pingBetween(origin(), r); return { key: r.key, name: r.label.split(" · ").at(-1), note: ms === null ? "" : "~" + ms + " ms" }; }), state.cloud, (key) => { state.cloud = key; redraw('.hf-spots [data-key="' + key + '"]'); }, "hf-spots")),
            ),
            sizeReview(review),
            gameStrip(list, chosen, plural(list.length, "game") + " to choose from", "Swap games on the same machine. Some need your files or a performance check.", () => showGames(list)),
            panelBox(),
            partyBox(boost),
            form,
            questionsBox(),
          ),
          h("aside", { class: "hf-order", "aria-label": "Order summary" },
            kicker("Your order"),
            h("dl", {}, row("Plan", name), row("License", plural(state.machines, "machine")), row(forge ? "Machine" : "Cloud server", forge ? systemName() : "Billed by Amazon"), !forge && row("Location", at.label.split(" · ").at(-1))),
            h("p", { class: "hf-total" }, h("span", {}, state.yearly ? "Yearly license" : "Monthly license"), h("strong", {}, cost.price)),
            !forge && h("p", { class: "hf-fine" }, "License only. Amazon bills you separately for Lightsail."),
            action,
            form && h("button", { class: "hf-primary hf-buy", onclick: () => form.scrollIntoView({ block: "center" }) }, "Continue to your license", arrow()),
          ),
        ),
        h("button", { class: "hf-back", onclick: () => go("games") }, back(), "Change games"),
      ),
    );
    if (form) config.license(form, { machines: state.machines, period: state.yearly ? "year" : "month" });
    refreshPings = () => state.option === "orbit" && state.step === "plan" && draw();
    if (!forge) void locate();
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
    const { required, exact } = summary();
    return { region: state.cloud, ...required, exact };
  }
  return { open, go: (step) => go(step, { quiet: true }), state, cloudPlan };
}
