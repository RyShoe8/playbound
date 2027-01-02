import { INTEGRATION_SYSTEMS, type GameIntegrationReport, type IntegrationSystem } from "./types";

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
  const players: FollowUp[] = [], rentals: FollowUp[] = [];
  for (const { slug, title, catalogStatus, systems } of reports) {
    for (const system of INTEGRATION_SYSTEMS) {
      const { status, detail, playerCheck, rentalCheck } = systems[system];
      if (playerCheck) players.push({ slug, title, system, detail: playerCheck });
      if (rentalCheck) rentals.push({ slug, title, system, detail: rentalCheck });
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
  const failed = checks.filter(check => check.status === "failed").length;
  return { players, rentals, checks, failed, blocked: checks.length - failed, games: new Set(checks.map(c => c.slug)).size };
}

export function filterOpenChecks(checks: OpenCheck[], status: OpenCheck["status"] | "all", system: string, query: string) {
  const term = query.trim().toLowerCase();
  return checks.filter(check =>
    (status === "all" || check.status === status) &&
    (!system || check.system === system) &&
    (!term || [check.title, check.slug, check.detail].some(s => s.toLowerCase().includes(term)))
  );
}
