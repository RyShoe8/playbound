import { liveCheck } from "@/lib/integrations/liveChecks";
import { getOfficialPartySteps } from "@/lib/multiplayer/adapters";
import { notOfferedIntegration, partyOnlyIntegration, personalHostingIntegration } from "@/lib/integrations/serverIntegrationDetail";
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
  expect(inbox).toMatchObject({ games: 2, totals: { failed: 1, blocked: 2, todo: 1 } });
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
  expect(integrationInbox([a,b])).toMatchObject({ games: 2, totals: { failed: 1, blocked: 1 } });
});

it("has no stale counts after all requirements are met", () => {
  const inbox = integrationInbox([game("ready")]);
  expect(inbox).toEqual({ players: [], rentals: [], notOffered: [], checks: [], games: 0,
    totals: { failed: 0, blocked: 0, todo: 0, player: 0, rental: 0, notOffered: 0 } });
  expect(renderToStaticMarkup(<IntegrationChecks inbox={inbox} />)).toContain("No failed or blocked");
});

it("tracks human checks without certifying gameplay or masking regressions", () => {
  const a = game("caesar-iv");
  const entry = { status: "blocked" as const, detail: "Run a GOG 1.2 city and restore a .c4s save on Windows. Verify the separate Mac build on Apple silicon with macOS 26 or later." };
  expect(liveCheck(a.slug, "tested", {...entry, status:"failed"}, a.systems, false)).toBeUndefined();
  expect(liveCheck(a.slug, "tested", {...entry, detail:"Missing installation"}, a.systems, false)).toBeUndefined();
  a.systems.install.status = "blocked";
  expect(liveCheck(a.slug, "tested", entry, a.systems, false)).toBeUndefined();
  a.systems.install.status = "live";
  a.systems.tested = liveCheck(a.slug, "tested", entry, a.systems, false)!;
  expect(a.systems.tested.status).toBe("todo");
  const html = renderToStaticMarkup(<IntegrationChecks inbox={integrationInbox([a])} />);
  expect(html).toContain("Live player checks (1)");
  expect(html).toContain(entry.detail);
});

it("requires actual party startup and retains separate commercial requirements", () => {
  const a = game("firestorm");
  const row = { key:"firestorm:base", recipe:"firestorm", partyStartupVerified:true, testPassed:true, eligible:false,
    reason:"Party servers are available. CQ-Rift and CQ-Fissure opened and released the same game port in private tests. Verify player counts and commercial hosting permission before rentals." };
  expect(partyOnlyIntegration([row,row])).toBeUndefined();
  for (const change of [{partyStartupVerified:false}, {testPassed:false}, {eligible:true}, {reason:"New outage"}, {recipe:"other"}]) {
    expect(partyOnlyIntegration([{...row,...change}])).toBeUndefined();
  }
  a.systems.dedicatedServer = partyOnlyIntegration([row])!;
  expect(a.systems.dedicatedServer.status).toBe("live");
  const html = renderToStaticMarkup(<IntegrationChecks inbox={integrationInbox([a])} />);
  expect(html).toContain("Rental requirements (1)");
  expect(html).toContain(row.reason);
});

it("restricts the personal server exception to the reviewed Windows client and launch guide", () => {
  const entry = { key: "knockout-city:base", reason: "Windows 10.0 build 13885734 authenticated a local test account on a password-protected server and disconnected. Verify an actual match and player counts. Velan limits use to personal, non-commercial play. Rentals need separate permission.",
    testPassed: null, installed: null, testLabel: "No startup result on this host", eligible:false };
  const steps = getOfficialPartySteps("knockout-city", null);
  expect(personalHostingIntegration([entry],steps)).toMatchObject({ status:"na", playerCheck:expect.any(String) });
  // The agreement settles this, so there is no requirement left to meet.
  expect(personalHostingIntegration([entry],steps)?.rentalCheck).toBeUndefined();
  expect(personalHostingIntegration([entry],[])).toBeUndefined();
  expect(personalHostingIntegration([{...entry, testPassed:false}],steps)).toBeUndefined();
  expect(personalHostingIntegration([{...entry, reason:"Missing files"}],steps)).toBeUndefined();
});

it("retains a LAN blocker until the matching client can host", () => {
  const report = game("motocross-madness-2");
  const entry = {status:"blocked" as const, detail:"Confirm discovery and a complete LAN race using two compatible installations. RC1 network support has not been verified."};
  expect(liveCheck(report.slug, "lan", entry, report.systems, false)).toBeUndefined();
  expect(liveCheck(report.slug, "lan", entry, report.systems, true)?.playerCheck).toContain("private IPv4");
  report.systems.party.status = "blocked";
  expect(liveCheck(report.slug, "lan", entry, report.systems, true)).toBeUndefined();
});

it("separates hosting PlayBound does not offer from faults", () => {
  const row = { name: "Base game", key: "starbound:base", recipe: "starbound", ready: false, verified: false, testPassed: null,
    testLabel: "No startup result on this host", reason: "Supply the owned server files.", prerequisite: "Supply the owned server files." };
  const never = () => false;
  const a = game("starbound");
  a.systems.dedicatedServer = notOfferedIntegration([row], never)!;
  expect(a.systems.dedicatedServer).toMatchObject({ status: "na", notOffered: row.reason, detail: expect.stringContaining("not offered yet") });
  const inbox = integrationInbox([a]);
  expect(inbox.checks).toEqual([]);
  expect(renderToStaticMarkup(<IntegrationChecks inbox={inbox} />)).toContain("Not offered yet (1)");

  for (const change of [{ testPassed: false }, { reason: "Server files missing" }, { prerequisite: null }]) {
    expect(notOfferedIntegration([{ ...row, ...change }], never)).toBeUndefined();
  }
  // A game PlayBound does run for parties stays a problem until its startup passes.
  expect(notOfferedIntegration([row], () => true)).toBeUndefined();

  const ready = { ...row, ready: true, verified: true, testPassed: true, reason: "Ready", testLabel: "Startup verified", prerequisite: null };
  expect(notOfferedIntegration([ready], never)).toBeUndefined();
  expect(notOfferedIntegration([ready, { ...row, name: "Mod" }], never)).toMatchObject({ status: "live", notOffered: "Mod · " + row.reason });
});

it("shows a party-only game as live once its own server started", () => {
  const note = "Private Linux tests passed. Verify direct UDP.";
  const row = { key: "srb2:base", recipe: "srb2", partyStartupVerified: true, testPassed: true, eligible: false, reason: note, prerequisite: note };
  expect(partyOnlyIntegration([row])).toMatchObject({ status: "live", rentalCheck: note });
  const settled = partyOnlyIntegration([{ ...row, key: "sven-co-op:base", recipe: "sven-co-op" }]);
  expect(settled).toMatchObject({ status: "live", detail: expect.stringContaining("Not for rent") });
  expect(settled?.rentalCheck).toBeUndefined();
  for (const change of [{ partyStartupVerified: false }, { testPassed: false }, { reason: "Startup test failed" }, { prerequisite: null, reason: "Ready" }]) {
    expect(partyOnlyIntegration([{ ...row, ...change }])).toBeUndefined();
  }
});
