import {manifest} from "./campaignMissions";
import { describe, expect, it } from "vitest";
import { evidenceKey, hostedCampaign, campaignCheck, verifyCampaign } from "./campaignVerification";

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
    expect(campaignCheck(host.slug, [host], false, null)?.status).toBe("blocked");
    for (const change of [{ source: "local-demo" }, { editionSlug: "other" }, { build: "old" }, { template: { ...plan.template, version: 99 } }]) {
      const wrong = { [evidenceKey({ ...plan, ...change })]: "2026-11-01T12:00:00Z" };
      expect(campaignCheck(host.slug, [host], false, wrong)?.status).toBe("todo");
    }
  });
  it.each(["Online", "Direct IP"] as const)("can verify %s without a managed host", kind => {
    const route = { kind, build: plan.build };
    const external = { ...plan, source: "provider-results" };
    const evidence = { [evidenceKey(external)]: "2026-11-01T12:00:00Z" };
    const result = campaignCheck(plan.gameSlug, [], true, evidence, () => plan.build, [{ kind, plan: external }]);
    expect(result?.detail).toContain(kind + " · official · Northline");
    expect(result?.status).toBe("blocked"); // missing dedicated host still reported
    expect(verifyCampaign(plan, route, reports).status).toBe("live");
    expect(verifyCampaign(plan, route, {}).status).toBe("todo");
    expect(verifyCampaign(plan, { ...route, build: null }, reports).status).toBe("blocked");
    expect(verifyCampaign({ ...plan, teams: ["one"] }, route, reports).status).toBe("blocked");
    expect(verifyCampaign({ ...plan, maps: [] }, route, reports).status).toBe("blocked");
  });
});

it("counts accepted stories separately, even on the same dedicated install",()=>{
  const slug="battle-for-wesnoth", plan=manifest(slug,"coop-wings-of-victory");
  const hosts=[{slug,edition:null,version:plan.build,ready:true,verified:true}];
  const reports={[evidenceKey(plan)]:"2026-11-01T00:00:00Z"};
  expect(campaignCheck(slug,hosts,false,reports)?.detail).toContain("1 of 28");
  expect(campaignCheck(slug,hosts,false,reports)?.status).not.toBe("live");
});
