import { INTEGRATION_SYSTEMS, type IntegrationEntry, type GameIntegrationReport, type IntegrationSystem } from "./types";

/**
 * What can be open on one check. The inbox and the integrations page both count
 * through here, so a number on one page always means the same on the other.
 */
export const OPEN_KINDS = {
  failed: "Failed",
  blocked: "Blocked",
  todo: "To do",
  player: "Live player checks",
  rental: "Rental requirements",
  notOffered: "Not offered yet",
} as const;
export type OpenKind = keyof typeof OPEN_KINDS;
export const openKinds = Object.keys(OPEN_KINDS) as OpenKind[];

export function isOpen(entry: IntegrationEntry, kind: OpenKind): boolean {
  if (kind === "player") return Boolean(entry.playerCheck);
  if (kind === "rental") return Boolean(entry.rentalCheck);
  if (kind === "notOffered") return Boolean(entry.notOffered);
  return entry.status === kind;
}

/** Open checks of each kind, in every game whatever its catalog status. */
export function openTotals(reports: readonly Pick<GameIntegrationReport, "systems">[],
  systems: readonly IntegrationSystem[] = INTEGRATION_SYSTEMS): Record<OpenKind, number> {
  const totals = Object.fromEntries(openKinds.map(kind => [kind, 0])) as Record<OpenKind, number>;
  for (const report of reports) for (const system of systems) for (const kind of openKinds) {
    if (isOpen(report.systems[system], kind)) totals[kind]++;
  }
  return totals;
}

/** The integrations page, showing exactly the checks behind one total. */
export const gridLink = (kind: OpenKind) => "/admin/games/integrations?state=" + kind + "#games";

export type OpenCheck = {
  slug: string;
  title: string;
  catalogStatus: string;
  system: IntegrationSystem;
  status: "failed" | "blocked";
  detail: string;
};

export function integrationInbox(reports: GameIntegrationReport[]) {
  const checks: OpenCheck[] = [];
  type FollowUp = Pick<OpenCheck, "title" | "slug" | "system" | "detail">;
  const players: FollowUp[] = [], rentals: FollowUp[] = [], notOffered: FollowUp[] = [];
  for (const { slug, title, catalogStatus, systems } of reports) {
    for (const system of INTEGRATION_SYSTEMS) {
      const { status, detail, playerCheck, rentalCheck, notOffered: waiting } = systems[system];
      if (playerCheck) players.push({ slug, title, system, detail: playerCheck });
      if (rentalCheck) rentals.push({ slug, title, system, detail: rentalCheck });
      if (waiting) notOffered.push({ slug, title, system, detail: waiting });
      if (status === "failed" || status === "blocked") {
        checks.push({ slug, title, catalogStatus, system, status, detail });
      }
    }
  }
  checks.sort((a, b) =>
    Number(b.status === "failed") - Number(a.status === "failed") ||
    Number(b.catalogStatus === "published") - Number(a.catalogStatus === "published") ||
    a.title.localeCompare(b.title)
  );
  const totals = openTotals(reports);
  return { players, rentals, notOffered, checks, totals, games: new Set(checks.map(c => c.slug)).size };
}

export function filterOpenChecks(checks: OpenCheck[], status: OpenCheck["status"] | "all", system: string, query: string) {
  const term = query.trim().toLowerCase();
  return checks.filter(check =>
    (status === "all" || check.status === status) &&
    (!system || check.system === system) &&
    (!term || [check.title, check.slug, check.detail].some(s => s.toLowerCase().includes(term)))
  );
}
