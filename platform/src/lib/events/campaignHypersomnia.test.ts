import { checkRecordingSample } from "./campaignReviewFixture";
import { generateKeyPairSync, sign } from "node:crypto";
import { expect, it } from "vitest";
import { checkHypersomniaFinal } from "./campaignHypersomnia.server";

const {publicKey, privateKey} = generateKeyPairSync("ed25519");
const key = Buffer.from(publicKey.export({format:"jwk"}).x!, "base64url").toString("hex");
const roster = ["red","red","blue","blue"].map((team,i)=>({
  team,side:team,id:"seat"+i,account:"steam_7656119800000000"+i,bot:false,
}));
const reservation = {match:"cup-91",attempt:"cup-91",build:"local",map:"de_cyberaqua",
  startedAfter:1700000000000,endedBy:1700001000000,roster};
function fixture() {
  const players = roster.map(({account})=>({account,nickname:"identical"}));
  const match = {status:"done",winner:"a",score_a:8,score_b:6,team_a:players.slice(2),team_b:players.slice(0,2)};
  return {state:"FINISHED",name:reservation.match,now:1700000600,winner_team:[...match.team_a].reverse(),
    config:{teams:2,team_size:2,who_participates:"rosters by accounts",maps:[reservation.map]},
    rounds:[{state:"PLAYED",map:reservation.map,byes:[] as unknown[],matches:[match]}]};
}
function signed(value:unknown) {
  const body=Buffer.from(JSON.stringify(value));
  return {body,signature:sign(null,body,privateKey).toString("hex")};
}

it("binds the signed winning accounts even when both teams have identical nicknames",()=>{
  const {body,signature}=signed(fixture());
  expect(checkHypersomniaFinal(reservation,key,body,signature)).toEqual({
    winner:"blue",winnerScore:8,loserScore:6,matchedSeats:4,
  });
  expect(()=>checkHypersomniaFinal(reservation,key,Buffer.concat([body,Buffer.from(" ")]),signature)).toThrow("signature");
  const other=generateKeyPairSync("ed25519").publicKey.export({format:"jwk"}).x!;
  expect(()=>checkHypersomniaFinal(reservation,Buffer.from(other,"base64url").toString("hex"),body,signature)).toThrow("signature");
  expect(()=>checkHypersomniaFinal({...reservation,attempt:"next"},key,body,signature)).toThrow();
  expect(()=>checkHypersomniaFinal({...reservation,roster:roster.map(p=>({...p,bot:true}))},key,body,signature)).toThrow();
});

it("rejects signed but incomplete, unrelated or contradictory tournament reports",()=>{
  const changes:((r:ReturnType<typeof fixture>)=>void)[]=[
    r=>r.state="ONGOING", r=>r.name="cup-92", r=>r.now+=5000, r=>r.rounds[0].map="other",
    r=>r.config.who_participates="rosters by nicknames", r=>r.config.teams++, r=>r.rounds.push(r.rounds[0]),
    r=>r.rounds[0].byes.push([]), r=>r.rounds[0].matches[0].status="walkover",
    r=>r.rounds[0].matches[0].score_b=8, r=>r.winner_team=r.rounds[0].matches[0].team_b,
    r=>r.rounds[0].matches[0].team_b[1].account=r.winner_team[0].account,
    r=>r.rounds[0].matches[0].team_a.reverse().pop(), r=>r.winner_team[0].account="visitor",
  ];
  for(const change of changes){
    const f=fixture();
    change(f);
    const {body,signature}=signed(f);
    expect(()=>checkHypersomniaFinal(reservation,key,body,signature)).toThrow();
  }
});

it("checks native files through the offline review command", async () => {
  const {body,signature}=signed(fixture());
  await checkRecordingSample("hypersomnia",{...reservation,serverPublicKey:key},[body,signature],{signatureVerified:true,winner:"blue"});
});
