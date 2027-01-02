import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { INTEGRATION_SYSTEMS, type GameIntegrationReport } from "@/lib/integrations/types";
import { gridLink, integrationInbox, isOpen, openKinds, openTotals } from "@/lib/integrations/inbox";
import { IntegrationChecks } from "@/app/admin/inbox/IntegrationChecks";
import { IntegrationTotals } from "./IntegrationTotals";
import { IntegrationGrid, matchesCampaignAssessment } from "./IntegrationGrid";
import { CampaignResearch } from "./CampaignResearch";
import { CampaignCaptureGuide } from "./CampaignCaptureGuide";
import { capturePlan, captureArguments } from "@/lib/events/campaignFilePlans";
import { scoringPath } from "@/lib/events/campaignScoring";
import audit from "@/lib/events/campaignAudit.json";

it("retains unfinished research under its original assessment after reviewing the party", () => {
  const alternative = audit.hearthstone;
  const systems = Object.fromEntries(INTEGRATION_SYSTEMS.map(s => [s, {status:"na",detail:""}])) as GameIntegrationReport["systems"];
  const row: GameIntegrationReport = {
    slug:"hearthstone", title:"Hearthstone", catalogStatus:"published", systems,
    installPlatforms:[], done:INTEGRATION_SYSTEMS.length, total:INTEGRATION_SYSTEMS.length,
    campaignReview:{...alternative, level:"Unsupported", scoring:"none", capture:"Friend challenge", alternative},
  };
  expect(matchesCampaignAssessment(row, "party-review")).toBe(true);
  expect(matchesCampaignAssessment(row, "Partial")).toBe(true);
  expect(matchesCampaignAssessment(row, "Verified")).toBe(false);
  expect(matchesCampaignAssessment(row, "Unsupported")).toBe(false);
  const html = renderToStaticMarkup(<CampaignResearch alternative={alternative} />);
  expect(html).toContain(alternative.next);
  expect(html).toContain("Research source");
  expect(html).not.toContain("Check for false credit");
  const step = "Reconnect after the team leaves.";
  const detail = renderToStaticMarkup(<CampaignResearch alternative={{...alternative, counterexample:step}} />);
  expect(detail).toContain(step);
  expect(detail).toContain(alternative.next);
});

it("shows the matching offline steps only for audited games with file readers", () => {
  const slugs = Object.keys(audit).filter(slug => scoringPath(slug).kind === "file");
  expect(slugs.length).toBeGreaterThanOrEqual(25);
  for (const slug of Object.keys(audit)) {
    const plan = capturePlan(slug);
    expect(!!plan, slug).toBe(slugs.includes(slug));
    if (!plan) continue;
    const html = renderToStaticMarkup(<CampaignCaptureGuide slug={slug} />);
    expect(html).toContain(plan.editions.join(" or "));
    const forms = [...html.matchAll(/href="data:application\/json;charset=utf-8,([^"]+)"/g)]
      .map(match => JSON.parse(decodeURIComponent(match[1])));
    expect(forms.map(form => form.edition)).toEqual(plan.editions);
    for (const form of forms) {
      expect(form).toMatchObject({game:slug,attempt:"",match:"",startedAfter:null,endedBy:null});
      for (const seat of form.roster) expect(seat).toMatchObject({id:"",account:"",bot:false});
    }
    expect(html).toContain("--preflight");
    expect(html).toContain("--capture " + captureArguments(plan).join(" "));
    expect(html.includes("--prepare-")).toBe(!!plan.prepare);
    expect(html).toContain("never award progress");
  }
  expect(renderToStaticMarkup(<CampaignCaptureGuide slug="missing" />)).toBe("");
});

it("shows lookup commands separately from host checks", () => {
  for (const slug of ["hawken-hawkening","league-of-legends","dota-2"]) {
    const html = renderToStaticMarkup(<CampaignCaptureGuide slug={slug} />);
    expect(html).toContain("--lookup");
    expect(html).toContain("--preflight");
    expect(html).not.toContain("--capture");
  }
  const html = renderToStaticMarkup(<CampaignCaptureGuide slug="morrowind" host={{
    client:"tes3mp", host:null, before:"Check the journal", control:"Switch players",
    version:"0.8.1", archived:true, status:"Startup verified",
  }} />);
  expect(html).toContain("tes3mp");
  expect(html).toContain("Switch players");
  expect(html).toContain("Stored on Rogly");
  expect(html).not.toContain("--capture");
});

it("uses published, visible parent games for both the Party panel and status rows", () => {
  const systems = Object.fromEntries(INTEGRATION_SYSTEMS.map(s => [s, { status: "live", detail: "", source: "" }])) as GameIntegrationReport["systems"];
  const report = (slug: string, catalogStatus = "published", state: "network" | "conflict" | "excluded" = "network"): GameIntegrationReport => ({
    slug, title: slug, catalogStatus, systems, installPlatforms: [], done: 1, total: 1,
    partyCheck: { state, launchable: state === "network", multiplayer: true, modes: [], detail: "" },
  });
  const html = renderToStaticMarkup(<IntegrationGrid reports={[
    report("visible"), report("visible"), report("needs-work", "published", "conflict"),
    report("testing-only", "testing"), report("off-site", "published", "excluded"),
  ]} initialCatalog="published" />);
  expect(html).toContain("1 of 2 games eligible");
  expect(html).toContain("Compare with public launcher and marketing");
  expect(html).toContain("Setup conflict");
  expect(html.match(/\/visible\/status/g)).toHaveLength(1);
  expect(html).toContain("/needs-work/status");
  expect(html).not.toContain("testing-only");
  expect(html).toContain("1 published game outside the public catalog");
  expect(html).toContain("/off-site/status");
  expect(html).toContain("Preview evidence scoring");
  expect(html).not.toContain("Party fingerprint");
  const check = renderToStaticMarkup(<IntegrationGrid reports={[{
    ...report("inspected"),
    clientInspection:{signature:"01234",distribution:"steam",adapter:"official",modes:[],clients:["classic / steam / hidden"]},
  }]} />);
  expect(check).toContain("Party fingerprint 01234");
  expect(check).toContain("classic / steam / hidden");
  expect(check).toContain("cannot verify a match");
});

it("shows the inbox's totals and lists every game behind each one", () => {
  const row = (slug: string, catalogStatus: string, change: Partial<GameIntegrationReport["systems"]>): GameIntegrationReport => ({
    slug, title: slug, catalogStatus, installPlatforms: [], done: 0, total: INTEGRATION_SYSTEMS.length,
    partyCheck: { state: "network", launchable: true, multiplayer: true, modes: [], detail: "" },
    systems: { ...Object.fromEntries(INTEGRATION_SYSTEMS.map(s => [s, { status: "live", detail: "" }])) as GameIntegrationReport["systems"], ...change },
  });
  const reports = [
    row("published-blocked", "published", { dedicatedServer: { status: "blocked", detail: "x" }, lan: { status: "failed", detail: "x" } }),
    row("draft-blocked", "draft", { dedicatedServer: { status: "blocked", detail: "x" }, campaigns: { status: "todo", detail: "x" } }),
    row("party-only", "published", { dedicatedServer: { status: "live", detail: "x", rentalCheck: "Permission", playerCheck: "Join" } }),
    row("waiting", "testing", { dedicatedServer: { status: "na", detail: "x", notOffered: "Owned files" } }),
  ];
  const totals = integrationInbox(reports).totals;
  expect(totals).toEqual({ failed: 1, blocked: 2, todo: 1, player: 1, rental: 1, notOffered: 1 });
  const strip = renderToStaticMarkup(<IntegrationTotals totals={openTotals(reports)} />);
  expect(renderToStaticMarkup(<IntegrationChecks inbox={integrationInbox(reports)} />)).toContain(strip);

  for (const kind of openKinds) {
    expect(strip).toContain(gridLink(kind));
    const html = renderToStaticMarkup(<IntegrationGrid reports={reports} initialState={kind} />);
    for (const report of reports) {
      const open = INTEGRATION_SYSTEMS.some(s => isOpen(report.systems[s], kind));
      expect(html.includes(`/${report.slug}/status`), kind + " " + report.slug).toBe(open);
    }
  }
  const all = renderToStaticMarkup(<IntegrationGrid reports={reports} />);
  expect(all).toContain("Dedicated server: 2 blocked in this view");
  expect(all).toContain("Campaign verification: 1 to do in this view");
  expect(all).toContain("✓*");
});
