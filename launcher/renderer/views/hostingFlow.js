import { packageOptions, licenses, paths } from "./planner.js";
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
  machineCheck,
  machineNeeds,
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
  forge: [["games", "Games and players"], ["place", "Your machine"], ["plan", "Your plan"]],
  orbit: [["games", "Games and players"], ["place", "Cloud location"], ["plan", "Your plan"]],
};
const PLAYER_CHOICES = [4, 8, 16, 24, 32, 64];
const PITCH = {
  arena: {
    title: "Pick the games for your dedicated servers",
    copy: "These are real dedicated servers that we run for you. They stay on when you log off, so your friends can keep playing without you.",
    points: ["Always on, even when you're not", "We bring the hardware and software", "Change games at any time"],
  },
  forge: {
    title: "Pick the games you want to host",
    copy: "Turn your own PC or rented server into dedicated game servers. They keep running after you close PlayBound, for as long as the machine is on.",
    points: ["Dedicated servers on your machine", "PlayBound handles the setup", "Limited only by your hardware"],
  },
  orbit: {
    title: "Pick the games you want to host",
    copy: "Run dedicated servers in your own Amazon cloud account. They stay on when you log off, and you own the servers.",
    points: ["Always on, even when you’re not", "In your own cloud account", "Limited only by the server you choose"],
  },
};

/**
 * The hosting buying flow. Arena keeps all three steps together on one page:
 * games and players, where it runs, then the plan with its price.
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
  const lists = Object.fromEntries(paths.map((p) => [p.key, gameList(data, p.key)]));
  const byKey = new Map(data.games.map((g) => [g.key, g]));
  const onSale = { arena: data.plans.length > 0, ...data.software };
  const state = {
    option: "arena",
    step: "games",
    keys: [],
    tier: "",
    slots: 0,
    region: "",
    players: 0,
    cloud: "",
    os: "windows",
    cores: "",
    ram: "",
    checked: false,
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

  restore();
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
  const isArena = () => state.option === "arena";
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
  const ready = {
    games: () => true,
    place: () => picks().length > 0 && Boolean(isArena() ? size() : state.players),
    plan: () => ready.place() && Boolean(isArena() ? place() : state.option === "orbit" ? state.cloud : state.checked),
  };

  function restore() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(SAVE_KEY) || "null");
      if (saved?.expires > Date.now() && Array.isArray(saved.keys))
        for (const key of Object.keys(state)) if (typeof saved[key] === typeof state[key]) state[key] = saved[key];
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
    state.step = start.step || (config.resume ? state.step : "games");
    state.term = state.genre = "";
    state.keys = state.keys.filter((key) => byKey.has(key));
    if (!lists[state.option]) state.option = "arena";
    if (state.region && !places.some((p) => p.key === state.region)) state.region = "";
  }
  function save() {
    try {
      sessionStorage.setItem(SAVE_KEY, JSON.stringify({ ...state, term: "", expires: Date.now() + 2 * 3600000 }));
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
    let to = order.includes(step) ? step : "games";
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
  function open(option, step = "games", quiet = false) {
    if (!lists[option]) return;
    state.option = option;
    state.genre = state.term = "";
    go(step, { quiet });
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
    else if (state.option === "forge") drawMachine();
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
  const badgeText = (support) => (isArena() ? levelName(support) : support === "Ubuntu with server files" ? "Ubuntu" : support);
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
    const genres = genreCounts(list);
    const chips = h("div", { class: "hf-genres", role: "group", "aria-label": "Filter by genre" });

    function toggle(game, key) {
      const chosen = key ? [key] : game.choices.map((c) => c.key).filter((k) => state.keys.includes(k));
      if (chosen.length && chosen.every((k) => state.keys.includes(k))) state.keys = state.keys.filter((k) => !chosen.includes(k));
      else state.keys = [...state.keys, key || game.choices[0].key];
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
      for (const card of grid.querySelectorAll('[data-slug="' + CSS.escape(game.slug) + '"]')) setOn(card, game);
    }
    function setOn(card, game) {
      const on = game.choices.some((c) => state.keys.includes(c.key));
      card.dataset.on = String(on);
      card.querySelector(".hf-card-main").setAttribute("aria-pressed", String(on));
      for (const chip of card.querySelectorAll("[data-key]")) chip.setAttribute("aria-pressed", String(state.keys.includes(chip.dataset.key)));
    }
    function card(game) {
      const node = h(
        "article",
        { class: "hf-card", "data-slug": game.slug },
        h(
          "button",
          { class: "hf-card-main", "aria-label": game.title + ", " + (isArena() ? "Arena " : "") + badgeText(game.support), onclick: () => toggle(game) },
          art(game),
          badge(game.support),
          h("span", { class: "hf-card-tick" }, tick()),
          h("span", { class: "hf-card-copy" }, h("strong", {}, game.title), h("span", {}, [...(game.choices.length > 1 ? [game.choices.length + " versions"] : []), ...game.genres].slice(0, 2).join(" · "))),
        ),
        game.choices.length > 1 &&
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
    function paint() {
      const groups = arrange(list, { ...state, popular });
      const shown = new Set(groups.flatMap((g) => g.games.map((x) => x.slug))).size;
      status.textContent = shown === list.length ? list.length + " games to choose from" : shown + " of " + list.length + " games";
      chips.replaceChildren(
        ...[["", list.length], ...genres].map(([name, count]) =>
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
      // Keep the next section close even with a large Arena catalog.
      else if (!filtered && list.length > 12)
        grid.append(
          h("button", { class: "hf-more", onclick: (event) => { grid.querySelector(".hf-grid").dataset.short = "false"; event.currentTarget.remove(); } }, "Show all " + list.length + " games"),
        );
    }
    function paintSide() {
      const chosen = picks();
      side.replaceChildren(...(isArena() ? arenaSide(chosen) : softwareSide(chosen)));
      const label = chosen.length ? plural(chosen.length, "game") : "No games yet";
      const pkg = isArena() && ready.place() && size();
      const title = paths.find((p) => p.key === state.option).name;
      dock.replaceChildren(
        h("span", {}, h("strong", {}, isArena() && chosen.length ? "Arena " + levelName(tier()) : title),
          h("span", {}, pkg ? pkg.slots + " players · " + money(pkg.price) + "/mo" : label)),
      );
      if (!pkg) dock.append(h("button", { class: "hf-primary", disabled: !chosen.length, onclick: () => scrollToSection(side.querySelector(".hf-ask")) }, "Next: players", arrow()));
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
        h("h3", { class: "hf-ask", tabindex: "-1" }, isArena() ? "Players at once" : "How many people do you want to be able to play on your servers?"),
        choices("Players", items, isArena() ? state.slots : state.players, (n) => {
          if (!isArena()) {
            state.players = n;
            go(ready.plan() ? "plan" : "place");
            return;
          }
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
      const forge = state.option === "forge";
      const systems = [...new Set(chosen.map((key) => lists[state.option].find((g) => g.slug === byKey.get(key).slug).choices.find((c) => c.key === key).support))];
      const shared = ["Windows", "Ubuntu"].filter((os) => systems.every((s) => s.includes(os)));
      return [
        kicker("Your " + levelName(state.option) + " plan"),
        h("div", { class: "hf-level", "aria-live": "polite" },
          h("h3", { tabindex: "-1" }, !chosen.length ? "Not started yet" : plural(chosen.length, "game") + " picked"),
          chosen.length > 0 && h("p", {}, forge ? (shared.length ? "All of them run on " + listNames(shared).replace(" and ", " or ") + "." : "These need both a Windows PC and an Ubuntu machine.") : "All of them run on one cloud server that PlayBound sets up for you."),
        ),
        chosenGames(chosen),
        askPlayers(
          PLAYER_CHOICES.map((n) => ({ key: n, name: String(n), note: "players", off: chosen.length ? "" : "Pick a game first" })),
          chosen.length ? "This works out the " + (forge ? "machine" : "cloud server") + " you need. It isn’t a limit." : "Pick at least one game first.",
        ),
      ];
    }

    const games = h("header", { class: "hf-pitch" }, ...heading(pitch.title, !config.compact && pitch.copy), h("ul", { class: "hf-points" }, pitch.points.map((text) => h("li", {}, tick(), text))));
    const build = h("div", { class: "hf-build" }, h("section", { class: "hf-pick", "aria-label": "Games" }, h("div", { class: "hf-tools" }, status, search, sort), chips, grid), side);
    if (isArena()) {
      arena = {
        games, side, refresh: paintSide,
        place: h("section", { class: "hf-location", "aria-label": "Server location" }),
        plan: h("section", { class: "hf-plan", "aria-label": "Review your plan" }),
      };
      build.append(arena.place, arena.plan);
    }
    screen.append(games, build, dock);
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
            h("span", { class: "hf-place-go" }, !available.includes(p) ? "Unavailable for this size" : !cloud && state.region === p.key ? "Selected" : "Put my servers here", !cloud && state.region === p.key ? tick() : arrow()),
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
      h("header", { class: "hf-pitch" }, ...heading("Where do you want your servers?", options.length === 1 ? "We host in one location today. Check your ping, then choose it." : "Closer means less lag. Pick the one that’s best for most of your group.")),
      h("div", { class: "hf-where", "data-map": String(Boolean(map)) },
        map,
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
    const result = h("div", { class: "hf-verdict", "aria-live": "polite" });
    const note = h("p", { class: "hf-fine", role: "status" });
    const field = (label, key, max) => {
      const input = h("input", { type: "number", min: "1", max: String(max), step: "0.5", inputmode: "decimal", placeholder: "e.g. " + (key === "cores" ? 6 : 16) });
      input.value = state[key];
      input.oninput = () => {
        state[key] = input.value;
        save();
        paint();
      };
      return [h("label", {}, label, input), input];
    };
    const [coresLabel, cores] = field("CPU cores", "cores", 1024);
    const [ramLabel, ram] = field("Memory (GB)", "ram", 65536);
    const system = h("div", {});
    const paintSystem = () =>
      system.replaceChildren(choices("Operating system", [{ key: "windows", name: "Windows PC" }, { key: "ubuntu", name: "Ubuntu server" }], state.os, (os) => { state.os = os; save(); paintSystem(); paint(); system.querySelector('[data-key="' + os + '"]').focus(); }));
    const fill = (spec, message) => {
      for (const key of ["cores", "ram", "os"]) if (spec[key]) state[key] = String(spec[key]);
      cores.value = state.cores;
      ram.value = state.ram;
      note.textContent = message;
      save();
      paintSystem();
      paint();
    };
    const quick = h("div", { class: "hf-quick" });
    if (config.scan)
      quick.append(h("button", { class: "hf-second", onclick: async () => {
        note.textContent = "Reading this PC…";
        try {
          const { profile } = await config.scan();
          if (!profile?.memory?.totalMB || !profile.cpu?.cores) throw Error();
          fill({ cores: profile.cpu.cores, ram: Math.floor((profile.memory.totalMB / 1024) * 10) / 10 }, "These are this PC’s totals. Lower them if you also play on it.");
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
          note.textContent = live.length ? "" : "No connected machine is reporting right now.";
          for (const old of quick.querySelectorAll("[data-machine]")) old.remove();
          for (const m of live) quick.append(h("button", { class: "hf-second", "data-machine": "", onclick: () => fill({ os: m.capabilities.system, cores: Math.floor((m.capabilities.idleCores || m.capabilities.cores || 0) * 10) / 10, ram: Math.floor((m.capabilities.availableMB || 0) / 102.4) / 10 }, "What " + m.name + " has free right now.") }, m.name));
        } catch {
          note.textContent = "Sign in with a connected machine, or enter the numbers below.";
        } finally {
          find.disabled = false;
        }
      } }, "Use a connected machine");
      quick.append(find);
    }
    function paint() {
      const chosen = picks();
      const checks = machineCheck(data, chosen, state.players, { cores: +state.cores, ram: +state.ram, os: state.os });
      const needs = machineNeeds(data, chosen, state.players, state.os);
      const entered = +state.cores > 0 && +state.ram > 0;
      const ok = checks.filter((c) => c.state === "yes").length;
      const unsure = checks.filter((c) => c.state === "unknown").length;
      const verdict = !entered
        ? "What your games need"
        : ok === checks.length
          ? "Your machine can run " + (ok === 1 ? "it" : "all of them")
          : ok
            ? "Your machine can run " + ok + " of " + checks.length + (unsure === checks.length - ok ? ", and we haven’t measured the rest" : "")
            : unsure === checks.length
              ? "We haven’t measured these yet"
              : "Your machine may not be enough";
      const words = {
        yes: () => "Fits",
        small: (c) => "Needs " + need(c.need),
        system: (c) => "Needs " + c.support.replace("Ubuntu with server files", "Ubuntu"),
        unknown: (c) => (c.need ? "Needs " + need(c.need) : "Not measured yet"),
      };
      result.replaceChildren(
        h("h3", {}, verdict),
        h("ul", { class: "hf-checks" }, checks.map((c) => h("li", { "data-state": c.state }, art(byKey.get(c.key), "hf-thumb"), h("span", {}, fullName(byKey.get(c.key))), h("em", {}, c.state === "yes" && tick(), words[c.state](c))))),
        ...(needs.one ? [h("p", { class: "hf-fine" }, (checks.length > 1 ? "One game at a time needs " + need(needs.one) + ". All at once needs " + need(needs.all) + ". " : "") + (needs.exact ? "Measured on our own servers, with room to spare." : "A starting estimate. We haven’t measured this many players yet."))] : []),
      );
    }
    screen.append(
      h("header", { class: "hf-pitch" }, ...heading("What will your servers run on?", "Tell us about your machine and we’ll check it against your games. You can change it later.")),
      h("div", { class: "hf-machine" },
        h("div", { class: "hf-box" }, quick.childElementCount > 0 && quick, note, system, h("div", { class: "hf-pair" }, coresLabel, ramLabel)),
        h("div", { class: "hf-box" }, result),
      ),
      h("div", { class: "hf-next" }, h("button", { class: "hf-back", onclick: () => go("games") }, back(), "Back to games"), h("button", { class: "hf-primary", onclick: () => { state.checked = true; go("plan"); } }, "See your plan", arrow())),
    );
    paintSystem();
    paint();
  }
  const need = (n) => plural(Math.ceil(n.cores), "CPU core") + " and " + Math.ceil(n.ram) + " GB of memory";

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
    const needs = machineNeeds(data, chosen, state.players, forge ? state.os : "ubuntu");
    const at = CLOUD_REGIONS.find((r) => r.key === state.cloud);
    const together = !forge && chosen.length > 1 && packageOptions(data, chosen.map((key) => ({ key, players: 1, count: 1 })), true);
    const pilot = !onSale[state.option];
    const action = pilot
      ? h("div", { class: "hf-pilot" }, h("strong", {}, name + " isn’t on sale yet"), h("p", {}, "It’s in a private pilot. Want servers today? Arena runs them for you."), h("button", { class: "hf-primary", onclick: () => open("arena") }, "See this on Arena", arrow()))
      : config.license
        ? null
        : config.openServers
          ? h("button", { class: "hf-primary hf-buy", onclick: () => config.openServers(state.option) }, "Continue in My Servers", arrow())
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
          stat("Your hardware", "sets how many can play"),
          stat("No set limit", "on servers at once"),
          stat(String(list.length), "games you can host"),
          forge ? stat(String(state.machines), state.machines === 1 ? "machine on your license" : "machines on your license") : pingStat(at),
        ),
        h("div", { class: "hf-plan-body" },
          h("div", { class: "hf-plan-main" },
            h("section", { class: "hf-box hf-settings" },
              setting("Players to plan for", choices("Players", PLAYER_CHOICES.map((n) => ({ key: n, name: String(n) })), state.players, (n) => { state.players = n; redraw('.hf-sizes [data-key="' + n + '"]'); }, "hf-sizes")),
              setting("Machines on your license", choices("Machines", licenses.map((l) => ({ key: l.machines, name: plural(l.machines, "machine"), note: "$" + (state.yearly ? l.annual + "/year" : l.monthly + "/month") })), state.machines, (n) => { state.machines = n; redraw('.hf-machines [data-key="' + n + '"]'); }, "hf-machines")),
              setting("Billing", choices("Billing", [{ key: true, name: "Yearly" }, { key: false, name: "Monthly" }], state.yearly, (v) => { state.yearly = v; redraw('.hf-billing [data-key="' + v + '"]'); }, "hf-billing"), cost.saving),
              !forge && setting("Cloud location", choices("Cloud location", CLOUD_REGIONS.map((r) => { const ms = pingBetween(origin(), r); return { key: r.key, name: r.label.split(" · ").at(-1), note: ms === null ? "" : "~" + ms + " ms" }; }), state.cloud, (key) => { state.cloud = key; redraw('.hf-spots [data-key="' + key + '"]'); }, "hf-spots")),
            ),
            h("section", { class: "hf-box" }, h("h3", {}, forge ? "The machine you need" : "The cloud server you need"),
              needs.one
                ? h("div", { class: "hf-needs" }, stat(need(needs.one), chosen.length > 1 ? "to run one game at a time" : "for " + names(chosen)), chosen.length > 1 && stat(need(needs.all), "to run them all at once"))
                : h("p", {}, "We haven’t measured these games yet, so we can’t suggest a size."),
              needs.one && h("p", { class: "hf-fine" }, (needs.exact ? "For " + state.players + " players on each server, with room to spare." : "A starting estimate for " + state.players + " players on each server.") + (needs.unknown.length ? " Not measured yet: " + names(needs.unknown) + "." : "") + (forge ? "" : " Amazon bills you for the server.")),
              together && !together.standard.includes("ubuntu") && h("p", { class: "hf-fine" }, "This mix may need more than one cloud server."),
            ),
            gameStrip(list, chosen, "Host any of these " + list.length + " games", "Your license isn’t tied to the ones you picked. Swap whenever you like.", () => showGames(list)),
            panelBox(),
            partyBox(boost),
            form,
            questionsBox(),
          ),
          h("aside", { class: "hf-order", "aria-label": "Order summary" },
            kicker("Your order"),
            h("dl", {}, row("Plan", name), row("License", plural(state.machines, "machine")), row(forge ? "Machine" : "Cloud server", forge ? "Yours" : "Billed by Amazon"), !forge && row("Location", at.label.split(" · ").at(-1))),
            h("p", { class: "hf-total" }, h("span", {}, state.yearly ? "Yearly total" : "Monthly total"), h("strong", {}, cost.price)),
            action,
            form && h("button", { class: "hf-primary hf-buy", onclick: () => form.scrollIntoView({ block: "center" }) }, "Continue to your license", arrow()),
          ),
        ),
        h("button", { class: "hf-back", onclick: () => go("games") }, back(), "Change games"),
      ),
    );
    if (form) config.license(form, { machines: state.machines, period: state.yearly ? "year" : "month" });
    refreshPings = () => state.step === "plan" && draw();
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
  return { open, go: (step) => go(step, { quiet: true }), state };
}
