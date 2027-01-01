import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { filterOpenChecks, integrationInbox } from "@/lib/integrations/inbox";
import { INTEGRATION_SYSTEMS, type GameIntegrationReport } from "@/lib/integrations/types";
import { IntegrationChecks } from "./IntegrationChecks";

function game(slug: string): GameIntegrationReport {
  const systems = Object.fromEntries(INTEGRATION_SYSTEMS.map(key =>
    [key, { status: "live", detail: "" }])) as GameIntegrationReport["systems"];
  return { slug, title: slug.toUpperCase(), catalogStatus: "published", systems,
    installPlatforms: [], total: INTEGRATION_SYSTEMS.length, done: 0 };
}

it("keeps partial successes open and counts checks separately from games", () => {
  const a = game("first");
  const b = game("second");
  a.systems.dedicatedServer = { status: "blocked", detail: "Startup passed. Verify public access." };
  a.systems.lan = { status: "blocked", detail: "Two PCs required" };
  b.systems.install = { status: "failed", detail: "Broken installer" };
  b.systems.party = { status: "running", detail: "" };
  b.systems.launchFixes = { status: "todo", detail: "" };
  const inbox = integrationInbox([a,b]);
  expect(inbox).toMatchObject({ games: 2, failed: 1, blocked: 2 });
  expect(inbox.checks.map(c => c.system)).toEqual(["install","lan","dedicatedServer"]);
  expect(filterOpenChecks(inbox.checks, "blocked", "dedicatedServer", " PuBlic ")).toHaveLength(1);
  expect(filterOpenChecks(inbox.checks, "failed", "dedicatedServer", "")).toHaveLength(0);
  expect(filterOpenChecks(inbox.checks, "all", "", "first")).toHaveLength(2);
  const html = renderToStaticMarkup(<IntegrationChecks inbox={inbox} />);
  expect(html).toContain("3 open checks across 2 games");
  expect(html).toContain("Dedicated server (1)");
  expect(html).toContain("/admin/games/first/status");
  expect(html).toContain("Startup passed. Verify public access.");
  expect(html).toContain("Broken installer");
  a.systems.dedicatedServer.status = "live";
  expect(integrationInbox([a,b])).toMatchObject({ games: 2, failed: 1, blocked: 1 });
});

it("has no stale counts after all requirements are met", () => {
  const inbox = integrationInbox([game("ready")]);
  expect(inbox).toEqual({ checks: [], games: 0, failed: 0, blocked: 0 });
  expect(renderToStaticMarkup(<IntegrationChecks inbox={inbox} />)).toContain("No failed or blocked");
});
