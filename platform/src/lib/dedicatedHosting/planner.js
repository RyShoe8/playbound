import { machineGames as hostGames, machineId, windowsImports } from "./hostGames.js";
// Fit the current allocation before suggesting a paid upgrade. Usage
// includes party reservations. Scheduled downgrades reduce capacity now.
export function currentFit(me, rows, simultaneous, region = "") {
  const s = me?.subscription;
  if (
    !s ||
    (region && s.regionKey && region !== s.regionKey) ||
    !["active", "past_due"].includes(s.status) ||
    me.limits?.startsDisabled
  )
    return null;
  const capacity = Math.min(
    s.slotCapacity,
    s.scheduledChange?.targetSlots ?? s.slotCapacity,
  );
  const sizes = rows.map((row) =>
    me.games
      ?.find((g) => g.profileKey === row.key && !g.blocked)
      ?.sizes.find((n) => n >= row.players),
  );
  if (sizes.some((n) => !n)) return null;
  const peak = (values) =>
    simultaneous ? values.reduce((a, b) => a + b, 0) : Math.max(...values);
  const count = peak(rows.map((r) => r.count));
  const slots = peak(rows.map((r, i) => r.count * sizes[i]));
  if (
    !Number.isInteger(s.runningServers) ||
    !Number.isInteger(s.allocatedSlots) ||
    slots + s.allocatedSlots > capacity ||
    count + s.runningServers > Math.ceil(capacity / 8)
  )
    return null;
  return { slots, sizes, count };
}
// Shared by the website and Electron. The server still authorizes every order.
export const licenses = [
  { machines: 1, monthly: 4.99, annual: 35 },
  { machines: 3, monthly: 9.99, annual: 70 },
  { machines: 10, monthly: 24.99, annual: 175 },
];
/** The three ways to host. Each one is a tab that reshapes the buying page. */
export const paths = [
  {
    key: "arena",
    name: "Arena",
    where: "Hosted by PlayBound",
    title: "Rent a server from PlayBound",
    copy: "We run the machine. You pick the games, choose a size and invite your friends.",
    terms: "Hosting included",
  },
  {
    key: "forge",
    name: "Forge",
    where: "On your PC or VPS",
    title: "Host on your own machine",
    copy: "Use a spare PC or a server you already rent. PlayBound handles setup.",
    terms: "Software only. You supply the machine.",
  },
  {
    key: "orbit",
    name: "Orbit",
    where: "In your cloud account",
    title: "Host in your own cloud account",
    copy: "Start small and grow in your own Amazon Lightsail account. You own the servers.",
    terms: "Software only. Amazon bills you for the server.",
  },
];
/** @param {{cores:number,ram:number,os?:string,disk?:number,upload?:number,ports?:number}|null} [hardware] */
export function estimate(
  data,
  rows,
  simultaneous = true,
  hardware = null,
  region = "",
) {
  if (
    !rows.length ||
    rows.some(
      (r) =>
        !Number.isInteger(r.players) ||
        r.players < 1 ||
        r.players > 10000 ||
        !Number.isInteger(r.count) ||
        r.count < 1 ||
        r.count > 10,
    )
  )
    return null;
  const selected = rows.map((r) => data.games.find((g) => g.key === r.key));
  if (selected.some((g) => !g)) return null;
  // Alternating games still run all requested copies of each individual row.
  const peak = (values) =>
    simultaneous ? values.reduce((a, b) => a + b, 0) : Math.max(...values);
  const servers = peak(rows.map((r) => r.count));
  const choices = [];
  for (const plan of data.plans) {
    if (region && region !== plan.region) continue;
    const allocations = rows.map((r) =>
      plan.sizes[r.key]?.find((n) => n >= r.players),
    );
    if (allocations.some((n) => !n)) continue;
    const slots = peak(rows.map((r, i) => r.count * allocations[i]));
    for (const pkg of plan.packages)
      if (pkg.slots >= slots && Math.ceil(pkg.slots / 8) >= servers)
        choices.push({
          ...pkg,
          tier: plan.tier,
          region: plan.region,
          label: plan.label,
          slotsUsed: slots,
          allocations,
        });
  }
  const arena = choices.sort(
    (a, b) => a.price - b.price || a.slots - b.slots,
  )[0];
  const workloads = selected.map((g) => {
    const review = hardware?.os && g.sizing?.[hardware.os];
    if (!review) return g;
    return {
      ...g,
      sample: { ...review, stale: false, reviewed: true, count: 1 },
    };
  });
  const missing = workloads.filter(
    (g) =>
      !g.sample ||
      !Number.isFinite(g.sample.cores) ||
      g.sample.cores <= 0 ||
      !Number.isFinite(g.sample.ram) ||
      g.sample.ram <= 0,
  );
  if (missing.length) return { servers, arena, missing };
  const observed = workloads.every(
    (g, i) => !g.sample.stale && g.sample.players >= rows[i].players,
  );
  // These are resource envelopes from the managed fleet. Never extrapolate
  // idle memory or CPU per player. Reserve 20% of available capacity.
  const need = (k) =>
    peak(rows.map((r, i) => r.count * workloads[i].sample[k])) / 0.8;
  const cores = need("cores"),
    ram = need("ram");
  const reviewed = workloads.every((g) => g.sample.reviewed);
  // Stopped games still occupy disk. Port numbers are indivisible.
  const extra = reviewed
    ? {
        disk:
          rows.reduce(
            (sum, r, i) => sum + r.count * workloads[i].sample.disk,
            0,
          ) / 0.8,
        upload: need("upload"),
        ports: peak(rows.map((r, i) => r.count * workloads[i].sample.ports)),
      }
    : null;
  let fits = null;
  if (observed && hardware?.cores > 0 && hardware.ram > 0) {
    const cpu = Math.floor(hardware.cores / cores),
      memory = Math.floor(hardware.ram / ram);
    fits = {
      copies: Math.min(cpu, memory),
      limit:
        cpu < memory ? "CPU" : cpu === memory ? "CPU and memory" : "memory",
    };
  }
  if (fits && extra && hardware) {
    for (const key of ["disk", "upload", "ports"]) {
      if (!(hardware[key] > 0)) continue;
      const cap = Math.floor(hardware[key] / extra[key]);
      if (cap < fits.copies) fits = { copies: cap, limit: key };
      else if (cap === fits.copies) fits.limit += " and " + key;
    }
  }
  return {
    servers,
    arena,
    missing,
    hardware: {
      observed,
      cores,
      ram,
      fits,
      extra,
      samples: workloads.map((g) => g.sample),
    },
  };
}

// Match the selected edition exactly. A base package cannot host a different edition.
const recipeKey = (game) =>
  machineId(game.edition ? game.slug + ":" + game.edition : game.slug);
const roomMax = (host, spec) =>
  (host?.os === "windows" && spec?.windowsMax) || (spec?.max ?? 16);
export function agentCapacity(host, game, players) {
  if (!host?.os || !game || !Number.isInteger(players)) return 0;
  const key = recipeKey(game);
  if (
    players > roomMax(host, hostGames[key]) ||
    players < (hostGames[key]?.min ?? 1)
  )
    return 0;
  const spec = hostGames[key];
  const installed = host.games?.includes(key);
  if (!spec || (host.games && !installed)) return 0;
  const available = host.os === "ubuntu"
    ? installed || ((!spec.managed || spec.ubuntuBundle) && !spec.requiresData)
    : host.os === "windows" && (spec.windows || (spec.windowsPrepared && installed));
  if (!available) return 0;
  return Math.min(
    host.rooms ?? 10,
    host.os === "windows" ? 1 : (hostGames[key]?.rooms ?? 10),
  );
}

// A prepared installation may be usable in Forge even when a blank cloud
// instance cannot install it. Ask the room allocator about the exact edition.
export function machinePackage(game, host, allowImport) {
  const key = recipeKey(game);
  const spec = hostGames[key];
  if (!spec || !["windows", "ubuntu"].includes(host.os)) return null;
  const min = spec.min || 1;
  const ready = agentCapacity(host, game, min);
  const rooms = ready || (allowImport && !host.games && agentCapacity({ ...host, games: [key] }, game, min));
  if (!rooms) return null;
  return {
    min, max: roomMax(host, spec), rooms,
    files: !ready, ram: spec.steam?.memoryGB || 0, disk: spec.steam?.diskGB || 0,
  };
}
// Describe only the setup customers can use today. Development builds do not grant eligibility.
const windowsGuide = new Map([
  ["aneurism-iv", "The dedicated server runs on Linux. Have your Steam ID and a dedicated game server token ready."],
  ["arma-3", "Import the Linux Arma 3 Dedicated Server files (Steam tool 233780) through Forge maintenance."],
  ["counter-strike-2", "Use a dedicated Steam game server token for Counter-Strike 2."],
  ["ark-survival-ascended", "Choose at least " + hostGames["ark-survival-ascended"].steam.memoryGB + " GB of memory."],
  ["factorio", "Ubuntu setup includes the headless server."],
]);
export function agentCompatibility(data, selection, host, simultaneous) {
  const demand = new Map();
  const issues = new Set();
  let limit = Infinity;
  for (const row of selection) {
    const game = data.games.find((g) => g.key === row.key);
    const key = game && recipeKey(game);
    const spec = hostGames[key];
    const capacity = agentCapacity(host, game, row.players);
    const count = (simultaneous ? demand.get(key) ?? 0 : 0) + row.count;
    demand.set(key, count);
    limit = Math.min(limit, Math.floor(capacity / count));
    if (capacity >= count) continue;
    const title = spec?.title || game?.title || "This edition";
    if (capacity) {
      issues.add(title + " supports " + capacity + (capacity === 1 ? " room" : " rooms") +
        " on this machine. Choose fewer rooms or add another machine.");
    } else if (host?.os === "windows" && spec && !spec.windows && !spec.windowsPrepared && windowsGuide.has(key)) {
      issues.add(title + " needs an Ubuntu host. " + windowsGuide.get(key));
    } else if (!spec || (host?.os === "windows" && !spec.windows && !spec.windowsPrepared)) {
      issues.add(title + (spec && !spec.managed
        ? " needs an Ubuntu host."
        : " is unavailable on this host."));
    } else if (host?.os === "windows" && spec.windowsPrepared && !host.games?.includes(key)) {
      issues.add(title + (spec.ownerFolder && !windowsImports.has(key)
        ? " needs a newer signed Forge service for Windows. Choose Ubuntu or a machine that already has this game."
        : spec.ownerFolder ? " needs the matching local server files imported through Forge." : spec.requiresData
        ? " needs your own Xbox 360 game data on this Windows host."
        : " needs a locally qualified Windows package or an Ubuntu host."));
    } else if (spec.requiresData && !host?.games?.includes(key)) {
      issues.add(spec.ubuntuImport ? title + " — " + spec.ubuntuImport
        : title + " needs your own game files on the Ubuntu host before it can run.");
    } else if (spec.managed && !(host?.os === "windows" && spec.windows) && !spec.ubuntuBundle && !host?.games?.includes(key)) {
      issues.add(title + " requires an Ubuntu host with an approved server package.");
    } else if (spec.steam && host?.games && !host.games.includes(key)) {
      issues.add(title + " needs an updated Ubuntu machine with at least " + spec.steam.memoryGB + " GB of memory.");
    } else if (host?.games && !host.games.includes(key)) {
      issues.add(title + " is missing from this machine’s installed games.");
    } else {
      issues.add(title + " supports " + (spec.min ?? 1) + "–" + roomMax(host, spec) + " players per room.");
    }
  }
  return { limit: selection.length ? limit : 0, issues: [...issues] };
}

// Package support for one fresh machine is independent of measured hardware,
// regional Arena pricing, and the packages reported by a connected machine.
export function packageOptions(data, selection, simultaneous) {
  const fits = (host) => agentCompatibility(data, selection, host, simultaneous).limit > 0;
  const standard = ["ubuntu", "windows"].filter((os) => fits({ os }));
  const prepared = !standard.includes("ubuntu") &&
    fits({ os: "ubuntu", games: Object.keys(hostGames) });
  return { standard, prepared };
}

// Where one game can run with each hosting option. An empty string means the
// option can't host it today.
export function optionSupport(data, game, option) {
  if (option === "arena") {
    const plans = data.plans.filter((plan) =>
      plan.packages.some((p) => plan.sizes[game.key]?.some((n) => n <= p.slots)),
    );
    const names = [...new Set(plans.map((p) => p.tier[0].toUpperCase() + p.tier.slice(1)))];
    return names.length ? "Arena " + names.join(", ") : "";
  }
  if (option === "orbit") return machinePackage(game, { os: "ubuntu" }, false) ? "Ubuntu" : "";
  return ["ubuntu", "windows"].flatMap((os) => {
    const pkg = machinePackage(game, { os }, true);
    if (!pkg) return [];
    const label = os === "ubuntu" ? "Ubuntu" : "Windows";
    return [label + (pkg.files ? " with server files" : "")];
  }).join(" or ");
}

export function agentMix(data, selection, host, simultaneous) {
  return agentCompatibility(data, selection, host, simultaneous).limit;
}
// A conservative placement suggestion, never an admission decision. One
// world always belongs to one machine. A failed search is inconclusive.
export function placeWorkloads(data, rows, hosts, simultaneous = true) {
  if (
    !rows.length ||
    !hosts.length ||
    hosts.length > 10 ||
    rows.length > 10 ||
    rows.some(
      (r) =>
        !Number.isInteger(r.count) ||
        r.count < 1 ||
        r.count > 10 ||
        !Number.isInteger(r.players) ||
        r.players < 1,
    )
  )
    return null;
  const keys = ["cores", "ram", "disk", "upload", "ports"];
  const pool = hosts.map((h) => ({ ...h }));
  if (
    pool.some(
      (h) =>
        !["ubuntu", "windows"].includes(h.os) ||
        keys.some((k) => !Number.isFinite(h[k]) || h[k] <= 0) ||
        !Number.isInteger(h.ports),
    )
  )
    return null;
  const occupied = pool.map(() => new Map());
  const candidates = rows.map((row) => {
    const g = data.games.find((x) => x.key === row.key);
    return pool
      .map((h, i) => {
        const m = g?.sizing?.[h.os];
        if (h.agent && !agentCapacity(h, g, row.players)) return null;
        if (!m || m.players < row.players || keys.some((k) => !(m[k] > 0)))
          return null;
        return { i, usage: keys.map((k) => m[k] / (k === "ports" ? 1 : 0.8)) };
      })
      .filter(Boolean);
  });
  if (candidates.some((list) => !list.length)) return null;
  const assignments = rows.map(() => hosts.map(() => 0));
  const ordered = rows
    .map((_, i) => i)
    .sort(
      (a, b) =>
        candidates[a].length - candidates[b].length ||
        candidates[b][0].usage[1] - candidates[a][0].usage[1],
    );
  for (const index of ordered) {
    if (!simultaneous) occupied.forEach((m) => m.clear());
    if (!simultaneous)
      for (const [i, h] of pool.entries())
        Object.assign(h, hosts[i], { disk: h.disk });
    for (let copy = 0; copy < rows[index].count; copy++) {
      const selected = data.games.find((g) => g.key === rows[index].key);
      const best = candidates[index]
        .filter(
          (c) =>
            !pool[c.i].agent ||
            (occupied[c.i].get(recipeKey(selected)) ?? 0) <
              agentCapacity(pool[c.i], selected, rows[index].players),
        )
        .filter((c) => keys.every((k, j) => pool[c.i][k] >= c.usage[j]))
        .sort(
          (a, b) => pool[a.i].ram - a.usage[1] - (pool[b.i].ram - b.usage[1]),
        )[0];
      if (!best) return { matched: false, assignments: [], license: null };
      keys.forEach((k, j) => {
        pool[best.i][k] -= best.usage[j];
      });
      occupied[best.i].set(
        recipeKey(selected),
        (occupied[best.i].get(recipeKey(selected)) ?? 0) + 1,
      );
      assignments[index][best.i]++;
    }
  }
  const used = hosts.filter((_, i) => assignments.some((row) => row[i])).length;
  return {
    matched: true,
    assignments,
    license: licenses.find((x) => x.machines >= used),
  };
}
