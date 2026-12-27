import {open,mkdtemp,rm,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {it,expect} from "vitest";
import {duelMaps,scheduleMissions} from "./campaignMissions";
import {duelReader,openRaBuild,openRaReader} from "./openraReplay";
import {duelPlan,replayGame} from "./campaignDuels";
import {campaignHonors} from "./campaignHonors";
import {applyFinal,beginChapter,campaignSummary,planCampaign} from "./campaign";

const mapId="c".repeat(40);
const lobby={attempt:"attempt-1",startedAt:"2026-05-02T12:00:00.031Z",closedAt:"2026-05-02T12:28:07Z",mapId,
  players:[{id:"host",clientIndex:4,team:"North",teamNumber:1,fingerprint:"host-key"},
    {id:"guest",clientIndex:2,team:"South",teamNumber:2,fingerprint:"guest-key"}]};
const root="Root:\n\tMod: ra\n\tVersion: "+openRaBuild.build+"\n\tMapUid: "+mapId+
  "\n\tMapTitle: Hill #2\n\tStartTimeUtc: 2026-05-02 12-00-00\n\tEndTimeUtc: 2026-05-02 12-28-06\n";
const info=root+[...lobby.players].reverse().map((p,i)=>"Player@"+i+":\n\tClientIndex: "+p.clientIndex+
  "\n\tName: Same alias ☀\n\tIsHuman: True\n\tIsBot: False\n\tTeam: "+p.teamNumber+
  "\n\tFingerprint: "+p.fingerprint+"\n\tOutcome: "+(i?"Won":"Lost")+
  "\n\tOutcomeTimestampUtc: 2026-05-02 12-27-03\n").join("");

function recording(raw:string){
  const bytes=Buffer.from(raw);
  const int=(x:number)=>{const b=Buffer.alloc(4);b.writeInt32LE(x);return b};
  return Buffer.concat([Buffer.alloc(180000),int(-1),int(1),int(bytes.length),bytes,int(bytes.length+4),int(-2)]);
}
async function attempt(binary:Buffer,details=lobby){
  const dir=await mkdtemp(join(tmpdir(),"pb-orarep-"));
  const path=join(dir,"server.orarep");
  try{
    await writeFile(path,binary);
    const file=await open(path,"r");
    try{
      const reader=openRaReader(details,file);
      const current=planCampaign({...openRaBuild,eventId:"c1",organizerId:"host",name:"Northline",
        template:{key:"northline",version:1},players:details.players.map(p=>({...p,name:p.id})),
        chapters:[{name:"Hill",mapId,startsAt:"2026-05-02T11:50:00Z"}]},reader);
      return await applyFinal(beginChapter(current,lobby.attempt,reader),reader,lobby.attempt);
    }finally{await file.close()}
  }finally{await rm(dir,{recursive:true,force:true})}
}
it("matches authenticated players independent of names and order and strips server-only data",async()=>{
  const result=await attempt(recording(info.replaceAll("\n","\r\n")));
  expect(result.chapters[0].evidence).toMatchObject({winner:"North",durationSeconds:1623,finishedAt:"2026-05-02T12:27:03.000Z"});
  const view=campaignSummary(result,"guest");
  expect(view.teams[0]).toMatchObject({team:"South",record:["Loss"],mine:true});
  expect(JSON.stringify(result)).not.toMatch(/guest-key|alias|clientIndex|kills|losses/);
  expect(view.standing).toBe("North won the campaign.");
  expect(view.chapters[0].mapScore).toEqual([{team:"North",wins:1},{team:"South",wins:0}]);
  expect(view.chapters[0].stats.map(p=>p.decision)).toEqual(["Lost at 27:03","Won at 27:03"]);
});
it("distinguishes a player's earlier defeat from their team's win",async()=>{
  const roster={...lobby,players:[...lobby.players,{id:"ally",clientIndex:8,team:"North",teamNumber:1,fingerprint:"ally-key"}]};
  const early=info.slice(info.indexOf("Player@0:"),info.indexOf("Player@1:"))
    .replace("Player@0","Player@2").replace("ClientIndex: 2","ClientIndex: 8")
    .replace("Team: 2","Team: 1").replace("guest-key","ally-key").replace("12-27-03","12-09-07");
  const view=campaignSummary(await attempt(recording(info+early),roster));
  expect(view.chapters[0].stats.at(-1)).toMatchObject({team:"North",decision:"Lost at 9:07"});
  expect(view.chapters[0].winner).toBe("North");
  expect(view.chapters[0].generated).toContain("host was the last commander standing for North");
});
it("never advances an unbound, reused or inconsistent match",async()=>{
  for(const change of [{attempt:"stale"},{startedAt:"2026-05-02T11:59:59.000Z"},{closedAt:"2026-05-02T12:00:10Z"},
    {players:lobby.players.map(p=>({...p,fingerprint:"same"}))},
    {players:lobby.players.map(p=>({...p,teamNumber:1}))}])
    await expect(attempt(recording(info),{...lobby,...change})).rejects.toThrow();
});
it("fails closed on a truncated file, unknown metadata, bad player identity, unresolved state or conflicting winners",async()=>{
  for(const change of [["Player@0","Player@3"],["Lost","Won"],["Won","Lost"],["Won","Undefined"],
    ["Mod: ra","Mod: cnc"],[openRaBuild.build,"bleed"],[mapId,"d".repeat(40)],["True","False"],
    ["IsBot: False","IsBot: True"],["Team: 2","Team: 1"],["guest-key","forged"],
    ["12-27-03","12-29-00"],["12-28-06","12-98-00"],["Root:","Root:\n\tMod: ra"]]){
    await expect(attempt(recording(info.replace(change[0],change[1])))).rejects.toThrow();
  }
  const original=recording(info);
  for(const at of [180000,180004,180008,original.length-8,original.length-4]){
    const damaged=Buffer.from(original);damaged.writeInt32LE(999999,at);
    await expect(attempt(damaged)).rejects.toThrow();
  }
  await expect(attempt(original.subarray(0,-2))).rejects.toThrow();
});

it("binds team-zero duels to authenticated profiles across all five maps",async()=>{
  const players=lobby.players.map((p,i)=>({...p,profile:22+i,name:p.id}));
  const people=players.map(({id,name})=>({id,name}));
  const start=Date.parse(lobby.startedAt);
  let campaign=scheduleMissions("openra","event","host",people,new Date(start));
  for(const [i,uid] of duelMaps.entries()){
    const raw=info.replace(mapId,uid).replaceAll(/Team: [12]/g,"Team: 0").replaceAll("2026-05-02","2026-05-0"+(i+2));
    const report={players,tail:recording(raw).subarray(-102421).toString("base64")};
    const t=start+i*86400000;
    const id="round-"+i;
    const reader=duelReader(report,id,uid,players,t,t+1700000);
    expect(()=>duelReader(report,id,uid,players.map(p=>({...p,profile:p.profile+99})),t,t+1700000)).toThrow();
    campaign=await applyFinal(beginChapter(campaign,id,reader),reader,id);
  }
  expect(campaignSummary(campaign).teams[0].wins).toBe(5);
});

it("reads three OpenHV matches and refuses a recording from another mod",async()=>{
  const players=lobby.players.map((p,i)=>({...p,profile:22+i,name:p.id}));
  const game=replayGame("openhv")!,start=Date.parse(lobby.startedAt);
  let campaign=scheduleMissions("openhv","event","host",players.map(({id,name})=>({id,name})),new Date(start));
  const hv=info.replace("Mod: ra","Mod: hv").replace(openRaBuild.build,game.build).replaceAll(/Team: [12]/g,"Team: 0");
  for(const [i,uid] of duelPlan("openhv")!.maps.entries()){
    const raw=hv.replace(mapId,uid).replaceAll("2026-05-02","2026-05-0"+(i+2));
    const report=(text:string)=>({players,tail:recording(text).subarray(-102421).toString("base64")});
    const t=start+i*86400000,id="round-"+i;
    const read=(text:string,as=game)=>duelReader(report(text),id,uid,players,t,t+1700000,as);
    await expect(read(raw.replace("Mod: hv","Mod: ra")).readFinal(id)).rejects.toThrow();
    await expect(read(raw.replace(game.build,"20240101")).readFinal(id)).rejects.toThrow();
    campaign=await applyFinal(beginChapter(campaign,id,read(raw)),read(raw),id);
  }
  expect(campaignSummary(campaign).teams[0].wins).toBe(3);
  expect(campaignHonors(campaign,players[0].id).at(-1)!.unlocked).toBe(true);
});
