import { machinePackage, optionSupport } from "./planner.js";
import { countGames } from "../catalogCounts";
import type { PlannerData } from "./plannerData";

type Report = {
  slug: string;
  catalogStatus: string;
  systems: { dedicatedServer: { status: string } };
};
export function hostingMachines(data:PlannerData) {
  return data.games.map((g) => {
    const ubuntu = machinePackage(g, { os: "ubuntu" }, true);
    const windows = machinePackage(g, { os: "windows" }, true);
    const arena = [
      ...new Set(
        data.plans
          .filter((p) =>
            p.sizes[g.key]?.some((size) =>
              p.packages.some((pkg) => pkg.price > 0 && pkg.slots >= size),
            ),
          )
          .map((p) => p.tier),
      ),
    ];
    return {
      key: g.key,
      slug: g.slug,
      name: g.edition
        ? g.name.startsWith(g.title)
          ? g.name
          : g.title + " · " + g.name
        : g.title,
      arena,
      ubuntu: Boolean(ubuntu && !ubuntu.files),
      ubuntuPrepared: Boolean(ubuntu?.files),
      windowsTrial: Boolean(windows?.files),
      windows: Boolean(windows && !windows.files),
    };
  });
}

export function auditHosting(
  reports: Report[],
  data: PlannerData,
  pages: string[],
  urls: string[],
) {
  const issues = new Map<string, Set<string>>();
  const note = (slug: string, reason: string) => {
    if (!issues.has(slug)) issues.set(slug, new Set());
    issues.get(slug)!.add(reason);
  };
  const expected = new Set(data.games.map((g) => g.slug));
  for (const report of reports) {
    if (
      report.catalogStatus === "published" &&
      report.systems.dedicatedServer.status === "live"
    )
      expected.add(report.slug);
  }
  const sitemap = urls.flatMap((url) => {
    const slug = /^\/hosting\/([^/]+)\/?$/.exec(
      new URL(url, "https://playbound.club").pathname,
    )?.[1];
    return slug && !["basic", "pro", "extreme", "servers"].includes(slug)
      ? [slug]
      : [];
  });
  const profiles = new Set<string>();
  let measured = 0;
  for (const g of data.games) {
    if (profiles.has(g.key)) note(g.slug, "Duplicate option · " + g.name);
    profiles.add(g.key);
    if (!g.sample || g.sample.stale)
      note(g.slug, (g.sample ? "Retest" : "No baseline") + " · " + g.name);
    else measured++;
    if (
      !data.plans.some((p) =>
        p.sizes[g.key]?.some((size) =>
          p.packages.some((pkg) => pkg.price > 0 && pkg.slots >= size),
        ),
      )
    )
      note(g.slug, "Guide only · no priced Arena package for " + g.name);
  }
  for (const plan of data.plans)
    for (const key of Object.keys(plan.sizes)) {
      if (!profiles.has(key))
        note(key.split(":")[0], "Missing planner option · " + key);
    }
  for (const [label, values] of [
    ["hosting page", pages],
    ["sitemap entry", sitemap],
  ] as const) {
    const seen = new Set<string>();
    for (const slug of values) {
      if (seen.has(slug)) note(slug, "Duplicate " + label);
      if (!expected.has(slug)) note(slug, "Orphaned " + label);
      seen.add(slug);
    }
    for (const slug of expected)
      if (!seen.has(slug)) note(slug, "Missing " + label);
  }
  const machines = hostingMachines(data);
  const gamesFor = (product: "forge" | "orbit") =>
    countGames(data.games.filter(game => !!optionSupport(data, game, product)));
  return {
    machines,
    products: {
      arena: countGames(machines.filter(game => game.arena.length > 0)),
      forge: gamesFor("forge"),
      orbit: gamesFor("orbit"),
    },
    enrollment: data.software,
    games: countGames([...expected]),
    profiles: profiles.size,
    measured,
    issues: [...issues]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([slug, reasons]) => ({ slug, reasons: [...reasons] })),
  };
}
