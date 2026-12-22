import { machineGames as hostGames } from "./hostGames.js";
import {
  placeWorkloads,
  agentCompatibility,
  packageOptions,
  currentFit,
  estimate,
  paths,
  licenses,
} from "./planner.js";

const displayName = (g) =>
  g.name.toLowerCase().startsWith(g.title.toLowerCase())
    ? g.name
    : g.title + " · " + g.name;
const dollars = (n) => "$" + (n / 100).toFixed(2);
const round = (n) => Math.ceil(n * 10) / 10;
const quantity = (n, label) => n + " " + label + (n === 1 ? "" : "s");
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

export function mountPlanner(root, data, config) {
  root.replaceChildren();
  const { games, plans } = data;
  const preview = document.documentElement.dataset.pb?.split(" ").includes("hosting");
  const usage=preview?element(root,"section","","pbp-allocation"):null;
  function showCapacity(account){
    if(!usage)return;
    const s=account?.subscription;
    usage.replaceChildren();
    usage.hidden=!s;
    if(!s)return;
    const current=s.slotCapacity;
    const cap=Math.min(current,s.scheduledChange?.targetSlots??current);
    element(usage,"h3","Arena · "+(s.regionLabel||s.regionKey||"Your subscription"));
    if(![cap,s.allocatedSlots,s.runningServers].every(Number.isInteger)||cap<1){
      element(usage,"p","Refresh your account to check available slots.");
      return;
    }
    const free=Math.max(0,cap-s.allocatedSlots), limit=Math.ceil(cap/8);
    const meter=element(usage,"progress");meter.max=cap;meter.value=Math.min(cap,s.allocatedSlots);
    meter.setAttribute("aria-label","Allocated server slots");
    element(usage,"strong",free+" of "+cap+" slots free");
    element(usage,"p",s.runningServers+" of "+limit+" servers running · Includes slots reserved by private parties.");
    if(current>cap)element(usage,"p","Your pending plan change reduces available capacity to "+cap+" slots.");
    if(account.limits?.startsDisabled)element(usage,"p","New starts are paused.");
    else if(!free||s.runningServers>=limit)element(usage,"p","Stop a running server to make room before starting another.");
  }
  showCapacity(config.account);
  const cards = element(root, "div", "", "pbp-cards");
  const intro = element(root, "div", "", "pbp-intro");
  const heading = element(intro, "h2", "Plan your server");
  heading.tabIndex = -1;
  const cost = plans.flatMap((p) => p.packages.map((pkg) => pkg.price));
  const products = paths.map(([name, subtitle, copy], idx) => {
    const card = element(cards, "article", "", "pbp-" + name);
    const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    icon.setAttribute("viewBox", "0 0 24 24");
    icon.setAttribute("aria-hidden", "true");
    const path = document.createElementNS(icon.namespaceURI, "path");
    path.setAttribute(
      "d",
      [
        "M2 7a10 4 0 1 0 20 0a10 4 0 1 0-20 0M2 7l2 10q8 6 16 0l2-10M8 12l1 7m7-7-1 7",
        "M2 6h20l-4 6h-3l-1 3 4 4H6l4-4-1-3H6zM6 9h12",
        "M5 12a7 7 0 1 0 14 0a7 7 0 1 0-14 0M5 12C-8 30 32 2 20 6",
      ][idx],
    );
    icon.append(path);
    card.append(icon);
    element(card, "small", subtitle);
    element(card, "h3", "PlayBound " + name);
    element(card, "p", copy);
    element(
      card,
      "strong",
      idx
        ? "From "+dollars(100*Math.min(...licenses.map(l=>l.annual)))+"/year"
        : cost.length
          ? "From " + dollars(Math.min(...cost)) + "/month"
          : "Check availability",
    );
    element(
      card,
      "p",
      [
        "Hosting included · One running server per eight slots, rounded up.",
        "Software only · Your hardware or rental",
        "Software only · Provider bills separately",
      ][idx],
    );
    if (idx)
      element(
        card,
        "small",
        data.software?.[idx === 1 ? "forge" : "orbit"]
          ? "Available in My Servers"
          : "Private pilot",
      );
    if (preview && Array.isArray(games)) {
      const catalog = element(card,"details","","pbp-editions");
      const toggle = element(catalog,"summary","Games and editions");
      catalog.ontoggle = () => {
        if (!catalog.open || catalog.childElementCount > 1) return;
        const box=element(catalog,"div");
        const query=field(box,"Filter list");
        query.type="search";
        query.placeholder="Game or edition";
        const menu=idx===0?plans.flatMap(plan=>plan.packages.map(pkg=>({plan,pkg}))):[];
        const scope=field(box,idx===0?"Arena package":"Operating system",idx===0?
          [["","All packages"],...menu.map(({plan,pkg},i)=>[String(i),[plan.label,plan.tier,pkg.slots+" slots",dollars(pkg.price)+"/mo"].join(" · ")])]:
          [["","All supported systems"],["Ubuntu","Ubuntu"],...(idx===1?[["Windows","Windows"]]:[])]);
        const count=element(box,"small");
        count.setAttribute("role","status");
        const options=element(box,"div","","pbp-builds");
        const rows=games.flatMap(game=>{
          const title=displayName(game);
          if(!idx) {
            const choices=plans.flatMap(plan=>{
              const sizes=plan.sizes[game.key];
              if(!sizes?.length)return [];
              const slots=plan.packages.filter(p=>sizes.some(s=>s<=p.slots)).map(p=>p.slots);
              return slots.length ? [plan.label+" · "+slots.join(", ")+" slots"] : [];
            });
            return choices.length ? [{title,note:[...new Set(choices)].join(" / "),game}] : [];
          }
          const key=game.edition ? game.slug+":"+game.edition : game.slug;
          const spec=hostGames[key];
          if(!spec)return [];
          const opts=packageOptions(data,[{key:game.key,players:spec.min||1,count:1}],true);
          const os=opts.standard.filter(os=>idx===1 || os==="ubuntu").map(os=>os==="ubuntu"?"Ubuntu":"Windows");
          if(opts.prepared && idx===1)os.push("Ubuntu with server files");
          return os.length ? [{title,note:os.join(" or "),game}] : [];
        });
        const paint=()=>{
          const term=query.value.trim().toLowerCase();
          const selected=idx===0&&scope.value!==""?menu[Number(scope.value)]:null;
          const results=rows.filter(r=>r.title.toLowerCase().includes(term)).flatMap(row=>{
            if(!selected)return idx && scope.value && !row.note.includes(scope.value)?[]:[row];
            const sizes=(selected.plan.sizes[row.game.key]||[]).filter(n=>n<=selected.pkg.slots);
            return sizes.length?[{...row,note:"Server sizes · "+sizes.join(", ")+" slots"}]:[];
          });
          count.textContent=results.length+" of "+rows.length+" server options";
          options.replaceChildren();
          for(const row of results) {
            const item=button(options,row.title,()=>{
              if(selected) region.value=selected.plan.region;
              if(addSelection(row.game)){
                config.showPlanner?.();
                catalog.open=false;
                heading.scrollIntoView({block:"start"});
              }else{
                count.textContent="Remove a server from the plan before adding another.";
              }
            });
            element(item,"small",row.note);
          }
        };
        scope.onchange=paint;
        query.oninput=paint;
        paint();
      };
    }
    return card;
  });
  const body = element(root, "div", "", "pbp-body");
  const setup = element(body, "div");
  const output = element(body, "aside");
  output.setAttribute("aria-live", "polite");
  const search = field(setup, "Find games and editions");
  search.type = "search";
  search.placeholder = "Search by title or edition";
  const results = element(setup, "div", "", "pbp-search");
  const listing = element(setup, "div");
  const tools = element(setup, "div", "", "pbp-actions");
  const timing = field(setup, "Run games", [
    ["together", "At the same time"],
    ["switch", "One game row at a time"],
  ]);
  const regions = [...new Map(plans.map((p) => [p.region, p.label]))];
  const region = field(setup, "Arena location", regions);
  if (regions.length <= 1) region.parentElement.hidden = true;
  const machine = element(setup, "details");
  const summary = element(machine, "summary", "What fits on my hardware?");
  element(
    machine,
    "p",
    "Enter the resources you can spare after the operating system, PlayBound and other apps. Leave room for your own game if you play on this PC.",
  );
  if (config.scan) {
    const feedback = element(machine, "p");
    button(machine, "Check this PC", async () => {
      feedback.textContent = "Reading your PC specifications…";
      try {
        const { profile } = await config.scan();
        if (!profile?.memory?.totalMB || !profile.cpu?.cores) throw Error();
        feedback.textContent =
          "Installed capacity · " +
          quantity(profile.cpu.cores, "core") +
          " · " +
          round(profile.memory.totalMB / 1024) +
          " GiB RAM. Enter only the portion available to host.";
      } catch {
        feedback.textContent =
          "Could not read specifications. Enter your available capacity below.";
      }
    });
  }
  const resources = element(machine, "div", "", "pbp-pair");
  const cores = number(resources, "Available cores", "", 1024),
    ram = number(resources, "Available RAM (GiB)", "", 65536);
  cores.step = ram.step = "0.1";
  cores.min = ram.min = "0.1";
  const os = field(machine, "Operating system", [
    ["", "Fleet estimate"],
    ["ubuntu", "Ubuntu"],
    ["windows", "Windows"],
  ]);
  const advanced = element(machine, "div", "", "pbp-actions");
  const disk = number(advanced, "Free disk (GiB)", "", 1000000),
    upload = number(advanced, "Upload (Mbps)", "", 1000000),
    ports = number(advanced, "Available ports", "", 65535);
  advanced.hidden = true;
  let selectedHost;
  os.addEventListener("change", () => {
    selectedHost = null;
  });
  if (config.hosts) {
    const choices = element(machine, "div");
    const status = element(machine, "p");
    status.setAttribute("role", "status");
    const check = button(machine, "Check connected machines", async () => {
      check.disabled = true;
      choices.replaceChildren();
      status.textContent = "Checking recent machine reports…";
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
              status.textContent =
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
        status.textContent = choices.childElementCount
          ? "Select a machine to fill the first set of hardware fields."
          : "No recent hardware reports. Check your agent or enter values manually.";
      } catch {
        status.textContent =
          "Sign in with a connected machine or enter resources manually.";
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
  element(
    machine,
    "p",
    "Estimates reserve 20% headroom. Windows and Ubuntu system requirements are being measured. Check storage, ports and upload speed separately.",
  );
  const software = element(root, "details", "", "pbp-license");
  const softwareHeading = element(
    software,
    "summary",
    "Forge and Orbit · Software pricing",
  );
  element(
    software,
    "p",
    "Use one license across your PCs, rented servers and cloud instances. Each registered machine counts until disconnected. Run as many game servers as your hardware and games allow.",
  );
  for (const p of licenses)
    element(
      software,
      "p",
      quantity(p.machines, "machine") +
        "   ·   $" +
        p.monthly +
        "/month or $" +
        p.annual +
        "/year",
    );
  const detail = element(
    software,
    "p",
    "The host stays on when you close PlayBound. A home computer must stay awake. " +
      (data.software?.forge || data.software?.orbit
        ? "Open My Servers to review your license and billing."
        : "Software purchases are not open yet."),
  );
  button(products[0], "Choose games", () => {config.showPlanner?.(); jump(heading);}, true);
  button(products[1], "Check hardware", () => {
    config.showPlanner?.();
    machine.open = true;
    jump(summary);
  });
  button(products[2], "Explore cloud setup", () => {
    config.showPlanner?.();
    software.open = true;
    detail.textContent =
      (data.software?.orbit
        ? "Orbit uses your Amazon Lightsail account. "
        : "Orbit is in private testing on Amazon Lightsail. ") +
      "Choose your games to check Windows and Ubuntu support. On a connected machine, the planner uses the games that machine reports. You own the cloud account. Closing PlayBound does not stop provider charges.";
    jump(softwareHeading);
  });
  if (!games.length) {
    setup.hidden = true;
    output.textContent = data.online
      ? "No eligible games are available right now."
      : "Game estimates are temporarily unavailable. You can still review the plans below.";
    return;
  }
  const rows = [];
  let restoring = true;
  const cacheKey = "playbound.hosting.workload.v1";
  // Only remember game selections in this tab. Never retain hardware or identity.
  function savePlan() {
    if (restoring) return;
    try {
      const selected = rows
        .filter((r) => r.game.value)
        .map((r) => [r.game.value, +r.players.value, +r.count.value]);
      if (!selected.length) sessionStorage.removeItem(cacheKey);
      else
        sessionStorage.setItem(
          cacheKey,
          JSON.stringify({
            expires: Date.now() + 30 * 60000,
            selected,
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
  function update() {
    extraHosts.forEach((h, i) => (h.title.textContent = "Machine " + (i + 2)));
    another.disabled = extraHosts.length >= 9;
    advanced.hidden = !os.value && !extraHosts.length;
    savePlan();
    for (const r of rows) {
      const g = games.find((g) => g.key === r.game.value);
      const src = g?.cover;
      r.art.hidden = !src;
      if (src && r.art.getAttribute("src") !== src) r.art.src = src;
      r.duplicate.disabled = !g || rows.length >= 10;
    }
    output.replaceChildren();
    const quote = estimate(
      data,
      rows.map((r) => ({
        players: +r.players.value,
        count: +r.count.value,
        key: r.game.value,
      })),
      timing.value === "together",
      {
        cores: +cores.value,
        ram: +ram.value,
        os: os.value,
        disk: +disk.value,
        upload: +upload.value,
        ports: +ports.value,
      },
      region.value,
    );
    if (!quote) {
      element(
        output,
        "p",
        rows.some((r) => !r.game.value)
          ? "Choose a game to see your options."
          : "Enter a whole player count between 1 and 10,000.",
      );
      return;
    }
    const { arena, hardware, servers } = quote;
    element(output, "small", quantity(servers, "server") + " at once");
    const selection = rows.map((r) => ({
      key: r.game.value,
      players: +r.players.value,
      count: +r.count.value,
    }));
    const fit = currentFit(
      config.account,
      selection,
      timing.value === "together",
      region.value,
    );
    record("hosting_planner_started");
    record("hosting_planner_result", {
      outcome: fit ? "existing" : arena ? "arena" : "no_package",
      sizing: !hardware
        ? "unknown"
        : hardware.observed
          ? "observed"
          : "baseline",
    });
    if (fit) {
      element(output, "h3", "Fits your Arena plan");
      element(output, "strong", "No additional subscription needed");
      element(
        output,
        "p",
        quantity(fit.slots, "slot") +
          " needed in " +
          config.account.subscription.regionLabel +
          ". Check saved server space before starting.",
      );
      button(
        output,
        "Set up a server",
        () => config.create(selection[0].key, fit.sizes[0]),
        true,
      );
    } else if (arena) {
      const name = arena.tier[0].toUpperCase() + arena.tier.slice(1);
      element(output, "h3", "Arena " + name + " · " + arena.slots + " slots");
      element(output, "strong", dollars(arena.price) + "/month");
      element(
        output,
        "p",
        arena.label +
          " · " +
          arena.slotsUsed +
          " slots reserved for games · " +
          (arena.slots - arena.slotsUsed) +
          " spare",
      );
      element(
        output,
        "p",
        "This package supports " +
          quantity(Math.ceil(arena.slots / 8), "running server") +
          ". Stopped servers free their slots. Availability is checked before purchase.",
      );
      if (config.account)
        element(
          output,
          "p",
          "This comparison assumes a new package. Review your existing servers before changing capacity.",
        );
      else
        button(
          output,
          "Review " + name + " plan",
          () => {
            if(!preview)return config.choose(arena);
            if(output.querySelector(".pbp-review"))return;
            const review=element(output,"section","","pbp-review");
            review.tabIndex=-1;
            element(review,"h3","Check your plan");
            element(review,"p","Arena "+name+" · "+arena.label+" · "+arena.slots+" slots");
            for(const row of selection){
              const game=games.find(g=>g.key===row.key);
              if(game)element(review,"p",row.count+" × "+displayName(game)+" · "+quantity(row.players,"player")+" each");
            }
            element(review,"strong",dollars(arena.price)+" per month");
            element(review,"p","Confirm availability and billing in the next step. Changing a game recalculates this plan.");
            button(review,"Continue to package",()=>config.choose(arena),true);
            button(review,"Edit plan",()=>{review.remove();jump(heading)});
            jump(review);
          },
          true,
        );
    } else {
      element(output, "h3", "No matching Arena package");
      for (const r of selection) {
        const g = games.find((g) => g.key === r.key);
        const max = Math.max(
          0,
          ...plans
            .filter((p) => !region.value || p.region === region.value)
            .flatMap((p) => p.sizes[r.key] || []),
        );
        if (max && r.players > max)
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
      element(
        output,
        "p",
        "Check the edition, location, players and number of simultaneous servers. Some games are only available for dedicated testing.",
      );
    }
    if (selection.some((r) => games.find((g) => g.key === r.key)?.uncapped))
      element(
        output,
        "p",
        "For uncapped games, slots reserve capacity rather than limiting players. Empty servers stop after 30 minutes.",
      );
    if (timing.value === "switch" && selection.length > 1)
      element(
        output,
        "p",
        "Stop the current game in My Servers before starting the next. Saved games still use disk space.",
      );
    element(output, "h4", "Forge and Orbit");
    const packages = packageOptions(data, selection, timing.value === "together");
    if (packages.standard.length) {
      const names = packages.standard.map((system) =>
        system === "ubuntu" ? "Ubuntu" : "Windows",
      );
      element(output, "p", "Standard setup on " + names.join(" and ") + ".");
    } else if (packages.prepared) {
      element(output, "p", "Choose a prepared Ubuntu host. This selection requires additional server packages or your own game files.");
    } else {
      element(output, "p", "This selection exceeds single-machine support. Check each game’s edition, players and room count.");
    }
    if (!data.software?.forge && !data.software?.orbit)
      element(output, "small", "Private testing · Software enrollment is closed.");
    element(output, "h4", "Hardware estimate");
    const firstAgent = {
      agent: true,
      os: os.value,
      games: selectedHost?.games,
      rooms: selectedHost?.rooms,
    };
    const { limit: agentLimit, issues } = agentCompatibility(
      data,
      selection,
      firstAgent,
      timing.value === "together",
    );
    if (!extraHosts.length && os.value && !agentLimit) {
      for (const issue of issues) element(output, "p", issue);
      element(output, "small", "Hardware estimates alone cannot confirm game support.");
    }
    if (extraHosts.length) {
      const hosts = [
        {
          ...firstAgent,
          cores: +cores.value,
          ram: +ram.value,
          disk: +disk.value,
          upload: +upload.value,
          ports: +ports.value,
        },
        ...extraHosts.map((h) => h.read()),
      ];
      const placement = placeWorkloads(
        data,
        selection,
        hosts,
        timing.value === "together",
      );
      element(output, "h3", "Machine comparison");
      if (!placement)
        element(
          output,
          "p",
          "Enter available resources for each machine. Every game must have an agent package and current measurements for the selected OS and player count.",
        );
      else if (!placement.matched)
        element(
          output,
          "p",
          "No placement found with these resources. A single game server can’t split across machines.",
        );
      else {
        placement.assignments.forEach((counts, i) =>
          counts.forEach((n, j) => {
            if (n)
              element(
                output,
                "p",
                "Machine " +
                  (j + 1) +
                  " · " +
                  displayName(games.find((g) => g.key === selection[i].key)) +
                  " × " +
                  n,
              );
          }),
        );
        const license = placement.license;
        element(
          output,
          "p",
          "Hardware estimate only. Verify game support before setup. For these machines alone, software costs $" +
            license.monthly +
            "/month or $" +
            license.annual +
            "/year. Rental and provider fees are separate.",
        );
      }
      element(output, "h3", "Single-machine requirements");
    }
    if (!hardware)
      element(
        output,
        "p",
        "More data needed for " +
          [...new Set(quote.missing.map((g) => g.title + " · " + g.name))].join(
            ", ",
          ) +
          ".",
      );
    else {
      element(
        output,
        "strong",
        round(hardware.cores) +
          " CPU cores · " +
          round(hardware.ram) +
          " GiB RAM",
      );
      element(
        output,
        "p",
        hardware.observed
          ? "Game load only, with headroom. Actual usage depends on your CPU, maps and mods."
          : "Baseline only. Measurements are older than 90 days or cover fewer players. Wait for fresh measurements before buying hardware.",
      );
      if (hardware.extra) {
        const { disk, upload, ports } = hardware.extra;
        element(
          output,
          "p",
          round(disk) +
            " GiB storage including updates · " +
            round(upload) +
            " Mbps upload · " +
            quantity(ports, "port") +
            ".",
        );
      } else if (os.value)
        element(
          output,
          "p",
          "Incomplete measurements for this OS. Fleet samples are estimates only. Verify compatibility, storage, upload and ports separately.",
        );
      for (const [i, r] of rows.entries()) {
        const g = games.find((g) => g.key === r.game.value);
        const sample = hardware.samples[i];
        element(
          output,
          "p",
          displayName(g) +
            " · " +
            (sample.reviewed
              ? "Reviewed on " + os.selectedOptions[0].textContent
              : quantity(sample.count, "sample")) +
            " through " +
            quantity(sample.players, "player") +
            " · " +
            sample.date,
        );
      }
      if (hardware.fits && (!os.value || agentLimit)) {
        const copies = os.value
          ? Math.min(agentLimit, hardware.fits.copies)
          : hardware.fits.copies;
        const limit =
          copies < hardware.fits.copies
            ? "agent room capacity"
            : hardware.fits.limit;
        element(
          output,
          "strong",
          copies
            ? quantity(copies * servers, "simultaneous server") +
                " estimated with this mix."
            : "This mix exceeds your available capacity.",
        );
        element(
          output,
          "p",
          "Limited by " +
            limit +
            ". " +
            (hardware.extra
              ? "Only entered resources are checked. Verify port assignments and game support."
              : "This estimate covers CPU and RAM only."),
        );
      }
    }
  }
  function add(initial, players = 4, copies = 1) {
    const row = element(listing, "div", "", "pbp-row");
    const line = element(row, "div", "", "pbp-game-choice");
    const art = element(line, "img");
    art.alt = "";
    art.loading = "lazy";
    art.referrerPolicy = "no-referrer";
    art.onerror = () => (art.hidden = true);
    const game = field(line, "Game and edition", [
      ["", "Select a game…"],
      ...games.map((g) => [g.key, displayName(g)]),
    ]);
    if (initial) game.value = initial;
    const pair = element(row, "div", "", "pbp-pair");
    const input = number(pair, "Players per server", players, 10000);
    const count = field(
      pair,
      "Servers",
      Array.from({ length: 10 }, (_, i) => [i + 1, i + 1]),
    );
    count.value = String(copies);
    const buttons = element(row, "div", "", "pbp-actions");
    const duplicate = button(buttons, "Duplicate", () =>
      add(game.value, +input.value, +count.value).focus(),
    );
    const item = { game, players: input, count, row, duplicate, art };
    rows.push(item);
    const remove = button(buttons, "Remove", () => {
      rows.splice(rows.indexOf(item), 1);
      row.remove();
      sync();
      rows.at(-1).game.focus();
    });
    item.remove = remove;
    sync();
    return game;
  }
  function sync() {
    for (const r of rows) r.remove.hidden = rows.length === 1;
    more.disabled = rows.length >= 10;
    timing.parentElement.hidden = rows.length === 1;
    update();
  }
  search.oninput = () => {
    results.replaceChildren();
    const term = search.value.trim().toLowerCase();
    if (!term) return;
    const matches = games.filter((g) =>
      [g.name, g.title, g.slug, g.edition, ...(g.aliases || [])]
        .join(" ")
        .toLowerCase()
        .includes(term),
    );
    if (!matches.length) element(results, "p", "No matching server options.");
    for (const g of matches.slice(0, 8))
      button(results, displayName(g), () => addSelection(g));
  };
  function addSelection(g){
    const free = rows.find((r) => !r.game.value);
    if (!free && rows.length >= 10) {
      results.textContent = "Remove a row to add another game.";
      return false;
    }
    const picker = free?.game || add();
    picker.value = g.key;
    picker.dispatchEvent(new Event("change", { bubbles: true }));
    search.value = "";
    results.replaceChildren();
    rows.find((r) => r.game === picker).players.focus();
    return true;
  }
  const more = button(tools, "+ Add game", () => add().focus());
  setup.oninput = (event) => {
    if (event.target !== search) update();
  };
  setup.onchange = (event) => {
    if (event.target.tagName === "SELECT") update();
  };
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
    const sync = element(setup, "details");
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
      selected: rows.map((r) => [
        r.game.value,
        +r.players.value,
        +r.count.value,
      ]),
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
  if (!rows.length) add(first?.key);
  restoring = false;
  return (account) => {
    config.account = account;
    showCapacity(account);
    update();
  };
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
