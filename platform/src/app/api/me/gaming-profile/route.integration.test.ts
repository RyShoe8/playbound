import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { GET, POST } from "./route";
import OwnedStoreLibrary from "@/lib/models/OwnedStoreLibrary";
import { ownedSources } from "@/lib/library/ownedSources";
import { readSharedProfile } from "@/lib/gameActivity/sharedProfile";

const auth = vi.hoisted(() => ({ id: null as string | null }));
vi.mock("@/lib/friendsAuth", () => ({ getFriendsUserId: () => auth.id }));
vi.mock("@/lib/db", () => ({ default: async () => mongoose }));
vi.mock("@/lib/catalog", () => ({ listGames: async () => [] }));
vi.mock("@/lib/discussion/rateLimit", () => ({ checkRateLimit: async () => ({ ok: true }) }));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));

const url = "http://localhost:3216/api/me/gaming-profile";
const submit = (input: unknown, headers: Record<string,string> = {}) => POST(new Request(url, {
  method: "POST", body: JSON.stringify(input), headers: { "content-type": "application/json", ...headers },
}));
let server: MongoMemoryServer;
beforeAll(async () => {
  server = await MongoMemoryServer.create();
  await mongoose.connect(server.getUri());
}, 120000);
afterEach(() => {
  auth.id = null;
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
afterAll(async () => {
  await mongoose.disconnect();
  await server?.stop();
});

it("protects the account and saves browser preferences through a rewritten origin", async () => {
  const change = { action: "sharing", sharing: "friends" };
  expect((await GET(new Request(url))).status).toBe(401);
  expect((await submit(change)).status).toBe(401);
  auth.id = new mongoose.Types.ObjectId().toString();
  const headers = { origin: "http://127.0.0.1:3216" };
  expect((await submit(change, headers)).status).toBe(403);
  expect((await submit(change, { ...headers, "sec-fetch-site": "cross-site" })).status).toBe(403);
  expect((await submit(change, { ...headers, "sec-fetch-site": "same-origin" })).status).toBe(200);
  const read = await GET(new Request(url));
  expect(read.headers.get("Cache-Control")).toContain("no-store");
  expect(await read.json()).toMatchObject({ sharing:"friends", steam:null, imports:[] });
  auth.id = new mongoose.Types.ObjectId().toString();
  expect(await (await GET(new Request(url))).json()).toMatchObject({ sharing:"public" });
  for (const sharing of ["private","public"]) {
    expect((await submit({action:"sharing",sharing})).status).toBe(200);
    expect(await (await GET(new Request(url))).json()).toMatchObject({sharing});
  }
  expect((await submit({action:"sharing",sharing:"all"})).status).toBe(400);
});

it("shares summaries by audience without disclosing linked accounts, raw imports or session details", async () => {
  const userId = auth.id = String(new mongoose.Types.ObjectId());
  const steamId = "76561190000000001";
  const steam = {steamId,updated:100,minutes:352391,games:5,played:1,recent:12,
    top:[{id:456,title:"Fixture",minutes:352391,secret:"private-field"}]};
  const row = await OwnedStoreLibrary.create({userId,source:"steam-linked",steamId,steam,achievements:true,
    games:[{title:"Private library",id:"789",store:"Steam"}],revision:1});
  const connectionId = String(row._id);
  await mongoose.connection.collection<{_id:string;[key:string]:unknown}>("storeawardcache").insertOne({
    _id:connectionId+":1:456",connectionId,revision:1,userId,appId:"456",
    awards:[{earned:true,name:"Private name",time:100},{earned:false,name:"Secret"}],
  });
  await OwnedStoreLibrary.create({userId,source:"galaxy-linked",achievements:true,accountRef:"Private account",
    progressSummary:{games:[{store:"GOG",id:"gog:98",title:"Galaxy game",earned:4,total:7}]}});
  await mongoose.connection.collection<{_id:string;[key:string]:unknown}>("retroachievementprofiles").insertOne({
    _id:userId,user:"Private name",games:[{Title:"Retro",ConsoleName:"SNES",NumAwarded:3,MaxPossible:6}],
  });
  const id="50a91c5d-e64c-4c45-b251-93f06b9381ba";
  expect((await submit({action:"importAchievements",source:"successstory",games:[
    {id,store:"Epic",title:"Example",earned:["Private name"],locked:["Secret"]},
  ]})).status).toBe(200);
  const external = vi.fn();
  vi.stubGlobal("fetch",external);
  const guest=await readSharedProfile(userId,"none");
  expect(guest?.steam).toEqual({minutes:352391,games:5,played:1,recent:12,top:[{id:456,title:"Fixture",minutes:352391}]});
  expect(guest?.achievements).toEqual(expect.arrayContaining([
    {store:"Steam",earned:1,count:1,top:[{title:"Fixture",earned:1,total:2}]},
    {store:"GOG",earned:4,count:1,top:[{title:"Galaxy game",earned:4,total:7}]},
    {store:"Epic Games",earned:1,count:1,top:[{title:"Example",earned:1,total:2}]},
    {store:"RetroAchievements",earned:3,count:1,top:[{title:"Retro (SNES)",earned:3,total:6}]},
  ]));
  for(const secret of [steamId,userId,connectionId,id,"gog:98","Private","Secret","private-field","updated","accounts","locked"])
    expect(JSON.stringify(guest)).not.toContain(secret);
  expect(external).not.toHaveBeenCalled();
  expect(await readSharedProfile(userId,"blocked")).toBeNull();
  expect(await readSharedProfile(userId,"none",{appearOffline:true})).toBeNull();
  await submit({action:"sharing",sharing:"friends"});
  expect(await readSharedProfile(userId,"none")).toBeNull();
  expect(await readSharedProfile(userId,"incoming_request")).toBeNull();
  expect(await readSharedProfile(userId,"friends")).toEqual(guest);
  await submit({action:"sharing",sharing:"private"});
  expect(await readSharedProfile(userId,"friends")).toBeNull();
  await submit({action:"sharing",sharing:"public"});
  await OwnedStoreLibrary.updateOne({_id:row._id},{$set:{revision:2}});
  expect((await readSharedProfile(userId,"none"))?.achievements.some(a=>a.store==="Steam")).toBe(false);
  await OwnedStoreLibrary.updateOne({_id:row._id},{$set:{libraryOff:true}});
  expect((await readSharedProfile(userId,"none"))?.steam).toBeNull();
});

it("imports a public Steam summary, preserves it on failed refresh and disconnects without removing owned games", async () => {
  auth.id = new mongoose.Types.ObjectId().toString();
  const _id = auth.id;
  await OwnedStoreLibrary.create(["pc", "laptop"].map(source => ({
    source, userId:_id, games:[{ store:"steam", id:"456", title:"Fixture" }]
  })));
  const steamId = "76561190000000001";
  vi.stubEnv("STEAM_WEB_API_KEY","fixture");
  const mock = vi.fn()
    .mockResolvedValueOnce(Response.json({response:{steamid:steamId}}))
    .mockResolvedValueOnce(Response.json({response:{games:[{appid:456, name:"Fixture", playtime_forever:125}]}}))
    .mockResolvedValueOnce(Response.json({response:{}}));
  vi.stubGlobal("fetch", mock);
  expect((await submit({action:"steam",profile:"https://invalid.example/id/other"})).status).toBe(400);
  expect(mock).not.toHaveBeenCalled();
  const saved = await submit({action:"steam",profile:"steamcommunity.com/id/fixture"});
  expect(await saved.json()).toMatchObject({steam:{steamId,minutes:125,games:1}});
  expect(mock.mock.calls[1][0].searchParams.get("steamid")).toBe(steamId);
  const snapshot=await ownedSources(_id);
  expect(snapshot.libraries.find(row=>row.source==="steam")?.games).toEqual([{store:"Steam",id:"456",title:"Fixture"}]);
  expect(mock).toHaveBeenCalledTimes(2);
  expect((await submit({action:"refreshSteam"})).status).toBe(422);
  mock.mockResolvedValueOnce(new Response("",{status:503}));
  expect((await submit({action:"refreshSteam"})).status).toBe(502);
  expect(await OwnedStoreLibrary.findOne({userId:_id,steamId}).lean()).toMatchObject({steam:{minutes:125}});
  expect((await submit({action:"disconnectSteam"})).status).toBe(200);
  expect((await ownedSources(_id)).libraries.map(row=>row.source).sort()).toEqual(["laptop","pc"]);
  expect(await (await GET(new Request(url))).json()).toMatchObject({
    steam:null, imports:[{store:"steam",count:1}], stats:{total:0,medals:[]},
  });
});

it("keeps detailed cross-store unlocks private, replaces atomically and never grants medals", async () => {
  const {platformGamesForTitle}=await import("@/lib/gameActivity/readProfile");
  const id=auth.id=String(new mongoose.Types.ObjectId());
  const games=["GOG Galaxy","Epic Games Store","Microsoft Store","Origin","Battle.net","PlayStation"].map(store=>({
    id:crypto.randomUUID(),store,title:"Test",earned:["First"],locked:["Next","Hidden achievement"],
  }));
  const change={action:"importAchievements",source:"successstory",games};
  const saved=await submit(change);
  expect(saved.status).toBe(200);
  const {platformSummary}=await saved.json();
  expect(platformSummary.games.map((g:{store:string})=>g.store)).toEqual(["GOG","Epic Games","Xbox","EA","Battle.net","PlayStation"]);
  expect(platformSummary.games[0]).toMatchObject({earned:1,total:3});
  const read={action:"platformGame",id:games[0].id};
  expect((await submit({...change,games:[games[0],games[0]]})).status).toBe(400);
  expect((await submit({...change,games:[{...games[0],token:"private"}]})).status).toBe(400);
  expect((await submit(change,{"content-length":"4000001"})).status).toBe(413);
  expect(await (await submit(read)).json()).toMatchObject({game:{earned:["First"],locked:["Next","Hidden achievement"]}});
  expect(await platformGamesForTitle(id,"Test")).toHaveLength(6);
  expect(await platformGamesForTitle(id,"Tests")).toEqual([]);
  expect(await (await GET(new Request(url))).json()).toMatchObject({stats:{medals:[]},platformSummary});
  auth.id=String(new mongoose.Types.ObjectId());
  expect((await submit(read)).status).toBe(404);
  expect(await platformGamesForTitle(auth.id,"Test")).toEqual([]);
  auth.id=id;
  await submit({...change,games:[games[0],{...games[0],id:crypto.randomUUID()}]});
  const unambiguous=await platformGamesForTitle(id,"Test");
  expect(unambiguous).toHaveLength(5);
  expect(unambiguous.some(g=>g.store==="GOG")).toBe(false);
  await submit({action:"clearAchievements"});
  expect((await submit(read)).status).toBe(404);
  expect(await (await GET(new Request(url))).json()).toMatchObject({platformSummary:null});
});

it("joins Heroic GOG caches by product ID locally and preserves other stores",async()=>{
  const {heroicGogProgress}=await import("../../../../../public/library-owned/gamingProfile.mjs");
  auth.id=String(new mongoose.Types.ObjectId());
  const epic={store:"Epic",id:crypto.randomUUID(),title:"Castle",earned:["Joined"],locked:[]};
  await submit({action:"importAchievements",source:"successstory",games:[epic]});
  const progress=heroicGogProgress({games:[{app_name:"123",title:"Tower",extra:"private"}]},{
    "123":{locale:"en-US",achievements:[
      {id:1,name:"Hidden text",date_unlocked:null,visible:false},
      {id:2,name:"Reached",date_unlocked:"2024-01-01T00:00:00Z",image_url_locked:"private"},
      {id:2,name:"Duplicate",date_unlocked:null},
    ]},
    "555":[{id:1,name:"Unknown",date_unlocked:null}],
  });
  expect(progress.games).toEqual([{store:"GOG",title:"Tower",id:"gog:123",earned:["Reached"],locked:["Hidden achievement"]}]);
  for(let i=0;i<2;i++){
    const result=await submit({action:"importAchievements",...progress});
    expect((await result.json()).platformSummary.games).toHaveLength(2);
  }
  expect((await submit({action:"platformGame",id:epic.id})).status).toBe(200);
  expect((await submit({action:"platformGame",id:"gog:123"})).status).toBe(200);
});

it("saves unplayed titles and titles beyond the profile ranking without exposing the private library",async()=>{
  auth.id=new mongoose.Types.ObjectId().toString();
  const profile="76561190000000002";
  const games=Array.from({length:61},(_,i)=>({appid:i+1,name:"Game "+i,playtime_forever:i}));
  vi.stubEnv("STEAM_WEB_API_KEY","fixture");
  vi.stubGlobal("fetch",vi.fn().mockResolvedValueOnce(Response.json({response:{games}})));
  const response=await (await submit({action:"steam",profile})).json();
  expect(response.steam.top).toHaveLength(50);
  expect(response).not.toHaveProperty("steamLibrary");
  const snapshot=await ownedSources(auth.id);
  expect(snapshot.libraries[0].games).toHaveLength(61);
  expect(snapshot.libraries[0].games[0]).toEqual({store:"Steam",id:"1",title:"Game 0"});
  expect((await (await GET(new Request(url))).json()).imports).toEqual([{store:"steam",count:61}]);
});

it("shows connected Galaxy achievements privately to the matching user on their profile and game page",async()=>{
  const {platformGamesForTitle}=await import("@/lib/gameActivity/readProfile");
  const userId=auth.id=String(new mongoose.Types.ObjectId());
  const progress=[{id:"gog:44",store:"GOG",title:"Fixture",earned:["Solo"],locked:["Something"]}];
  const row=await OwnedStoreLibrary.create({userId,source:"galaxy-test",games:[],achievements:true,progress});
  const body={action:"platformGame",id:"gog:44",connectionId:String(row._id)};
  expect((await (await submit(body)).json()).game).toEqual(progress[0]);
  expect(await platformGamesForTitle(userId,"Fixture")).toEqual(progress);
  auth.id=String(new mongoose.Types.ObjectId());
  expect((await submit(body)).status).toBe(404);
  expect(await platformGamesForTitle(auth.id,"Fixture")).toEqual([]);
});
