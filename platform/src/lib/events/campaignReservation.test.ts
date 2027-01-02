import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it, expect } from "vitest";
import { runCampaignCheck } from "../../../scripts/campaign-review";
import { captureGames, capturePlan } from "./campaignFilePlans";
import { lookupPlans } from "./campaignLookupPlans";
import { reservationDraft } from "./campaignReservation";

const maps: Record<string,string> = {
  "counter-strike-source":"de_nuke", "team-fortress-2":"koth_king", "sonic-robo-blast-2-kart":"MAP01",
  "goldeneye-source":"ge_complex", "no-more-room-in-hell":"nmo_broadway", "project-reality-bf2":"black_gold:gpm_cq:64",
  "planetside-2":"7", "league-of-legends":"11",
};
const objectives = {
  "swat-4-gold-edition":{ objective:"mission" },
  "minecraft":{ objective:"minecraft:story/mine_stone", world:"world", baseline:0, target:2 },
  "dayz":{ objective:"stay-alive" },
  "hawken-hawkening":{ objective:"tdm" },
  "planetside-2":{ objective:"12", world:"1" },
};
function account(game:string, i:number) {
  switch (game) {
    case "dota-2": return String(i+1);
    case "dayz": return String(i+1).padStart(43,"a");
    case "star-wars-jedi-knight-jedi-academy": return String(i+1).padStart(32,"0");
    case "hawken-hawkening":
    case "minecraft":
    case "rainbow-six-siege": return "56010ee0-fc0b-48a2-a44d-00000000000"+i;
    default: return "7656119800000000" + i;
  }
}

const cases = [...captureGames, ...lookupPlans.keys()].flatMap(game =>
  (capturePlan(game)?.editions ?? ["official"]).map(edition => ({ game, edition })));

it.each(cases)("checks the $game / $edition form locally without contacting a provider", async ({game, edition}) => {
  const root = mkdtempSync(join(tmpdir(), "reservation-"));
  const file = join(root, "private.json");
  const run = (b:unknown) => {
    writeFileSync(file, JSON.stringify(b));
    return runCampaignCheck([file, "--preflight"]);
  };
  try {
    expect(reservationDraft(game,"unrelated")).toBeUndefined();
    const draft = reservationDraft(game,edition)!.reservation;
    await expect(run(draft)).rejects.toThrow();
    const attempt = "b".repeat(32);
    const roster = draft.roster.map((seat,i)=>({
      ...seat, id:"player"+i, account:account(game,i), side:seat.side || "2",
    }));
    const b = {
      ...draft, roster, attempt, map:draft.map || maps[game] || "arena", build:draft.build || "1.0",
      startedAfter:1700000000000, endedBy:1700000060000,
      match:game==="league-of-legends"?"NA1_12345":game==="dota-2"?"12345":attempt,
      goal:objectives[game as keyof typeof objectives] ?? draft.goal,
      ...(game==="league-of-legends" && {region:"americas"}),
      ...(game==="hypersomnia" && {serverPublicKey:"b".repeat(64)}),
    };
    await expect(run(b)).resolves.toMatchObject({game,edition,seats:roster.length,stored:false});
    const withFirst = (delta:Partial<typeof roster[number]>) => [{...roster[0],...delta},...roster.slice(1)];
    for (const change of [
      {edition:"unrelated"}, {endedBy:b.startedAfter}, {roster:withFirst({bot:true})},
      {roster:withFirst({account:roster[1].account})}, {roster:withFirst({id:roster[1].id})},
    ]) await expect(run({...b,...change})).rejects.toThrow();
    if (game==="minecraft") {
      await expect(run({...b,goal:{...b.goal,baseline:2}})).rejects.toThrow("baseline");
      await expect(run({...b,roster:withFirst({account:"Alex"})})).rejects.toThrow("UUID");
    }
    if (game==="planetside-2") {
      await expect(run({...b,map:"unknown"})).rejects.toThrow("zone");
      await expect(run({...b,roster:withFirst({account:"bad"})})).rejects.toThrow("character");
      await expect(run({...b,roster:roster.map(p=>({...p,side:"4"}))})).rejects.toThrow("faction");
    }
  } finally {
    rmSync(root,{recursive:true,force:true});
  }
});
