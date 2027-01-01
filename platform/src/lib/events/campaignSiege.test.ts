import { checkRecordingSample } from "./campaignReviewFixture";
import { expect, it } from "vitest";
import { checkSiegeReplay } from "./campaignSiege";

function fixture() {
  const startedAfter = Date.UTC(2026,11,25);
  const roster = Array.from({length:10},(_,i)=>({
    account:"dfe13f82-0d32-4562-9dbc-00000000000"+i, id:"seat"+i,
    team:i<5?"blue":"orange", side:i<5?"0":"1", bot:false,
  }));
  const binding = {attempt:"test",match:"dfe13f82-0d32-4562-9dbc-123456789abc",map:"Chalet",build:"8211379",
    startedAfter,endedBy:startedAfter+3600000,roster};
  const rounds = Array.from({length:9},(_,i)=>({
    matchID:binding.match,codeVersion:8211379,timestamp:new Date(startedAfter+i*180000).toISOString(),
    matchType:{name:"CustomGameOnline"},gamemode:{name:"Bomb"},map:{name:binding.map},
    roundsPerMatch:12,roundsPerMatchOvertime:3,roundNumber:i,overtimeRoundNumber:0,
    teams:[{score:Math.min(2,i+1),won:i<2},{score:Math.max(0,i-1),won:i>=2}],
    players:roster.map(p=>({profileID:p.account,teamIndex:Number(p.side)})),
  }));
  return {binding,rounds};
}
it("checks each custom round against the booked players and reconstructs the regulation score",()=>{
  const {binding,rounds}=fixture();
  expect(checkSiegeReplay(binding,{rounds})).toEqual({matchedSeats:10,rounds:9,winner:"orange",score:[2,7]});
  expect(()=>checkSiegeReplay(binding,{rounds:rounds.slice(0,-1)})).toThrow("No regulation");
  expect(()=>checkSiegeReplay(binding,{rounds:[...rounds,rounds[8]]})).toThrow();
  expect(()=>checkSiegeReplay({...binding,endedBy:binding.startedAfter+1000},{rounds})).toThrow();
  expect(()=>checkSiegeReplay({...binding,roster:binding.roster.map(p=>({...p,bot:true}))},{rounds})).toThrow();
});
it("rejects unrelated, duplicated and altered round data",()=>{
  const changes: ((f:ReturnType<typeof fixture>["rounds"][number])=>void)[] = [
    r=>r.matchID=r.players[0].profileID, r=>r.codeVersion++, r=>r.map.name="House",
    r=>r.roundNumber++, r=>r.overtimeRoundNumber++, r=>r.matchType.name="Ranked",
    r=>r.teams[0].score++, r=>r.teams[0].won=true, r=>r.players[0].teamIndex=1,
    r=>r.players[0].profileID=r.players[1].profileID, r=>r.players.pop(),
  ];
  for(const mutate of changes){
    const {binding,rounds}=fixture();
    mutate(rounds[4]);
    expect(()=>checkSiegeReplay(binding,{rounds})).toThrow();
  }
});

it("checks native files through the offline review command", async () => {
  const {binding,rounds}=fixture();
  await checkRecordingSample("rainbow-six-siege",binding,[{rounds}],{matchedSeats:10,winner:"orange"});
});
