import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { INTEGRATION_SYSTEMS, type GameIntegrationReport } from "@/lib/integrations/types";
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
  expect(slugs.length).toBeGreaterThanOrEqual(26);
  for (const slug of Object.keys(audit)) {
    const plan = capturePlan(slug);
    expect(!!plan, slug).toBe(slugs.includes(slug));
    if (!plan) continue;
    const html = renderToStaticMarkup(<CampaignCaptureGuide slug={slug} />);
    expect(html).toContain(plan.editions.join(" or "));
    expect(html).toContain("--preflight");
    expect(html).toContain("--capture " + captureArguments(plan).join(" "));
    expect(html.includes("--prepare-")).toBe(!!plan.prepare);
    expect(html).toContain("never award progress");
  }
  expect(renderToStaticMarkup(<CampaignCaptureGuide slug="missing" />)).toBe("");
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
  ]} />);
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
