import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose, {Types} from "mongoose";
import Party from "@/lib/models/Party";
import User from "@/lib/models/User";
import { POST,GET } from "@/app/api/campaigns/route";
import { campaignAvailability,setCampaignActive } from "./campaignAvailability.server";
import { campaignReportDates } from "./campaignReports.server";
import { createParty } from "@/lib/playTogether/party";
import { partyTrial,previewCards,visibleCampaigns } from "../../../public/library-owned/campaignSamples.mjs";
import { isTrial,trialCards,trialEnding } from "../../../public/library-owned/campaignTrials.mjs";
import { campaignReady, campaignClosed } from "../../../public/library-owned/campaignBrowse.mjs";
import { previewCampaign } from "./campaignPreview";
import { campaignAssets } from "./campaignAssets";
import { readFileSync } from "node:fs";

const lead=new Types.ObjectId(), friend=new Types.ObjectId(), party=new Types.ObjectId();
const key="series-minecraft";
let user:string|null=String(lead);
let editionAvailable=true;
vi.mock("@/lib/db",()=>({default:async()=>{if(!mongoose.connection.db)throw Error("Use the test DB");}}));
vi.mock("@/lib/friendsAuth",()=>({getFriendsUserId:async()=>user}));
vi.mock("@/lib/catalog",async original=>({...await original<object>(),getGame:async(slug:string)=>({slug})}));
vi.mock("@/lib/editions",async original=>({...await original<object>(),getEditionBySlug:async()=>editionAvailable?{visibility:"public",status:"active"}:undefined}));
vi.mock("@/lib/playTogether/party",async original=>({...await original<object>(),createParty:vi.fn(async()=>({party:{id:String(party)},status:201}))}));
vi.mock("@/lib/gameHost/client",async original=>({...await original<object>(),fetchGameHostHealth:async()=>({configured:false})}));
let db:MongoMemoryServer;
beforeAll(async()=>{
  db=await MongoMemoryServer.create();
  await mongoose.connect(db.getUri("test_campaign_trials"));
},60000);
beforeEach(async()=>{
  user=String(lead);editionAvailable=true;
  vi.stubEnv("PLAYBOUND_CAMPAIGN_ROOMS","1");
  for(const name of ["campaign_settings","campaign_playtests"])await mongoose.connection.db!.collection(name).deleteMany({});
  await Party.collection.deleteMany({});
  await User.collection.deleteMany({});
  await User.collection.insertMany([
    {_id:lead,role:"admin",username:"Captain",email:"admin@example.test"},
    {_id:friend,role:"user",tester:true,username:"Crew",email:"crew@example.test"}
  ]);
  vi.clearAllMocks();
});
afterAll(async()=>{vi.unstubAllEnvs();await mongoose.disconnect();await db?.stop();});
async function action(operation:string,fields:Record<string,unknown>={}){
  return POST(new Request("https://playbound.club/api/campaigns",{method:"POST",
    headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"playtest",operation,key,partyId:String(party),...fields})}));
}
async function lobby(editionSlug="java"){
  await Party.collection.insertOne({_id:party,gameSlug:"minecraft",editionSlug,status:"forming",leaderId:lead,members:[{userId:friend}]});
}

it("keeps party playtests separate from managed servers and disables only the selected game",async()=>{
  const trials=previewCards.filter(isTrial);
  expect(trials).toHaveLength(11);
  const rows=(await campaignAvailability()).filter(s=>s.trial);
  expect(rows.map(r=>r.key)).toEqual(trials.map(c=>c.key));
  expect(rows.every(s=>s.active&&!s.issue)).toBe(true);
  await setCampaignActive(key,false,"admin");
  const rooms=await (await GET(new Request("https://playbound.club/api/campaigns"))).json();
  for(const card of trials){
    expect(rooms.startable).not.toContain(card.slug);
    expect(rooms.routes).not.toContain(card.key);
    expect(campaignReady(card,rooms)).toBe(card.key!==key);
    expect(campaignClosed(card,rooms)).toBe(card.key===key);
  }
  user=null;
  const guest=await (await GET(new Request("https://playbound.club/api/campaigns"))).json();
  expect(guest.trials).toEqual([]);
  expect(rooms.testing).toBe(true);
  expect(guest.items).toBeUndefined();
  user=String(lead);
  expect((await action("party")).status).toBe(409);
  expect(createParty).not.toHaveBeenCalled();
});

it("isolates testing across browsing, direct requests, launcher and role removal",async()=>{
  const at=(path="")=>GET(new Request("https://playbound.club/api/campaigns"+path));
  const trial="?preview="+key;
  user=null;
  expect(visibleCampaigns().some(isTrial)).toBe(false);
  expect((await at(trial)).status).toBe(404);
  expect((await at("?preview=dead-letter")).status).toBe(200);
  user=String(friend);
  const info=await (await at()).json();
  expect(info.testing).toBe(true);
  expect(info.trials).toHaveLength(11);
  expect(visibleCampaigns(info.testing).filter(isTrial)).toHaveLength(11);
  for(const card of previewCards.filter(isTrial))
    expect((await at("?preview="+card.key)).status).toBe(200);
  await User.collection.updateOne({_id:friend},{$set:{tester:false}});
  expect((await at(trial)).status).toBe(404);
  expect(await (await at()).json()).toMatchObject({testing:false,trials:[]});
  for(const operation of ["party","begin","status","again","result"])
    expect((await action(operation)).status).toBe(403);
  expect(createParty).not.toHaveBeenCalled();
  expect(await mongoose.connection.db!.collection("campaign_playtests").countDocuments()).toBe(0);
});

it.each(previewCards.filter(isTrial))("completes all three stages of $game only in campaign testing",async card=>{
  await Party.collection.insertOne({_id:party,gameSlug:card.slug,editionSlug:card.edition??"official",
    status:"forming",leaderId:lead,members:[{userId:friend}]});
  const begin=await action("begin",{key:card.key});
  expect(begin.status).toBe(200);
  let data=await begin.json();
  for(let i=0;i<3;i++){
    const result={key:card.key,revision:data.run.revision,winner:0};
    const response=await action("result",result);
    expect(response.status).toBe(200);
    data=await response.json();
    expect(data.run.results).toHaveLength(i+1);
    const ending=trialEnding(card.slug,data.run.results.map(String),id=>data.choices[Number(id)]);
    if(i<2)expect(ending).toBeUndefined();
    else expect(ending).toContain(card.versus ? data.choices[0]+" wins" : "3 of 3 cleared");
    expect((await action("result",result)).status).toBe(409);
  }
  expect(await mongoose.connection.db!.collection("event_campaigns").countDocuments()).toBe(0);
  expect(Object.keys(await campaignReportDates())).toHaveLength(0);
});

it("keeps the campaign roster limit when creating a party",async()=>{
  expect((await action("party",{key:"series-dayz"})).status).toBe(200);
  expect(createParty).toHaveBeenCalledWith(expect.objectContaining({maxSize:12,gameSlug:"dayz"}));
});

it("preserves the edition and refuses unlisted, wrong and unrelated games",async()=>{
  user=null;
  expect((await action("party")).status).toBe(401);
  user=String(lead);
  expect((await action("status",{key:"dead-letter"})).status).toBe(404);
  editionAvailable=false;
  expect((await action("party")).status).toBe(404);
  editionAvailable=true;
  expect(await (await action("party")).json()).toEqual({partyId:String(party)});
  expect(createParty).toHaveBeenCalledWith(expect.objectContaining({editionSlug:"java",gameSlug:"minecraft",visibility:"friends"}));
  const created=vi.mocked(createParty).mock.calls[0][0];
  expect(partyTrial(created)?.key).toBe(key);
  expect(partyTrial({...created,editionSlug:"bedrock"})).toBeNull();
  expect(partyTrial({...created,status:"ended"})).toBeNull();
  await lobby("bedrock");
  expect((await action("begin")).status).toBe(409);
  expect(createParty).toHaveBeenCalledTimes(1);
});

it("resumes with the same group after a pause and never credits tests as verified matches",async()=>{
  await lobby();
  user=String(friend);
  expect((await action("begin")).status).toBe(403);
  user=String(lead);
  const begin=await (await action("begin")).json();
  expect(begin.run.results).toEqual([]);
  await setCampaignActive(key,false,"admin");
  const first={revision:begin.run.revision,winner:0};
  user=String(friend);
  expect((await action("result",first)).status).toBe(403);
  user=String(lead);
  expect((await action("result",{...first,winner:1})).status).toBe(400);
  expect((await action("result",{...first,partyId:String(friend)})).status).toBe(409);
  const pair=await Promise.all([action("result",first),action("result",first)]);
  expect(pair.map(r=>r.status).sort()).toEqual([200,409]);
  const status=async()=> (await (await action("status")).json()).run;
  const score=async(winner:number)=>action("result",{revision:(await status()).revision,winner});
  await score(-1);
  await score(0);
  await score(0);
  const finished=await status();
  expect(finished).toMatchObject({results:[0,0,0],retries:[0,1,0]});
  expect((await score(0)).status).toBe(409);
  expect((await action("again",{revision:finished.revision})).status).toBe(409);
  await Party.collection.updateOne({_id:party},{$set:{members:[{userId:new Types.ObjectId()}]}});
  expect(await status()).toBeNull();
  await Party.collection.updateOne({_id:party},{$set:{members:[{userId:friend}]}});
  expect(await status()).toEqual(finished);
  expect(await mongoose.connection.db!.collection("event_campaigns").countDocuments()).toBe(0);
  expect(Object.keys(await campaignReportDates())).toHaveLength(0);
  const record=await mongoose.connection.db!.collection("campaign_playtests").findOne({});
  expect(JSON.stringify(record)).not.toContain(String(friend));
});

it.each(trialCards)("checks the media and every example total for $game",card=>{
  const preview=previewCampaign(card.key)!;
  const {assets,fields}=campaignAssets(card,preview);
  expect(Object.values(fields).every(Boolean)).toBe(true);
  for(const file of Object.values(assets))expect(readFileSync("public"+file).length).toBeGreaterThan(1000);
  const boards=preview.stats;
  for(const [i,row] of boards.total.rows.entries())for(const col of [1,2])
    expect(row[col]).toBe(boards.missions.reduce((n,b)=>n+Number(b.rows[i][col]),0));
});
