import { expect, it, vi } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runCampaignCheck } from "../../../scripts/campaign-review";
import { lookupPlans } from "./campaignLookupPlans";
import { scoringPath } from "./campaignScoring";

it.each([...lookupPlans.keys()])("validates a %s lookup without contacting a provider", async game => {
  expect(scoringPath(game).kind).toBe("lookup");
  const folder = mkdtempSync(join(tmpdir(),"pb-lookup-"));
  const file = join(folder,"reservation.json");
  const hawk = game === "hawken-hawkening", dota = game === "dota-2";
  const seats = Array.from({length:hawk ? 4 : 10}, (_,i) => ({
    account:hawk ? "abcd1234-1111-4444-aaaa-10000000000"+i : dota ? String(100+i) : "puuid"+i,
    id:"private-seat-"+i, team:i%2 ? "a":"b", bot:false,
    side:(hawk ? ["0","1"] : dota ? ["radiant","dire"] : ["100","200"])[i%2],
  }));
  const reservation = {
    game, edition:"official", build:"release", attempt:"one",
    map:hawk ? "VS-Wreckage" : dota ? "dota" : "11", region:"americas",
    match:hawk ? "a".repeat(32) : dota ? "12345" : "NA1_2345",
    goal:hawk ? {objective:"siege"} : undefined,
    roster:seats, startedAfter:1000, endedBy:8000,
  };
  function run(change:Record<string,unknown>, method = "--preflight") {
    writeFileSync(file,JSON.stringify({...reservation,...change}));
    return runCampaignCheck([file,method]);
  }
  const request = vi.fn();
  vi.stubGlobal("fetch",request);
  try {
    const result = await run({});
    expect(result).toMatchObject({game,arguments:["--lookup"],stored:false});
    expect(JSON.stringify(result)).not.toContain("private-seat");
    for (const operation of ["--lookup","--preflight"]) {
      await expect(run({match:"../unknown"},operation)).rejects.toThrow();
      await expect(run({edition:"other"},operation)).rejects.toThrow();
      await expect(run({endedBy:1000},operation)).rejects.toThrow();
      await expect(run({roster:[seats[0],...seats.slice(0,-1)]},operation)).rejects.toThrow();
      await expect(run({roster:seats.map((s,i)=>({...s,bot:i===2}))},operation)).rejects.toThrow();
      await expect(run({roster:seats.map(s=>({...s,team:"a"}))},operation)).rejects.toThrow();
      await expect(run(hawk ? {goal:{objective:"ffa"}} : dota ? {map:"11"} : {region:"na1"},operation)).rejects.toThrow();
    }
    expect(request).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
    rmSync(folder,{recursive:true,force:true});
  }
});
