import { expect, it } from "vitest";
import { machineGames } from "../dedicatedHosting/hostGames.js";
import { campaignHostProbe, hostTargets } from "./campaignHostProbe";
import { capturePlan } from "./campaignFilePlans";
import { scoringPath } from "./campaignScoring";
import { campaignCheck } from "./campaignVerification";

const option = { version:"1.0", ready:true, verified:true, archived:false };

it("uses the base OpenMoHAA host for the multiplayer client and excludes the co-op package", () => {
  const slug = "medal-of-honor-allied-assault";
  const coop = { ...option, slug, edition: "moh-coop-trilogy" };
  expect(campaignHostProbe(slug, [coop], false)).toMatchObject({
    client: "openmohaa", host: null, status: "Check the server edition",
  });
  expect(campaignHostProbe(slug, [coop, { ...option, slug, edition: null }], false))
    .toMatchObject({ client: "openmohaa", host: null, status: "Startup verified" });
});

it.each([...hostTargets])("keeps %s observations separate from match evidence", (slug, target) => {
  const edition = target.host;
  const key = edition ? slug + ":" + edition : slug;
  expect(Object.hasOwn(machineGames,key),key).toBe(true);
  const row = { ...option, slug, edition, version:target.build ?? option.version };
  const other = { ...row, edition:edition ? null : "unrelated" };
  const current = campaignHostProbe(slug, [other,row], false);
  expect(current).toMatchObject({status:"Startup verified", version:row.version, client:target.client});
  expect(campaignHostProbe(slug,[other],false)?.status).toBe("Check the server edition");
  expect(campaignHostProbe(slug,[row,row],false)?.version).toBeUndefined();
  expect(campaignHostProbe(slug,[row],true)?.version).toBeUndefined();
  expect(campaignHostProbe(slug,[{ ...row,ready:false }],false)?.status).toContain("installation");
  expect(campaignHostProbe(slug,[{ ...row,verified:false }],false)?.status).toContain("startup check");
  if (target.build) expect(campaignHostProbe(slug,[{ ...row,version:"old" }],false)?.status).toContain("recorder build");
  if (target.before) {
    expect(target.control).toBeTruthy();
    expect(scoringPath(slug).kind).toBe("none");
  } else {
    expect(capturePlan(slug)?.editions).toContain(target.client);
  }
  expect(campaignCheck(slug,[row],false,{})).toBeUndefined();
});

it.each(["dayz", "minecraft", "project-reality-bf2", "quake-iii-arena", "swat-4-gold-edition"])("checks the private %s capture target without making it rentable", slug => {
  const java = slug === "minecraft";
  const row = { ...option, slug, edition: java ? "java" : null, ready: false, reason: "Approval required" };
  const unrelated = { ...row, edition: "bedrock", ready: true, reason: "Other edition" };
  expect(hostTargets.has(slug)).toBe(false);
  expect(campaignHostProbe(slug, [unrelated, row], false)).toMatchObject({
    host: row.edition, client: java ? "java" : "official",
    status: "Resolve the server installation", blocker: "Approval required",
  });
  expect(campaignHostProbe(slug, [unrelated], false)?.blocker).toBeUndefined();
  expect(campaignHostProbe(slug, [row], true)?.blocker).toBeUndefined();
  expect(campaignHostProbe(slug, [{ ...row, ready: true }], false)?.blocker).toBeUndefined();
});

it("keeps stale build information out of a refreshed report", () => {
  expect(campaignHostProbe("openra",[],false)).toBeUndefined();
  const dormant = { ...option, slug:"morrowind", edition:null, archived:true, version:null };
  expect(campaignHostProbe("morrowind",[dormant],false)).toMatchObject({
    client:"tes3mp", archived:true, status:"Identify the running build",
  });
});
