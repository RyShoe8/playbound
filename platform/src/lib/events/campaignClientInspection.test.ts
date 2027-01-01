import { expect, it, vi } from "vitest";
import { campaignReview, reviewEntry } from "./campaignReview";
import { campaignCheck } from "./campaignVerification";
import * as scoring from "./campaignScoring";
import { matchedClientReview } from "./campaignClientInspection";
import type { ClientInspection } from "./campaignClientInspection";
import reviews from "./campaignClientReviews.json";
import party from "./campaignPartyEvidence.json";
import audit from "./campaignAudit.json";

const setup = {status:"todo", source:"Campaign setup", detail:"Online · Check for results"} as const;
const routes = new Set(["Online"]);
const inspection = (signature:string):ClientInspection => ({
  signature, adapter:"official", distribution:"external", clients:[], modes:[],
});

it.each(Object.entries(reviews))("binds %s to its inspected distribution without verifying campaign play", (slug, row) => {
  const original = audit[slug as keyof typeof audit];
  expect(original.level).toMatch(/^(Partial|Needs review)$/);
  expect(row.signature).toMatch(/^[0-9a-f]{64}$/);
  expect(row.reference).toMatch(/^https:\/\//);
  expect(row.counterexample.length).toBeGreaterThan(60);
  expect(row.finding.length).toBeGreaterThan(85);
  expect(Object.hasOwn(party,slug)).toBe(false);
  expect(scoring.scoringPath(slug).kind).toBe("none");
  expect(campaignCheck(slug,[],false,{})).toBeUndefined();

  const actual = inspection(row.signature);
  const unchanged = matchedClientReview(slug,actual,routes,setup);
  const reviewed = reviewEntry(slug,setup,undefined,undefined,unchanged);
  expect(reviewed.status).toBe("na");
  expect(reviewed.detail).toContain(row.finding);
  expect(campaignReview(slug,reviewed,undefined,undefined,unchanged)).toMatchObject({
    level:"Unsupported", scoring:"none",
    alternative:{level:original.level, data:original.data, next:original.next, counterexample:row.counterexample},
  });
  expect(matchedClientReview(slug,undefined,routes,setup)).toBeUndefined();
  expect(matchedClientReview(slug,inspection("0".repeat(64)),routes,setup)).toBeUndefined();
  expect(matchedClientReview(slug,actual,routes,{...setup,source:"Server result"})).toBeUndefined();
  expect(matchedClientReview(slug,actual,routes,{...setup,status:"blocked"})).toBeUndefined();
  expect(reviewEntry(slug,setup).status).toBe("todo");
  const live = {source:"Reader", status:"live", detail:"accepted match"} as const;
  expect(reviewEntry(slug,live,undefined,undefined,unchanged)).toEqual(live);
  expect(campaignReview(slug,live,undefined,undefined,unchanged)?.level).toBe("Verified");
});

it("rejects a finding for a different game or a new score reader", () => {
  const actual = inspection(reviews.holocure.signature);
  expect(matchedClientReview("daggerfall",actual,routes,setup)).toBeUndefined();
  const spy = vi.spyOn(scoring,"scoringPath").mockReturnValue({kind:"lookup",capture:"OpenDota match API"});
  try {
    expect(matchedClientReview("holocure",actual,routes,setup)).toBeUndefined();
  } finally { spy.mockRestore(); }
});
