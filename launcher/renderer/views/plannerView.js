import { machineGames as hostGames } from "./hostGames.js";
import {
  placeWorkloads,
  agentCompatibility,
  packageOptions,
  optionSupport,
  currentFit,
  estimate,
  paths,
  licenses,
} from "./planner.js";

const displayName = (g) =>
  g.name === "Base game" ? g.title : g.name.toLowerCase().startsWith(g.title.toLowerCase())
    ? g.name
    : g.title + " · " + g.name;
const dollars = (n) => "$" + (n / 100).toFixed(2);
const round = (n) => Math.ceil(n * 10) / 10;
const quantity = (n, label) => n + " " + label + (n === 1 ? "" : "s");
const tierName = (key) => key[0].toUpperCase() + key.slice(1);
const element = (parent, tag, text = "", style = "") => {
  const e = document.createElement(tag);
  if (style) e.className = style;
  e.textContent = text;
  parent.append(e);
  return e;
};
function button(parent, text, action, primary = false) {
  const b = element(parent, "button", text, primary ? "pbp-primary" : "");
  b.type = "button";
  b.onclick = action;
  return b;
}
function field(parent, label, options) {
  const wrap = element(parent, "label", label);
  const input = element(wrap, options ? "select" : "input");
  for (const [key, name] of options || [])
    element(input, "option", name).value = key;
  return input;
}
function number(parent, label, initial, max) {
  const input = field(parent, label);
  input.type = "number";
  input.min = "1";
  input.max = String(max);
  input.value = initial;
  return input;
}
function jump(node) {
  node.scrollIntoView({ block: "start" });
  node.focus({ preventScroll: true });
}
function picture(parent, src) {
  const box = element(parent, "span", "", "pbp-art");
  if (!src) return box;
  const img = element(box, "img");
  img.alt = "";
  img.loading = "lazy";
  img.referrerPolicy = "no-referrer";
  img.onerror = () => img.remove();
  img.src = src;
  return box;
}

const OPTION_KEY = "playbound.hosting.option.v1";
const isOption = (key) => paths.some((p) => p.key === key);
function rememberedOption() {
  try {
    return sessionStorage.getItem(OPTION_KEY);
  } catch {
    return null;
  }
}

/**
 * The hosting buying page. Arena, Forge and Orbit are tabs. The selected tab
 * decides which steps, summary and game list appear. Chosen games carry over,
 * so people can compare the same plan three ways.
 *
 * config.onOption tells the page around the planner which tab is open, so its
 * own sections can follow. config.icons is the shared menu icon set.
 */
export function mountPlanner(root, data, config) {
  root.replaceChildren();
  const { games, plans } = data;
  const prices = plans.flatMap((p) => p.packages.map((pkg) => pkg.price));
  const software = {
    year: Math.min(...licenses.map((l) => l.annual)),
  };
  const open = { arena: true, ...data.software };
  let option = isOption(config.option)
    ? config.option
    : isOption(rememberedOption())
      ? rememberedOption()
      : "arena";

  const tablist = element(root, "div", "", "pbp-tabs");
  tablist.setAttribute("role", "tablist");
  tablist.setAttribute("aria-label", "Choose how to host");
  const panel = element(root, "div", "", "pbp-panel");
  panel.setAttribute("role", "tabpanel");
  panel.id = "pbp-panel-" + Math.random().toString(36).slice(2, 8);
  const tabs = new Map();
  for (const path of paths) {
    const tab = element(tablist, "button", "", "pbp-tab pbp-" + path.key);
    tab.type = "button";
    tab.id = panel.id + "-" + path.key;
    tab.dataset.option = path.key;
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-controls", panel.id);
    if (config.icons?.[path.key]) {
      const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      icon.setAttribute("viewBox", "0 0 256 256");
      icon.setAttribute("aria-hidden", "true");
      icon.innerHTML = config.icons[path.key];
      tab.append(icon);
    }
    const copy = element(tab, "span", "", "pbp-tab-copy");
    element(copy, "strong", path.name);
    element(copy, "span", path.where);
    const price = element(tab, "span", "", "pbp-tab-price");
    element(
      price,
      "b",
      path.key === "arena"
        ? prices.length
          ? "From " + dollars(Math.min(...prices)) + "/month"
          : "Check availability"
        : "From $" + software.year + "/year",
    );
    if (!open[path.key]) element(price, "span", "Private pilot", "pbp-tag");
    tab.onclick = () => select(path.key);
    tabs.set(path.key, tab);
  }
  tablist.onkeydown = (event) => {
    const keys = paths.map((p) => p.key);
    const at = keys.indexOf(option);
    const next = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: keys.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    const key = keys[(next + keys.length) % keys.length];
    select(key);
    tabs.get(key).focus();
  };

  // Everything below belongs to the open tab. A node listed in `only` is
  // hidden on the other tabs.
  // The launcher wraps selects, so a field is hidden by its label.
  const setHidden = (input, hidden) => {
    input.closest("label").hidden = hidden;
  };
  const only = [];
  const show = (node, ...keys) => {
    only.push([node, keys]);
    return node;
  };

  const usage = show(element(panel, "section", "", "pbp-allocation"), "arena");
  function showCapacity(account) {
    const s = account?.subscription;
    usage.replaceChildren();
    if (!s) return;
    const current = s.slotCapacity;
    const cap = Math.min(current, s.scheduledChange?.targetSlots ?? current);
    element(usage, "h3", "Arena · " + (s.regionLabel || s.regionKey || "Your subscription"));
    if (![cap, s.allocatedSlots, s.runningServers].every(Number.isInteger) || cap < 1) {
      element(usage, "p", "Refresh your account to check available slots.");
      return;
    }
    const free = Math.max(0, cap - s.allocatedSlots),
      limit = Math.ceil(cap / 8);
    const meter = element(usage, "progress");
    meter.max = cap;
    meter.value = Math.min(cap, s.allocatedSlots);
    meter.setAttribute("aria-label", "Allocated server slots");
    element(usage, "strong", free + " of " + cap + " slots free");
    element(usage, "p", s.runningServers + " of " + limit + " servers running · Includes slots reserved by private parties.");
    if (current > cap)
      element(usage, "p", "Your pending plan change reduces available capacity to " + cap + " slots.");
    if (account.limits?.startsDisabled) element(usage, "p", "New starts are paused.");
    else if (!free || s.runningServers >= limit)
      element(usage, "p", "Stop a running server to make room before starting another.");
  }
  showCapacity(config.account);

  const intro = element(panel, "header", "", "pbp-intro");
  const heading = element(intro, "h2");
  heading.tabIndex = -1;
  const introCopy = element(intro, "p");

  const body = element(panel, "div", "", "pbp-body");
  const setup = element(body, "div", "", "pbp-steps");
  const output = element(body, "aside");
  output.setAttribute("aria-live", "polite");
  function step(position, title, ...keys) {
    const section = element(setup, "section", "", "pbp-step");
    const label = element(section, "h3", "", "pbp-step-title");
    label.tabIndex = -1;
    element(label, "span", String(position));
    element(label, "span", title);
    if (keys.length) show(section, ...keys);
    return { section, label };
  }

  // Step 1, on every tab: what to play and with how many people.
  const { section: gameStep, label: gameLabel } = step(1, "Pick your games");
  const search = field(gameStep, "Find games and editions");
  search.type = "search";
  search.placeholder = "Search by title or edition";
  const results = element(gameStep, "div", "", "pbp-search");
  const popular = element(gameStep, "div", "", "pbp-popular");
  const listing = element(gameStep, "div", "", "pbp-rows");
  const timing = field(gameStep, "Run games", [
    ["together", "At the same time"],
    ["switch", "One game at a time"],
  ]);
  const regions = [...new Map(plans.map((p) => [p.region, p.label]))];
  const region = field(gameStep, "Arena location", regions);
  if (regions.length > 1) show(region.closest("label"), "arena");
  else setHidden(region, true);

  // Step 2 for Forge: the machines someone already has.
  const { section: machine } = step(2, "Check your machine", "forge");
  element(
    machine,
    "p",
    "Enter what you can spare after the operating system and other apps. If you also play on this PC, leave room for your own game.",
  );
  const quick = element(machine, "div", "", "pbp-actions");
  const feedback = element(machine, "p", "", "pbp-status");
  feedback.setAttribute("role", "status");
  const resources = element(machine, "div", "", "pbp-pair");
  const cores = number(resources, "Available cores", "", 1024),
    ram = number(resources, "Available RAM (GiB)", "", 65536);
  cores.step = ram.step = "0.1";
  cores.min = ram.min = "0.1";
  const os = field(machine, "Operating system", [
    ["", "Not sure yet"],
    ["ubuntu", "Ubuntu"],
    ["windows", "Windows"],
  ]);
  const advanced = element(machine, "div", "", "pbp-pair");
  const disk = number(advanced, "Free disk (GiB)", "", 1000000),
    upload = number(advanced, "Upload (Mbps)", "", 1000000),
    ports = number(advanced, "Available ports", "", 65535);
  advanced.hidden = true;
  let selectedHost;
  os.addEventListener("change", () => {
    selectedHost = null;
  });
  if (config.scan)
    button(quick, "Check this PC", async () => {
      feedback.textContent = "Reading your PC specifications…";
      try {
        const { profile } = await config.scan();
        if (!profile?.memory?.totalMB || !profile.cpu?.cores) throw Error();
        const total = Math.floor((profile.memory.totalMB / 1024) * 10) / 10;
        cores.value = String(profile.cpu.cores);
        ram.value = String(total);
        feedback.textContent =
          "This PC has " +
          quantity(profile.cpu.cores, "core") +
          " and " +
          total +
          " GiB RAM in total. Lower the numbers to what you can spare.";
        update();
      } catch {
        feedback.textContent =
          "Could not read specifications. Enter your available capacity below.";
      }
    });
  if (config.hosts) {
    const choices = element(machine, "div", "", "pbp-actions");
    quick.after(choices);
    const check = button(quick, "Use a connected machine", async () => {
      check.disabled = true;
      choices.replaceChildren();
      feedback.textContent = "Checking recent machine reports…";
      try {
        const account = await config.hosts();
        for (const host of account.machines) {
          const caps = host.capabilities;
          if (
            !host.pairedAt ||
            !caps?.system ||
            !(Date.now() - Date.parse(host.lastSeen) < 90000)
          )
            continue;
          button(
            choices,
            host.name +
              " · " +
              caps.cores +
              " logical cores · " +
              Math.floor(caps.free / 1073741824) +
              " GiB free",
            () => {
              selectedHost = caps;
              os.value = caps.system;
              os._syncCustomSelect?.();
              ram.value = caps.availableMB
                ? String(Math.floor(caps.availableMB / 102.4) / 10)
                : "";
              disk.value = String(Math.floor(caps.free / 1073741824));
              cores.value = caps.idleCores
                ? String(Math.floor(caps.idleCores * 10) / 10)
                : "";
              upload.value = ports.value = "";
              feedback.textContent =
                "Snapshot from " +
                host.name +
                ". Supported games · " +
                caps.games
                  .map((key) => hostGames[key]?.title ?? key)
                  .join(", ") +
                ". Leave headroom for peak usage. Confirm available cores, upload speed and ports before relying on this estimate.";
              update();
            },
          );
        }
        feedback.textContent = choices.childElementCount
          ? "Select a machine to fill in the fields."
          : "No recent hardware reports. Check your agent or enter values yourself.";
      } catch {
        feedback.textContent =
          "Sign in with a connected machine or enter values yourself.";
      } finally {
        check.disabled = false;
      }
    });
  }
  const extraHosts = [];
  const machines = element(machine, "div");
  const another = button(machine, "Add another machine", () => {
    if (extraHosts.length >= 9) return;
    const group = element(machines, "fieldset");
    const title = element(group, "legend");
    const system = field(group, "Operating system", [
      ["ubuntu", "Ubuntu"],
      ["windows", "Windows"],
    ]);
    const cells = element(group, "div", "", "pbp-pair");
    const inputs = [
      ["Available cores", 1024],
      ["Available RAM (GiB)", 65536],
      ["Free disk (GiB)", 1000000],
      ["Upload (Mbps)", 1000000],
      ["Available ports", 65535],
    ].map(([name, max]) => number(cells, name, "", max));
    for (const input of inputs.slice(0, -1)) {
      input.min = "0.1";
      input.step = "0.1";
    }
    const item = {
      title,
      read: () => ({
        agent: true,
        os: system.value,
        cores: +inputs[0].value,
        ram: +inputs[1].value,
        disk: +inputs[2].value,
        upload: +inputs[3].value,
        ports: +inputs[4].value,
      }),
    };
    extraHosts.push(item);
    button(group, "Remove machine", () => {
      extraHosts.splice(extraHosts.indexOf(item), 1);
      group.remove();
      update();
      another.focus();
    });
    update();
    system.focus();
  });
  const fitBox = element(machine, "div", "", "pbp-result");
  fitBox.setAttribute("aria-live", "polite");

  // Step 2 for Orbit: the cloud server to rent, not hardware to enter.
  const { section: cloud } = step(2, "Size your cloud server", "orbit");
  const cloudBox = element(cloud, "div", "", "pbp-result");
  cloudBox.setAttribute("aria-live", "polite");
  element(
    cloud,
    "p",
    "Amazon Lightsail charges you for the server directly. Closing PlayBound or stopping a game does not stop those charges. Delete the server in your cloud account when you no longer need it.",
  );

  // Step 3 for Forge and Orbit: one license covers both.
  const { section: licenseStep, label: licenseLabel } = step(
    3,
    "Choose your license",
    "forge",
    "orbit",
  );
  element(
    licenseStep,
    "p",
    "One license covers your PCs, rented servers and cloud servers. Run as many game servers as your machines and games allow.",
  );
  const license = { machines: licenses[0].machines, year: true };
  const quoteLicense = () => {
    const p =
      licenses.find(
        (l) => l.machines >= Math.max(license.machines, option === "forge" ? extraHosts.length + 1 : 1),
      ) || licenses.at(-1);
    return {
      machines: p.machines,
      price: "$" + (license.year ? p.annual : p.monthly) + (license.year ? "/year" : "/month"),
      saving: license.year ? (p.monthly * 12 - p.annual).toFixed(2) : "",
    };
  };
  const cycle = element(licenseStep, "div", "", "pbp-toggle");
  cycle.setAttribute("role", "group");
  cycle.setAttribute("aria-label", "Billing cycle");
  const offers = element(licenseStep, "div", "", "pbp-licenses");
  offers.setAttribute("role", "group");
  offers.setAttribute("aria-label", "Machines on your license");
  for (const [year, name] of [
    [true, "Pay yearly"],
    [false, "Pay monthly"],
  ])
    button(cycle, name, () => {
      license.year = year;
      update();
    }).dataset.year = String(year);
  for (const p of licenses) {
    const b = button(offers, "", () => {
      license.machines = p.machines;
      update();
    });
    b.dataset.machines = String(p.machines);
    element(b, "strong", quantity(p.machines, "machine"));
    element(b, "span");
  }
  element(
    licenseStep,
    "p",
    "Your servers keep running when you close PlayBound. A home computer must stay awake.",
  );

  // The games someone can host this way, after the steps. Arena's list lives
  // with its packages on the page around this planner.
  const catalog = show(element(panel, "section", "", "pbp-catalog"), "forge", "orbit");
  const catalogTitle = element(catalog, "h3");
  const catalogTools = element(catalog, "div", "", "pbp-pair");
  const filter = field(catalogTools, "Search this list");
  filter.type = "search";
  filter.placeholder = "Game or edition";
  const system = field(catalogTools, "Operating system", [
    ["", "Ubuntu and Windows"],
    ["Ubuntu", "Ubuntu"],
    ["Windows", "Windows"],
  ]);
  const catalogList = element(catalog, "div", "", "pbp-builds");
  const catalogEmpty = element(catalog, "p", "No matches. Try another name.");
  function paintCatalog() {
    if (option === "arena") return;
    const forge = option === "forge";
    setHidden(system, !forge);
    const term = filter.value.trim().toLowerCase();
    const all = games
      .map((game) => ({ game, note: optionSupport(data, game, option) }))
      .filter((r) => r.note);
    catalogTitle.textContent =
      "Games you can host with " + (forge ? "Forge" : "Orbit") + " · " +
      new Set(all.map((r) => r.game.slug)).size;
    const matches = all.filter(
      ({ game, note }) =>
        displayName(game).toLowerCase().includes(term) &&
        (!forge || note.includes(system.value)),
    );
    catalogEmpty.hidden = matches.length > 0;
    catalogList.replaceChildren();
    for (const { game, note } of matches) {
      const item = button(catalogList, "", () => {
        addSelection(game);
        jump(gameLabel);
      });
      picture(item, game.cover);
      const copy = element(item, "span", "", "pbp-build-copy");
      element(copy, "strong", displayName(game));
      element(copy, "small", note);
    }
  }
  filter.oninput = system.onchange = paintCatalog;

  // The signed-in launcher brings its own license form, with real billing state.
  if (config.license) {
    cycle.hidden = offers.hidden = true;
    const form = element(licenseStep, "div", "", "pbp-license-form");
    offers.after(form);
    config.license(form);
  }

  function select(key) {
    option = key;
    try {
      sessionStorage.setItem(OPTION_KEY, key);
    } catch {
      /* Storage may be disabled. */
    }
    root.dataset.hostOption = key;
    const path = paths.find((p) => p.key === key);
    for (const [name, tab] of tabs) {
      tab.setAttribute("aria-selected", String(name === key));
      tab.tabIndex = name === key ? 0 : -1;
    }
    panel.setAttribute("aria-labelledby", tabs.get(key).id);
    heading.textContent = path.title;
    introCopy.textContent = path.copy;
    for (const [node, keys] of only) node.hidden = !keys.includes(key);
    if (!config.account?.subscription) usage.hidden = true;
    if (games.length) {
      paintPopular();
      paintCatalog();
      update();
    } else catalog.hidden = true;
    config.onOption?.(key);
  }

  const rows = [];
  let restoring = true;
  const cacheKey = "playbound.hosting.workload.v1";
  const selection = () =>
    rows.map((r) => ({
      key: r.key,
      players: +r.players.value,
      count: +r.count.value,
    }));
  // Only remember game selections in this tab. Never retain hardware or identity.
  function savePlan() {
    if (restoring) return;
    try {
      if (!rows.length) sessionStorage.removeItem(cacheKey);
      else
        sessionStorage.setItem(
          cacheKey,
          JSON.stringify({
            expires: Date.now() + 30 * 60000,
            selected: selection().map((r) => [r.key, r.players, r.count]),
            region: region.value,
            timing: timing.value,
          }),
        );
    } catch {
      /* Storage may be disabled. */
    }
  }
  const sent = new Set();
  function record(event, props = {}) {
    if (restoring || !config.track) return;
    const key = event + JSON.stringify(props);
    if (sent.has(key) || sent.size >= 32) return;
    sent.add(key);
    config.track(event, props);
  }

  function line(list, label, value) {
    const row = element(list, "div");
    element(row, "dt", label);
    element(row, "dd", value);
  }
  function summary(title) {
    output.replaceChildren();
    element(output, "h3", title);
    return element(output, "dl", "", "pbp-lines");
  }
  function describeGames(list, selected, servers) {
    for (const row of selected) {
      const game = games.find((g) => g.key === row.key);
      line(
        list,
        displayName(game),
        (row.count > 1 ? row.count + " servers · " : "") + quantity(row.players, "player"),
      );
    }
    line(list, "Running at once", quantity(servers, "server"));
  }
  // Point to a tab that can run these games when the open one can't.
  function suggest(parent, selected) {
    const chosen = selected.map((r) => games.find((g) => g.key === r.key));
    for (const path of paths) {
      if (path.key === option) continue;
      if (chosen.every((g) => optionSupport(data, g, path.key)))
        button(parent, "Try this with " + path.name, () => {
          select(path.key);
          tabs.get(path.key).focus();
        });
    }
  }

  function update() {
    extraHosts.forEach((h, i) => (h.title.textContent = "Machine " + (i + 2)));
    another.disabled = extraHosts.length >= 9;
    advanced.hidden = !os.value && !extraHosts.length;
    setHidden(timing, rows.length < 2);
    popular.hidden = rows.length > 0;
    const chosen = quoteLicense();
    for (const b of cycle.children)
      b.setAttribute("aria-pressed", String((b.dataset.year === "true") === license.year));
    for (const b of offers.children) {
      const p = licenses.find((l) => l.machines === +b.dataset.machines);
      b.lastChild.textContent = license.year ? "$" + p.annual + "/year" : "$" + p.monthly + "/month";
      b.setAttribute("aria-pressed", String(p.machines === chosen.machines));
    }
    savePlan();
    const selected = selection();
    const together = timing.value === "together";
    const quote = estimate(
      data,
      selected,
      together,
      option === "orbit"
        ? { cores: 0, ram: 0, os: "ubuntu" }
        : {
            cores: +cores.value,
            ram: +ram.value,
            os: os.value,
            disk: +disk.value,
            upload: +upload.value,
            ports: +ports.value,
          },
      region.value,
    );
    fitBox.replaceChildren();
    cloudBox.replaceChildren();
    if (option === "arena") arenaSummary(quote, selected, together);
    else softwareSummary(quote, selected, together, chosen);
  }

  function waiting(list) {
    list.remove();
    element(
      output,
      "p",
      rows.length
        ? "Enter a whole player count between 1 and 10,000."
        : option === "arena"
          ? "Pick a game and we’ll show the package that fits, with its price."
          : "Pick a game and we’ll show what you need to run it.",
    );
  }

  function arenaSummary(quote, selected, together) {
    const list = summary("Your Arena plan");
    if (!quote) return waiting(list);
    const { arena, servers } = quote;
    const fit = currentFit(config.account, selected, together, region.value);
    record("hosting_planner_started");
    record("hosting_planner_result", {
      outcome: fit ? "existing" : arena ? "arena" : "no_package",
      sizing: !quote.hardware
        ? "unknown"
        : quote.hardware.observed
          ? "observed"
          : "baseline",
    });
    describeGames(list, selected, servers);
    if (fit) {
      element(output, "strong", "Fits your Arena plan");
      element(
        output,
        "p",
        "No additional subscription needed. Uses " +
          quantity(fit.slots, "slot") +
          " in " +
          config.account.subscription.regionLabel +
          ". Check saved server space before starting.",
      );
      button(
        output,
        "Set up a server",
        () => config.create(selected[0].key, fit.sizes[0]),
        true,
      );
    } else if (arena) {
      const name = tierName(arena.tier);
      line(list, "Package", "Arena " + name + " · " + arena.slots + " slots");
      line(
        list,
        "Slots used",
        arena.slotsUsed + " of " + arena.slots,
      );
      line(list, "Location", arena.label);
      element(output, "strong", dollars(arena.price) + "/month", "pbp-total");
      if (config.account)
        element(
          output,
          "p",
          "This assumes a new package. Review your existing servers before changing capacity.",
        );
      else
        button(output, "Continue with " + name, () => config.choose(arena), true);
      element(output, "p", "Hosting included. No setup fee. Stopped servers free their slots.");
    } else {
      element(output, "strong", "No matching Arena package");
      for (const r of selected) {
        const g = games.find((g) => g.key === r.key);
        const max = Math.max(
          0,
          ...plans
            .filter((p) => !region.value || p.region === region.value)
            .flatMap((p) => p.sizes[r.key] || []),
        );
        if (!max) element(output, "p", displayName(g) + " isn’t available on Arena.");
        else if (r.players > max)
          element(
            output,
            "p",
            displayName(g) +
              " offers up to " +
              max +
              " slots here. For separate matches, use " +
              Math.ceil(r.players / max) +
              " servers.",
          );
      }
      suggest(output, selected);
    }
    if (selected.some((r) => games.find((g) => g.key === r.key)?.uncapped))
      element(
        output,
        "p",
        "For uncapped games, slots reserve capacity rather than limiting players. Empty servers stop after 30 minutes.",
      );
    if (!together && selected.length > 1)
      element(
        output,
        "p",
        "Stop the current game in My Servers before starting the next. Saved games still use disk space.",
      );
  }

  function softwareSummary(quote, selected, together, chosen) {
    const forge = option === "forge";
    const list = summary(forge ? "Your Forge setup" : "Your Orbit setup");
    if (quote) {
      describeGames(list, selected, quote.servers);
      if (forge) machineFit(quote, selected, together);
      else cloudFit(quote, selected, together);
      const need = quote.hardware;
      if (need)
        line(
          list,
          forge ? "Your machine needs" : "Your cloud server needs",
          round(need.cores) + " cores · " + round(need.ram) + " GiB RAM",
        );
    } else {
      waiting(list);
      element(forge ? fitBox : cloudBox, "p", "Pick a game first and the size you need appears here.");
    }
    const bill = element(output, "dl", "", "pbp-lines");
    if (!config.license) line(bill, "License", quantity(chosen.machines, "machine"));
    line(bill, forge ? "Machine" : "Cloud server", forge ? "Yours" : "Billed by Amazon");
    element(output, "strong", config.license ? "From $" + software.year + "/year" : chosen.price, "pbp-total");
    if (chosen.saving && !config.license) element(output, "p", "Saves $" + chosen.saving + " a year over paying monthly.");
    const name = forge ? "Forge" : "Orbit";
    if (!open[option])
      element(output, "p", name + " is in a private pilot. You can plan here, but licenses aren’t on sale yet.", "pbp-note");
    else if (config.license)
      button(output, "Continue to license", () => jump(licenseLabel), true);
    else if (config.openServers)
      button(output, "Continue in My servers", () => config.openServers(option), true);
    else if (config.signIn) button(output, "Sign in to continue", config.signIn, true);
    else element(output, "p", "This license isn’t available on your account yet.", "pbp-note");
  }

  // What the selected games need, shared by both sizing steps.
  function requirement(box, quote) {
    const { hardware } = quote;
    if (!hardware) {
      element(
        box,
        "p",
        "We haven’t measured " +
          [...new Set(quote.missing.map((g) => displayName(g)))].join(", ") +
          " yet, so we can’t suggest a size.",
      );
      return;
    }
    element(
      box,
      "strong",
      round(hardware.cores) + " CPU cores · " + round(hardware.ram) + " GiB RAM",
    );
    element(
      box,
      "p",
      hardware.observed
        ? "What these games need, with 20% headroom. Actual use depends on your CPU, maps and mods."
        : "A starting estimate only. Our measurements are old or cover fewer players than you chose.",
    );
    if (hardware.extra)
      element(
        box,
        "p",
        round(hardware.extra.disk) +
          " GiB storage including updates · " +
          round(hardware.extra.upload) +
          " Mbps upload · " +
          quantity(hardware.extra.ports, "port") +
          ".",
      );
  }

  function cloudFit(quote, selected, together) {
    const { standard } = packageOptions(data, selected, together);
    if (standard.includes("ubuntu")) {
      requirement(cloudBox, quote);
      if (quote.hardware)
        element(
          cloudBox,
          "p",
          "Choose a Lightsail server with at least " +
            quantity(Math.ceil(quote.hardware.cores), "core") +
            " and " +
            Math.ceil(quote.hardware.ram) +
            " GB of memory. PlayBound sets it up with Ubuntu.",
        );
    } else {
      element(
        cloudBox,
        "p",
        "Orbit can’t run this mix on one cloud server. Check each game’s edition, players and server count.",
      );
      suggest(cloudBox, selected);
    }
  }

  function machineFit(quote, selected, together) {
    const { hardware, servers } = quote;
    const support = packageOptions(data, selected, together);
    element(
      fitBox,
      "p",
      support.standard.length
        ? "Runs on " +
            support.standard
              .map((name) => (name === "ubuntu" ? "Ubuntu" : "Windows"))
              .join(" and ") +
            " with standard setup."
        : support.prepared
          ? "Needs an Ubuntu machine with extra server packages or your own game files."
          : "Too much for a single machine, or not supported. Check each game’s edition, players and server count.",
    );
    if (!support.standard.length && !support.prepared) suggest(fitBox, selected);
    const firstAgent = {
      agent: true,
      os: os.value,
      games: selectedHost?.games,
      rooms: selectedHost?.rooms,
    };
    const { limit: agentLimit, issues } = agentCompatibility(
      data,
      selected,
      firstAgent,
      together,
    );
    if (!extraHosts.length && os.value && !agentLimit)
      for (const issue of issues) element(fitBox, "p", issue);
    if (extraHosts.length) {
      const placement = placeWorkloads(
        data,
        selected,
        [
          {
            ...firstAgent,
            cores: +cores.value,
            ram: +ram.value,
            disk: +disk.value,
            upload: +upload.value,
            ports: +ports.value,
          },
          ...extraHosts.map((h) => h.read()),
        ],
        together,
      );
      element(fitBox, "h4", "Across your machines");
      if (!placement)
        element(
          fitBox,
          "p",
          "Enter available resources for each machine. Every game must have an agent package and current measurements for the selected OS and player count.",
        );
      else if (!placement.matched)
        element(
          fitBox,
          "p",
          "No placement found with these resources. A single game server can’t split across machines.",
        );
      else
        placement.assignments.forEach((counts, i) =>
          counts.forEach((n, j) => {
            if (n)
              element(
                fitBox,
                "p",
                "Machine " +
                  (j + 1) +
                  " · " +
                  displayName(games.find((g) => g.key === selected[i].key)) +
                  " × " +
                  n,
              );
          }),
        );
      element(fitBox, "h4", "On a single machine");
    }
    requirement(fitBox, quote);
    if (!hardware?.fits || (os.value && !agentLimit)) return;
    const copies = os.value
      ? Math.min(agentLimit, hardware.fits.copies)
      : hardware.fits.copies;
    const limit =
      copies < hardware.fits.copies ? "agent room capacity" : hardware.fits.limit;
    element(
      fitBox,
      "strong",
      copies
        ? "Your machine fits " +
            quantity(copies * servers, "simultaneous server") +
            " with this mix."
        : "This mix exceeds your available capacity.",
    );
    element(
      fitBox,
      "p",
      "Limited by " +
        limit +
        ". " +
        (hardware.extra
          ? "Only entered resources are checked. Verify port assignments and game support."
          : "This estimate covers CPU and RAM only."),
    );
  }

  function add(key, players = 4, copies = 1) {
    const g = games.find((game) => game.key === key);
    const row = element(listing, "div", "", "pbp-row");
    const top = element(row, "div", "", "pbp-game-choice");
    picture(top, g.cover);
    element(top, "strong", displayName(g));
    const item = { key, row };
    const remove = button(top, "Remove", () => {
      rows.splice(rows.indexOf(item), 1);
      row.remove();
      update();
      search.focus();
    });
    remove.setAttribute("aria-label", "Remove " + displayName(g));
    const pair = element(row, "div", "", "pbp-pair");
    item.players = number(pair, "Players per server", players, 10000);
    item.count = field(
      pair,
      "Servers",
      Array.from({ length: 10 }, (_, i) => [i + 1, i + 1]),
    );
    item.count.value = String(copies);
    rows.push(item);
    update();
    return item;
  }
  function addSelection(g) {
    const existing = rows.find((r) => r.key === g.key);
    if (!existing && rows.length >= 10) {
      results.replaceChildren();
      element(results, "p", "Remove a game to add another.");
      return false;
    }
    if (!existing) add(g.key);
    search.value = "";
    results.replaceChildren();
    return true;
  }
  function choice(parent, g) {
    const item = button(parent, "", () => addSelection(g));
    picture(item, g.cover);
    const copy = element(item, "span", "", "pbp-build-copy");
    element(copy, "strong", displayName(g));
    return copy;
  }
  function paintPopular() {
    popular.replaceChildren();
    const order = config.popular || [];
    const rank = (g) => (order.indexOf(g.slug) + 1 || order.length + 1);
    const seen = new Set();
    const picks = games
      .filter((g) => optionSupport(data, g, option))
      .sort((a, b) => !a.cover - !b.cover || rank(a) - rank(b))
      .filter((g) => !seen.has(g.slug) && seen.add(g.slug))
      .slice(0, 6);
    if (!picks.length) return;
    element(popular, "span", "Popular picks", "pbp-label");
    const list = element(popular, "div", "", "pbp-builds");
    for (const g of picks) choice(list, g);
  }
  search.oninput = () => {
    results.replaceChildren();
    const term = search.value.trim().toLowerCase();
    if (!term) return;
    const matches = games
      .filter((g) =>
        [g.name, g.title, g.slug, g.edition, ...(g.aliases || [])]
          .join(" ")
          .toLowerCase()
          .includes(term),
      )
      .map((g) => ({ g, note: optionSupport(data, g, option) }))
      .sort((a, b) => !a.note - !b.note);
    if (!matches.length) element(results, "p", "No matching server options.");
    const name = paths.find((p) => p.key === option).name;
    for (const { g, note } of matches.slice(0, 8))
      element(choice(results, g), "small", note || "Not available on " + name);
  };
  setup.oninput = (event) => {
    if (event.target !== search) update();
  };
  setup.onchange = (event) => {
    if (event.target.tagName === "SELECT") update();
  };
  if (!games.length) {
    body.hidden = true;
    element(
      panel,
      "p",
      data.online
        ? "No eligible games are available right now."
        : "Game estimates are temporarily unavailable. You can still review the plans below.",
    );
    select(option);
    const unavailable = () => {};
    unavailable.select = select;
    return unavailable;
  }
  const first =
    games.find((g) => g.slug === config.slug && g.edition === config.edition) ||
    games.find((g) => g.slug === config.slug);
  if (!first)
    try {
      const draft = JSON.parse(sessionStorage.getItem(cacheKey) || "null");
      if (
        draft?.expires > Date.now() &&
        Array.isArray(draft.selected) &&
        draft.selected.length <= 10 &&
        draft.selected.every(
          (r) =>
            Array.isArray(r) &&
            games.some((g) => g.key === r[0]) &&
            Number.isInteger(r[1]) &&
            r[1] > 0 &&
            r[1] <= 10000 &&
            Number.isInteger(r[2]) &&
            r[2] > 0 &&
            r[2] <= 10,
        )
      ) {
        if (regions.some(([key]) => key === draft.region))
          region.value = draft.region;
        if (draft.timing === "switch") timing.value = "switch";
        for (const [key, players, count] of draft.selected)
          add(key, players, count);
      }
    } catch {
      /* Discard malformed drafts. */
    }
  if (config.plan) {
    const sync = element(gameStep, "details");
    element(sync, "summary", "Use this plan on another device");
    element(
      sync,
      "p",
      "Save your choices here, then resume with the same PlayBound account on the web or launcher within 30 minutes. Saving replaces the last plan. Hardware details stay on this device.",
    );
    const controls = element(sync, "div", "", "pbp-actions");
    const status = element(sync, "p", "");
    status.setAttribute("role", "status");
    const getChoice = () => ({
      selected: selection().map((r) => [r.key, r.players, r.count]),
      region: region.value,
      timing: timing.value,
    });
    const save = button(controls, "Save plan", () => transfer(true));
    const resume = button(controls, "Resume saved plan", () => transfer(false));
    async function transfer(write) {
      save.disabled = resume.disabled = true;
      status.textContent = write ? "Saving…" : "Checking your account…";
      const before = getChoice();
      try {
        const result = await config.plan(write ? before : undefined);
        if (write) {
          record("hosting_plan_saved");
          status.textContent =
            "Saved. Open the planner on your other device and choose Resume saved plan.";
          return;
        }
        const choice = result.choice;
        if (!choice) {
          status.textContent =
            "No saved plan found. Plans expire after 30 minutes.";
          return;
        }
        if (JSON.stringify(before) !== JSON.stringify(getChoice())) {
          status.textContent =
            "Your selections changed. Resume again to replace them.";
          return;
        }
        if (
          !choice.selected.length ||
          choice.selected.length > 10 ||
          choice.selected.some(([k]) => !games.some((g) => g.key === k)) ||
          (choice.region && !regions.some(([k]) => k === choice.region))
        ) {
          status.textContent =
            "A game, edition or region is no longer listed. Your current choices are unchanged.";
          return;
        }
        restoring = true;
        listing.replaceChildren();
        rows.length = 0;
        timing.value = choice.timing;
        if (choice.region) region.value = choice.region;
        for (const item of choice.selected) add(...item);
        restoring = false;
        update();
        status.textContent =
          "Plan restored. Check the current prices and availability before ordering.";
      } catch (error) {
        status.textContent = error?.message || "Sign in and try again.";
      } finally {
        restoring = false;
        save.disabled = resume.disabled = false;
      }
    }
  }
  if (first && !rows.length) add(first.key);
  select(option);
  restoring = false;
  const refresh = (account) => {
    config.account = account;
    showCapacity(account);
    select(option);
  };
  refresh.select = select;
  return refresh;
}

// Both clients use the same machine-license UI. Billing availability comes
// from the authenticated server, never a saved preference in the launcher.
export function mountSoftwareBilling(root, request, open, defaults = {}) {
  const status = element(root, "p", "Checking your license…");
  status.setAttribute("role", "status");
  const card = element(root, "div");
  const refresh = button(root, "Refresh license", () => run({ op: "refresh" }));
  let busy = false;
  async function run(body) {
    if (busy) return;
    busy = true;
    for (const node of root.querySelectorAll("button,select"))
      node.disabled = true;
    status.textContent = "Checking with PlayBound…";
    try {
      const data = await request(body);
      if (!root.isConnected) return;
      if (data.url) {
        if (
          new URL(data.url).origin !==
          (["payment", "change"].includes(body.op)
            ? "https://billing.stripe.com"
            : "https://checkout.stripe.com")
        )
          throw Error();
        status.textContent =
          "Stripe opened. Return here and refresh your license when finished.";
        await open(data.url);
      } else {
        status.textContent = data.live
          ? "Software subscription · USD"
          : "Stripe sandbox · Test payments only";
        show(data);
      }
    } catch {
      status.textContent =
        "Could not confirm your license. Refresh before retrying.";
    } finally {
      busy = false;
      refresh.disabled = false;
      for (const node of card.querySelectorAll("button,select"))
        node.disabled = false;
    }
  }
  function show(data) {
    card.replaceChildren();
    if (!defaults.product) element(card, "h2", "Forge and Orbit");
    element(
      card,
      "p",
      "One shared software license. Cloud providers bill you separately. Canceling renewal does not stop your machines or their charges.",
    );
    if (data.state === "manual") {
      element(
        card,
        "strong",
        "Pilot access · " + quantity(data.machines, "machine"),
      );
      return;
    }
    if (data.state === "available" || data.state === "canceled") {
      if (data.sales === false) {
        element(card, "p", "New machine licenses are temporarily unavailable.");
        return;
      }
      const fields = element(card, "div", "", "pbp-pair");
      const count = field(
        fields,
        "Machine allowance",
        licenses.map((p) => [
          String(p.machines),
          quantity(p.machines, "machine"),
        ]),
      );
      const period = field(fields, "Billing cycle", [
        ["year", "Annual"],
        ["month", "Monthly"],
      ]);
      if (licenses.some(p=>p.machines===defaults.machines)) count.value=String(defaults.machines);
      if (defaults.period==="month") period.value="month";
      const total = element(card, "p");
      const pay = button(
        card,
        "Review test checkout",
        () =>
          run({
            op: "checkout",
            machines: Number(count.value),
            period: period.value,
          }),
        true,
      );
      const update = () => {
        const p = licenses.find((p) => p.machines === Number(count.value));
        const year = period.value === "year";
        const price = year ? p.annual : p.monthly;
        total.textContent =
          "$" +
          price +
          " USD due today · Renews every " +
          period.value +
          (year
            ? " · Save $" + (p.monthly * 12 - p.annual).toFixed(2) + " per year"
            : "");
        pay.textContent =
          "Review $" + price + (data.live ? " checkout" : " test checkout");
      };
      count.onchange = period.onchange = update;
      update();
      return;
    }
    element(
      card,
      "strong",
      quantity(data.machines, "machine") +
        " · " +
        data.state.replaceAll("_", " "),
    );
    if (data.state === "pending") {
      if (data.sales !== false)
        button(
          card,
          data.live ? "Resume checkout" : "Resume test checkout",
          () =>
            run({
              op: "checkout",
              machines: data.machines,
              period: data.period,
            }),
          true,
        );
      button(card, "Discard unpaid checkout", () => run({ op: "abandon" }));
    }
    if (data.subscribed && data.state !== "canceled") {
      button(card, "Update payment method", () => run({ op: "payment" }));
      if (data.state !== "active")
        element(
          card,
          "p",
          "Resolve the payment in Stripe, then refresh your license. Your machines and files stay in place.",
        );
    }
    if (data.state === "active") {
      if (data.changing) {
        element(
          card,
          "p",
          "A plan change is waiting for confirmation. Finish in Stripe, then refresh. If you closed Stripe, release the reservation before connecting more machines.",
        );
        button(card, "Release reservation", () => run({ op: "discardChange" }));
      } else if (!data.renewalOff && data.sales !== false) {
        const edit = element(card, "details");
        element(edit, "summary", "Change plan");
        const choices = licenses
          .filter((p) => p.machines >= (data.registered || 0))
          .flatMap((p) =>
            ["month", "year"].map((period) => ({
              machines: p.machines,
              period,
              cost: period === "year" ? p.annual : p.monthly,
            })),
          )
          .filter(
            (p) => p.machines !== data.machines || p.period !== data.period,
          );
        const next = field(
          edit,
          "New plan",
          choices.map((p, i) => [
            String(i),
            quantity(p.machines, "machine") +
              " · $" +
              p.cost +
              " USD / " +
              p.period,
          ]),
        );
        element(
          edit,
          "p",
          "Disconnect extra machines to see smaller plans. Review the charge or credit in Stripe before confirming.",
        );
        button(edit, "Review change in Stripe", () => {
          const p = choices[Number(next.value)];
          if (p) run({ op: "change", machines: p.machines, period: p.period });
        });
      }
      const date = new Date(data.until).toLocaleDateString();
      element(card, "p", (data.renewalOff ? "Access ends " : "Renews ") + date);
      const label = data.renewalOff ? "Resume renewal" : "Cancel renewal";
      const review = element(card, "details");
      element(review, "summary", label);
      element(
        review,
        "p",
        data.renewalOff
          ? "Your original subscription will renew on " + date + "."
          : "Remote management ends on " +
              date +
              ". Your game files stay on your machines.",
      );
      button(review, "Confirm · " + label, () =>
        run({ op: "renewal", cancel: !data.renewalOff }),
      );
    }
  }
  void run({ op: "status" });
}
