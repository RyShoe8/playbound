import { hostGames } from "./hostGames.js";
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
export const paths = [
  [
    "Arena",
    "Hosted by PlayBound",
    "Our servers. Your control panel. Invite your friends.",
  ],
  [
    "Forge",
    "Your PC or VPS",
    "Bring a spare PC or rent a server. PlayBound handles setup.",
  ],
  [
    "Orbit",
    "Your cloud account",
    "Start small. Grow your servers in your own cloud account.",
  ],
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

// Only base packages installed by the signed Windows host and Ubuntu bootstrap.
const recipeKey = (game) =>
  game.edition ? game.slug + ":" + game.edition : game.slug;
export function agentCapacity(host, game, players) {
  if (!host?.os || !game || players > 16) return 0;
  const key = recipeKey(game);
  if (
    players > (hostGames[key]?.max ?? 16) ||
    players < (hostGames[key]?.min ?? 1)
  )
    return 0;
  const defaults = Object.keys(hostGames).filter(
    (slug) =>
      host.os === "ubuntu" ||
      (host.os === "windows" && hostGames[slug].windows),
  );
  if (!defaults.includes(key) || !(host.games ?? defaults).includes(key))
    return 0;
  return Math.min(
    host.rooms ?? 10,
    host.os === "windows" ? 1 : (hostGames[key]?.rooms ?? 10),
  );
}
export function agentMix(data, selection, host, simultaneous) {
  const demand = new Map();
  let limit = Infinity;
  for (const row of selection) {
    const game = data.games.find((g) => g.key === row.key);
    const capacity = agentCapacity(host, game, row.players);
    if (!capacity) return 0;
    const count = simultaneous
      ? (demand.get(recipeKey(game)) ?? 0) + row.count
      : row.count;
    demand.set(recipeKey(game), count);
    limit = Math.min(limit, Math.floor(capacity / count));
  }
  return selection.length ? limit : 0;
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
