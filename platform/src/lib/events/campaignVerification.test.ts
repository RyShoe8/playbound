import {manifest} from "./campaignMissions";
import { describe, expect, it } from "vitest";
import { checklistGaps, evidenceKey, hostedCampaign, campaignCheck, verifyCampaign } from "./campaignVerification";
import { routeFor } from "./campaignRoutes";
import { previewCards } from "../../../public/library-owned/campaignSamples.mjs";

describe("campaign verification", () => {
  const plan = hostedCampaign("openra")!;
  const reports = { [evidenceKey(plan)]: "2026-11-01T12:00:00Z" };
  const host = { slug: "openra", edition: "ra", version: plan.build, ready: true, verified: true };
  it("checks the campaign host and the exact accepted result", () => {
    expect(campaignCheck(host.slug, [host], false, reports)?.status).toBe("live");
    expect(campaignCheck(host.slug, [host], true, reports)?.status).toBe("blocked");
    for (const change of [{ edition: "combined-arms" }, { version: "other" }, { verified: false }]) {
      expect(campaignCheck(host.slug, [{ ...host, ...change }], false, reports)?.status).toBe("blocked");
    }
    expect(campaignCheck(host.slug, [host], false, null)?.detail).toContain("ready to play");
    for (const change of [{ source: "local-demo" }, { editionSlug: "other" }, { build: "old" }, { template: { ...plan.template, version: 99 } }]) {
      const wrong = { [evidenceKey({ ...plan, ...change })]: "2026-11-01T12:00:00Z" };
      const check = campaignCheck(host.slug, [host], false, wrong);
      expect(check?.status).toBe("live");
      expect(check?.detail).not.toContain("accepted match");
    }
  });
  it.each(["Online", "Direct IP"] as const)("can verify %s without a managed host", kind => {
    const route = { kind, build: plan.build };
    const external = { ...plan, source: "provider-results" };
    const evidence = { [evidenceKey(external)]: "2026-11-01T12:00:00Z" };
    const result = campaignCheck(plan.gameSlug, [], true, evidence, () => plan.build, [{ kind, plan: external }]);
    expect(result?.detail).toContain(kind + " · official · Northline");
    expect(result?.status).toBe("live");
    expect(result?.detail).toContain("Refresh server inventory"); // missing dedicated host still reported
    expect(verifyCampaign(plan, route, reports).status).toBe("live");
    expect(verifyCampaign(plan, route, {}).detail).toContain("ready to play");
    expect(verifyCampaign(plan, { ...route, build: null }, reports).status).toBe("blocked");
    expect(verifyCampaign({ ...plan, teams: ["one"] }, route, reports).status).toBe("blocked");
    expect(verifyCampaign({ ...plan, maps: [] }, route, reports).status).toBe("blocked");
  });
});

it("passes on one finished story and still says how many are ready",()=>{
  const slug="battle-for-wesnoth", plan=manifest(slug,"coop-wings-of-victory");
  const hosts=[{slug,edition:null,version:plan.build,ready:true,verified:true}];
  const reports={[evidenceKey(plan)]:"2026-11-01T00:00:00Z"};
  const check=campaignCheck(slug,hosts,false,reports);
  expect(check?.status).toBe("live");
  expect(check?.detail).toMatch(/^\d+ of 28 co-op campaigns ready/);
  expect(check?.detail).toContain("accepted match");
  expect(campaignCheck(slug,[],false,reports)?.status).toBe("blocked");
});

it("has a complete checklist for every campaign players can start",()=>{
  for(const card of previewCards.filter(c=>!c.previewOnly||routeFor(c.key)))
    expect(checklistGaps(card.slug,card.key),card.key).toEqual([]);
  expect(checklistGaps("no-such-game","missing")).toEqual(["Campaign page"]);
});

it("reports a match provider's own setup problem",()=>{
  const check=(issue:string|null)=>campaignCheck("valorant",[],true,null,undefined,undefined,{name:"VALORANT",issue});
  expect(check("Riot Sign On callback required")).toMatchObject({status:"na",detail:expect.stringContaining("callback"),notOffered:expect.stringContaining("callback")});
  expect(check(null)?.status).toBe("live");
});
