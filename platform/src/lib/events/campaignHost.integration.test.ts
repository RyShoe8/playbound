import coOpResults from "../../../game-host/tests/coop-results.json";
import {scores as etScoreboards,replays as openRaFooters} from "../../../game-host/tests/mission-results.json";
import {createServer} from "node:http";
import {mkdtempSync,mkdirSync,realpathSync,rmSync,writeFileSync,existsSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {randomUUID} from "node:crypto";
import mongoose,{mongo} from "mongoose";
import PlatformEvent from "../models/PlatformEvent";
import {planValorant,riotLinks,valorantTick} from "./valorant.server";
import {campaignReportDates} from "./campaignReports.server";
import {sweepMissions} from "./campaignSession";
import {MongoMemoryServer} from "mongodb-memory-server";
import {beforeAll,afterAll,expect,it,vi} from "vitest";
import {campaignHost} from "../gameHost/client";
import {campaignSummary,editStory} from "./campaign";
import {automation,newRunner} from "./campaignAutomation";
import {campaignRepository,type CampaignDocument} from "./campaignRepository";
import {coopStories} from "../../../public/library-owned/coopStories.mjs";
import {etBuild,etMaps,scheduleMissions} from "./campaignMissions";

// Guarantee all writes go to this suite's ephemeral deployment.
vi.mock("@/lib/db",()=>({default:async()=>{if(!mongoose.connection.db)throw Error("Test database disconnected");}}));

// Use the production HTTP client, agent handler, disk readers, worker and
// Mongo compare-and-set. Replay actual ET: Legacy 2.86.2 bot match outputs
// and the installed OpenRA release-20250330 serializer's sample footers.
// The users, auth logs, room processes and session times here are fixtures.
const home=realpathSync(mkdtempSync(join(tmpdir(),"pb-missions-")));
const secret=randomUUID();
let database:MongoMemoryServer,client:mongo.MongoClient;
type Order=Parameters<typeof campaignHost>[0];
const rooms=new Map<string,Order>();
let handle:(o:Order)=>Promise<unknown[]>;
let failStop=false;
const http=createServer(async(req,res)=>{
  if(req.headers.authorization!=="Bearer "+secret||req.url!=="/campaign-rooms"||req.method!=="POST"){
    res.writeHead(403).end();return;
  }
  try {
    let body="";
    for await(const chunk of req)body+=chunk;
    const [status,data]=await handle(JSON.parse(body));
    res.writeHead(Number(status),{"Content-Type":"application/json"}).end(JSON.stringify(data));
  } catch (error){console.error(error);res.writeHead(500).end();}
});
beforeAll(async()=>{
  database=await MongoMemoryServer.create();
  client=await mongo.MongoClient.connect(database.getUri());
  await mongoose.connect(database.getUri("mission_cron"));
  vi.stubEnv("PLAYBOUND_CAMPAIGN_ROOMS","1");
  vi.stubEnv("HOME",home);
  const agent=await import("../../../game-host/campaignRooms.js");
  handle=agent.campaignEndpoint({
    lookup:(key:string)=>rooms.get(key),
    start:({partyId,mission}:{partyId:string;mission:Order})=>{
      if(mission.gameSlug==="openra"||mission.gameSlug===etBuild.gameSlug)
        mkdirSync(join(home,"campaigns",mission.attempt),{recursive:true});
      rooms.set(partyId,mission);
      return {room:mission};
    },
    address:()=>({host:"127.0.0.1",port:27960}),
    stop:(order:Order)=>!failStop&&rooms.delete("campaign-"+order.attempt),
    lock:(_key:string,fn:()=>unknown)=>fn()
  });
  await new Promise<void>(resolve=>http.listen(0,"127.0.0.1",resolve));
  const address=http.address();
  if(!address||typeof address==="string")throw Error("Missing test endpoint");
  vi.stubEnv("GAME_HOST_URL","http://127.0.0.1:"+address.port);
  vi.stubEnv("GAME_HOST_SECRET",secret);
},60000);
afterAll(async()=>{
  http.close();
  await client?.close();
  await mongoose.disconnect();
  await database?.stop();
  vi.unstubAllEnvs();
  rmSync(home,{recursive:true,force:true});
});

function result(order:Order,index:number,when:number,captured:boolean){
  const base=join(home,"campaigns",order.attempt);
  if(order.gameSlug!=="openra"){
    if(captured){
      mkdirSync(join(base,"legacy"));
      writeFileSync(join(base,"legacy","pb-final.txt"),order.attempt+" "+etScoreboards[index]);
      return;
    }
    const scores=order.seats.map((ticket,i)=>[i,i%2===index%2?2:1,ticket?0:1,2,1,3,20].join(" "));
    mkdirSync(join(base,"legacy"));
    writeFileSync(join(base,"legacy","pb-final.txt"),[order.attempt+" "+etMaps[index]+" 1 120",...scores,""].join("\n"));
    return;
  }
  mkdirSync(join(base,"Logs"));
  const auth=order.seats.map((id,i)=>{
    const endpoint=i?"[::1]:12345":"127.0.0.1:12344";
    return [endpoint+" authenticated as Captain (UID "+id+")",
      "Client "+i+": Accepted connection from "+endpoint+".",
      "Client "+i+": Player fingerprint is abc"+i+"."].join("\n");
  });
  writeFileSync(join(base,"Logs","dedicated-server.log"),auth.join("\n"));
  const folder=join(base,"Replays","ra",order.build);
  mkdirSync(folder,{recursive:true});
  if(captured) {
    writeFileSync(join(folder,"match.orarep"),Buffer.concat([Buffer.alloc(130000),Buffer.from(openRaFooters[index],"base64")]));
    return;
  }
  const stamp=(offset:number)=>new Date(when+offset).toISOString().slice(0,19).replace("T"," ").replaceAll(":","-");
  const info=["Root:","\tMod: ra","\tVersion: "+order.build,"\tMapUid: "+order.map,
    "\tStartTimeUtc: "+stamp(0),"\tEndTimeUtc: "+stamp(122000),
    ...[0,1].flatMap(i=>["Player@"+i+":","\tClientIndex: "+i,"\tTeam: 0","\tIsHuman: True",
      "\tIsBot: False","\tFingerprint: abc"+i,"\tOutcome: "+(i?"Lost":"Won"),"\tOutcomeTimestampUtc: "+stamp(120000)])];
  const bytes=Buffer.from(info.join("\n")+"\n");
  function int(n:number){const b=Buffer.alloc(4);b.writeInt32LE(n);return b;}
  writeFileSync(join(folder,"match.orarep"),Buffer.concat([Buffer.alloc(130000),int(-1),int(1),int(bytes.length),bytes,int(bytes.length+4),int(-2)]));
}

it.each(["mindustry","factorio"] as const)("saves every %s engine result across reconnects",async game=>{
  const table=()=>client.db("playbound_missions").collection<CampaignDocument>("event_campaigns");
  const tick=()=>automation(table(),campaignHost).tick;
  const people=[{id:"alpha",name:"Alice"},{id:"bravo",name:"Bob"}];
  const start=Date.parse("2026-05-02T12:00:00Z");
  const campaign=scheduleMissions(game,game,"alpha",people,new Date(start));
  await table().insertOne({_id:game,campaign,runner:newRunner("party")});
  for(const [index,report] of coOpResults[game].entries()){
    const now=start+index*86400000;
    for(const {id,name} of people)await tick()(game,now,{id,ready:true,factoryName:name});
    const order=(await table().findOne({_id:game}))!.runner!.mission!.order;
    const {attempt,seats,map,build}=order;
    expect({map,build}).toEqual({map:report.map,build:report.build});
    expect(rooms.has("campaign-"+attempt)).toBe(true);
    expect((await tick()(game,now+1,{id:"alpha",join:true})).connect?.gameSlug).toBe(game);
    const dir=game==="mindustry"?join(home,"mindustry","pb-campaign-"+attempt):
      join(home,"factorio-servers-rooms","pb-"+attempt.slice(-24));
    const output=game==="factorio"?join(dir,"script-output"):dir;
    mkdirSync(output,{recursive:true});
    writeFileSync(join(dir,"pb-room.json"),JSON.stringify([attempt,map,build,seats]));
    writeFileSync(join(output,"pb-final.json"),JSON.stringify({...report,attempt,seats}));
    await client.close();
    client=await mongo.MongoClient.connect(database.getUri());
    const finish=Math.max(now+(report.seconds+1)*1000,(await table().findOne({_id:game}))!.runner!.pollAt);
    await tick()(game,finish);
    await tick()(game,finish+1000);
    const saved=(await table().findOne({_id:game}))!;
    expect(saved.campaign.next,saved.runner?.message).toBe(index+1);
    expect(saved.campaign.chapters[index].evidence?.objective).toMatchObject({met:true,after:report.value});
    expect(rooms.has("campaign-"+attempt)).toBe(false);
    expect(existsSync(dir)).toBe(false);
  }
  expect((await table().findOne({_id:game}))!.runner?.ended).toBe(true);
});

it.each([["openra",true],[etBuild.gameSlug,true],["openra",false],[etBuild.gameSlug,false]] as const)(
  "resumes five %s matches from disk after disconnect and retries cleanup once (engine fixtures %s)",async (game,captured)=>{
  rooms.clear();
  const collection=()=>client.db("playbound_missions").collection<CampaignDocument>("event_campaigns");
  const tick=()=>automation(collection(),campaignHost).tick;
  const read=()=>collection().findOne({_id:game});
  await collection().deleteOne({_id:game});
  const start=Date.parse("2026-05-02T12:00:00Z");
  const people=[{id:"alpha",name:"Alice"},{id:"bravo",name:"Bob"}];
  const campaign=scheduleMissions(game,game,"alpha",people,new Date(start));
  await collection().insertOne({_id:game,campaign,runner:newRunner("party")});
  for(let index=0;index<5;index++){
    const now=start+index*86400000;
    await Promise.all(people.map(({id},i)=>tick()(game,now,{id,ready:true,profile:i+42})));
    const room=(await read())!.runner!.mission!;
    const order={...room.order,action:"start" as const};
    expect(rooms.size).toBe(1);
    expect((await tick()(game,now+1,{id:"alpha",join:true})).connect?.port).toBe(27960);
    result(order,index,now,captured);
    const snapshot=await campaignHost({...order,action:"progress"});
    expect(snapshot.report).toBeTruthy();
    if(game==="openra")expect(snapshot.report.players).toHaveLength(2);
    // Drop the database connection and all worker state before ingesting.
    await client.close();
    client=await mongo.MongoClient.connect(database.getUri());
    failStop=index===0;
    await tick()(game,now+130000);
    const stored=(await read())!;
    expect(stored.campaign.next,stored.runner?.message).toBe(index+1);
    if(failStop){
      expect(stored.runner?.mission?.stop).toBe(true);
      const edited=editStory(stored.campaign,"alpha",0,"recap","We made it.");
      await campaignRepository(collection()).save(stored.campaign,edited);
      failStop=false;
      await tick()(game,now+165000);
    }
    expect(rooms.size).toBe(0);
    expect(existsSync(join(home,"campaigns",order.attempt))).toBe(false);
    expect((await read())!.campaign.next).toBe(index+1);
  }
  const finished=(await read())!;
  expect(finished.runner).toMatchObject({ended:true,completionPending:true});
  const summary=campaignSummary(finished.campaign);
  expect(summary.chapters[0].recap).toBe("We made it.");
  expect(summary.teams.map(team=>team.wins)).toEqual(game==="openra"?(captured?[0,5]:[5,0]):(captured?[2,3]:[3,2]));
  expect(summary.totals).toHaveLength(2);
  // Simulate a process exit between saving map five and marking the public
  // event complete. No client is online. Repeated cron runs must be harmless.
  const eventId=new mongo.ObjectId();
  const id=String(eventId);
  const pending=mongoose.connection.db!.collection<CampaignDocument>("event_campaigns");
  await pending.insertOne({...finished,_id:id,campaign:{...finished.campaign,eventId:id}});
  await PlatformEvent.collection.insertOne({_id:eventId,eventType:"campaign",status:"live",title:"Fixture"});
  await sweepMissions();
  const event=await PlatformEvent.findById(id).lean();
  expect(event?.status).toBe("completed");
  expect(event?.endsAt).toBeInstanceOf(Date);
  const saved=await pending.findOne({_id:id});
  expect(saved?.runner?.completionPending).toBeUndefined();
  expect(saved?.campaign.next).toBe(5);
  await sweepMissions();
  expect((await PlatformEvent.findById(id).lean())?.endsAt).toEqual(event?.endsAt);
});
it("scores three VALORANT custom games, tolerates concurrent check-ins and stops on unlink", async()=>{
  const t=Date.now()-2*86400000-360000;
  const id=String(new mongo.ObjectId());
  const table=mongoose.connection.db!.collection<CampaignDocument>("event_campaigns");
  const users=Array.from({length:10},(_,i)=>({id:"user-"+i,name:"Agent "+i}));
  const c=planValorant(id,users[0].id,users,new Date(t),1);
  const links=await riotLinks();
  const identities=users.map((u,i)=>({_id:u.id,puuid:"authenticated-"+i,linkedAt:new Date(t-3600)}));
  let matchId=randomUUID(),chapter=0,started=t;
  const prev=rooms.size;
  const runner={...newRunner(id),valorant:{region:"na"}};
  await table.insertOne({_id:id,campaign:c,runner});
  async function step(at:number,actor?:{id:string;ready:boolean}){
    const doc=(await table.findOne({_id:id}))!;
    return valorantTick(table,doc.campaign,doc.runner!,at,actor);
  }
  const fetchMock=vi.fn(async(url:string)=>{
    expect(url.startsWith("https://na.api.riotgames.com/val/match/v1/")).toBe(true);
    if(url.includes("matchlists"))return Response.json({history:[{matchId,gameStartTimeMillis:started+1000}]});
    expect(url.endsWith("/matches/"+matchId)).toBe(true);
    return Response.json({matchInfo:{gameVersion:"10.05",matchId,mapId:c.chapters[chapter].mapId,gameStartMillis:started+1000,gameLengthMillis:70000,
      isCompleted:true,provisioningFlowId:"CustomGame",gameMode:"/Game/GameModes/Bomb/BombGameMode.BombGameMode_C",isRanked:false},
      teams:[{teamId:"Red",won:chapter===1},{teamId:"Blue",won:chapter!==1}],
      players:c.players.map((p,i)=>({puuid:identities[i].puuid,teamId:p.team,stats:{kills:i,deaths:3}}))});
  });
  const keys=["RIOT_CLIENT_ID","RIOT_CLIENT_SECRET","RIOT_REDIRECT_URI","RIOT_VAL_API_KEY"];
  const saved=keys.map(k=>process.env[k]);
  try{
    for(const k of keys)process.env[k]=k==="RIOT_REDIRECT_URI"?"https://playbound.club/api/auth/riot":"test";
    vi.stubGlobal("fetch",fetchMock);
    await links.insertMany(identities.slice(1));
    await expect(step(t,{id:users[0].id,ready:true})).rejects.toThrow("links required");
    await links.insertOne(identities[0]);
    const views=await Promise.all(users.map(u=>step(t,{id:u.id,ready:true})));
    expect(views.filter(v=>v.view?.available)).toHaveLength(1);
    expect(views.map(v=>v.view!.arrived.length).sort((a,b)=>a-b)).toEqual([1,2,3,4,5,6,7,8,9,10]);
    expect(fetchMock).not.toHaveBeenCalled();
    await step(t+80000);
    await step(t+90000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(rooms.size).toBe(prev);
    const after=(await table.findOne({_id:id}))!;
    expect(after.campaign.next).toBe(1);
    expect(after.campaign.chapters[0].evidence?.winner).toBe("Blue");
    expect(JSON.stringify(after)).not.toContain("authenticated-");
    expect((await campaignReportDates())["valorant|official|10.05|series-valorant-v1|series-valorant|1"]).toBeTruthy();
    for(const u of users)await step(t+86400000,{id:u.id,ready:true});
    await links.deleteOne({_id:users[0].id});
    await step(t+86500000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect((await table.findOne({_id:id}))!.campaign.next).toBe(1);

    await links.insertOne({...identities[0],linkedAt:new Date(t+86510000)});
    for(chapter=1;chapter<=2;chapter++){
      started=t+chapter*86400000+120000;
      matchId=randomUUID();
      for(const u of users)await step(started,{id:u.id,ready:true});
      const result=await step(started+90000);
      expect(result.done).toBe(chapter===2);
    }
    const saved=(await table.findOne({_id:id}))!;
    expect(saved.campaign.next).toBe(3);
    expect(saved.campaign.chapters.map(ch=>ch.evidence?.winner)).toEqual(["Blue","Red","Blue"]);
    expect(campaignSummary(saved.campaign).standing).toBe("Blue won the campaign.");
    expect(saved.runner?.completionPending).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(6);
    expect(rooms.size).toBe(prev);
  }finally{
    vi.unstubAllGlobals();
    keys.forEach((k,i)=>{if(saved[i]===undefined)delete process.env[k];else process.env[k]=saved[i];});
  }
});

it.each(coopStories)(
  "retains $key across retries, room cleanup and reconnects",async({slug:game,key:route,seats:count})=>{
    const table=()=>client.db("playbound_missions").collection<CampaignDocument>("event_campaigns");
    const tick=()=>automation(table(),campaignHost).tick;
    const people=Array.from({length:count},(_,i)=>({id:"player"+i,name:"Player "+i}));
    const start=Date.parse("2026-05-02T12:00:00Z");
    const campaign=scheduleMissions(game,route,people[0].id,people,new Date(start),1,route);
    await table().insertOne({_id:route,campaign,runner:newRunner("party")});
    for(const [i,stage] of [0,0,1,2].entries()){
      const now=start+i*86400000;
      for(const {id} of people.slice(0,-1)){
        const {view}=await tick()(route,now,{id,ready:true,go:true,alone:true});
        expect(view).toMatchObject({route,fullCrew:true,available:false});
      }
      expect((await table().findOne({_id:route}))!.runner?.mission).toBeUndefined();
      await tick()(route,now,{id:people[count-1].id,ready:true});
      const order=(await table().findOne({_id:route}))!.runner!.mission!.order;
      const {attempt,seats,map,build}=order;
      expect(order).toMatchObject({route,stage});
      for(const [index,{id}] of people.entries()){
        const {connect,view}=await tick()(route,now+1,{id,join:true});
        if(game==="mindustry")expect(view).toMatchObject({roomAddress:"127.0.0.1:27960",seatCode:seats[index]});
        else expect(view).not.toHaveProperty("roomAddress");
        expect(connect).toMatchObject({route,stage,ticket:seats[index],editionSlug:campaign.editionSlug});
      }
      const dir=game==="mindustry"?join(home,"mindustry","pb-campaign-"+attempt):join(home,"campaigns",attempt);
      mkdirSync(dir,{recursive:true});
      writeFileSync(join(dir,"pb-room.json"),JSON.stringify({attempt,route,stage,map,seats,build}));
      writeFileSync(join(dir,"pb-final.json"),JSON.stringify({...order,seconds:45,value:i===0?0:1,stats:people.map((_,i)=>i?[0,6,3]:[5,1,3])}));
      await client.close();
      client=await mongo.MongoClient.connect(database.getUri());
      await tick()(route,now+67000);
      const saved=(await table().findOne({_id:route}))!;
      expect(saved.campaign.next,saved.runner?.message).toBe(i);
      expect(existsSync(dir)).toBe(false);
      expect(rooms.has("campaign-"+attempt)).toBe(false);
    }
    const saved=(await table().findOne({_id:route}))!;
    expect(saved.runner?.ended).toBe(true);
    expect(campaignSummary(saved.campaign).totals[0].campaignStats).toEqual([15,3,9]);
});
