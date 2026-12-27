import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose, { Types } from "mongoose";
import { campaignAnalytics } from "@/lib/admin/campaignAnalytics";
import { GET, POST } from "@/app/api/campaigns/route";
import { PATCH } from "@/app/api/admin/events/campaigns/route";
import { campaignHost, fetchGameHostHealth } from "@/lib/gameHost/client";
import Party from "@/lib/models/Party";
import User from "@/lib/models/User";
import { campaignAvailability, managedCampaigns, startableGames } from "./campaignAvailability.server";
import { coopPlan } from "./campaignCoop";
import { etBuild } from "./campaignMissions";
import { openRaBuild } from "./openraReplay";

const leader = new Types.ObjectId();
const guest = new Types.ObjectId();
let admin = true;
vi.mock("@/lib/db", () => ({ default: async () => {
  if (!mongoose.connection.db) throw Error("Test database disconnected");
} }));
vi.mock("@/lib/requireAdmin", () => ({
  requireAdminSession: async () => admin ? { session: { user: { id: String(leader) } } } : { error: new Response(null, {status: 403}) },
}));
vi.mock("@/lib/friendsAuth", () => ({ getFriendsUserId: async () => String(leader) }));
vi.mock("@/lib/gameHost/client", async original => ({ ...(await original<object>()), fetchGameHostHealth: vi.fn(), campaignHost: vi.fn() }));

let database: MongoMemoryServer;
const et = etBuild.gameSlug;
function health() {
  const builds = [etBuild, openRaBuild, coopPlan("mindustry")!, coopPlan("factorio")!];
  return {
    ok: true, publicIp: "192.0.2.1", campaignRooms: true,
    gameVersions: Object.fromEntries<string>(builds.map(b => [b.gameSlug, b.build])),
    gameStatus: Object.fromEntries(builds.map(b => [b.gameSlug, { installed: true, ready: true }])),
    lastSpawnTest: Object.fromEntries(builds.map(b => [b.gameSlug, { ok: true, version: b.build, at: new Date().toISOString() }])),
  };
}
beforeAll(async () => {
  database = await MongoMemoryServer.create();
  await mongoose.connect(database.getUri("campaign_admin"));
}, 60000);
beforeEach(async () => {
  admin = true;
  vi.stubEnv("PLAYBOUND_CAMPAIGN_ROOMS", "1");
  vi.mocked(fetchGameHostHealth).mockResolvedValue({configured: true, health: health()});
  await mongoose.connection.db!.collection("campaign_settings").deleteMany({});
  // Each test opens what it needs, starting from these two.
  await mongoose.connection.db!.collection<{_id:string;active:boolean}>("campaign_settings").insertMany(
    managedCampaigns.map(({key}) => ({_id: key, active: key === "dead-letter" || key === "northline"})));
  await mongoose.connection.db!.collection("event_campaigns").deleteMany({});
});
afterAll(async () => {
  await mongoose.disconnect();
  await database?.stop();
  vi.unstubAllEnvs();
});

function request(input: object, method = "POST") {
  return new Request("https://playbound.club/api/campaigns", {
    method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(input),
  });
}
const change = (key: string, active: boolean) => PATCH(request({key, active}, "PATCH"));

it("checks room switches, startup tests and the exact build independently", async () => {
  expect(await startableGames()).toEqual([et, "openra"]);
  const host = health();
  vi.mocked(fetchGameHostHealth).mockResolvedValue({configured: true, health: host});
  host.gameVersions.openra = "wrong";
  expect(await startableGames()).toEqual([et]);
  host.lastSpawnTest[et].ok = false;
  expect(await startableGames()).toEqual([]);
  host.campaignRooms = false;
  host.lastSpawnTest[et].ok = true;
  expect(await startableGames()).toEqual([]);
  vi.stubEnv("PLAYBOUND_CAMPAIGN_ROOMS", "0");
  expect((await POST(request({}))).status).toBe(404);
});

it("offers every campaign until an admin turns one off", async () => {
  await mongoose.connection.db!.collection("campaign_settings").deleteMany({});
  expect((await campaignAvailability()).every(row => row.active)).toBe(true);
  expect(await startableGames()).toEqual([et, "openra", "mindustry", "factorio"]);
  await change("series-factorio", false);
  expect(await startableGames()).toEqual([et, "openra", "mindustry"]);
  // The game server decides which routes it can run.
  expect((await campaignAvailability()).find(row => row.key === "coop-erekir")?.issue).toMatch(/game host/);
});

it("gates each co-op campaign independently on its switch, build and startup check", async () => {
  const host = health();
  vi.mocked(fetchGameHostHealth).mockResolvedValue({configured: true, health: host});
  expect(await startableGames()).toEqual([et, "openra"]);
  for (const slug of ["mindustry", "factorio"]) {
    expect((await change("series-"+slug, true)).status).toBe(200);
    expect(await startableGames()).toContain(slug);
  }
  host.gameVersions.mindustry = "unverified";
  expect(await startableGames()).toEqual([et, "openra", "factorio"]);
  host.lastSpawnTest.factorio.ok = false;
  expect(await startableGames()).toEqual([et, "openra"]);
  host.gameVersions.mindustry = coopPlan("mindustry")!.build;
  expect(await startableGames()).toEqual([et, "openra", "mindustry"]);
});

it("keeps VALORANT closed until Riot configuration is complete, even without the game host", async () => {
  vi.mocked(fetchGameHostHealth).mockResolvedValue({configured:false,error:"Offline"});
  const row=async()=>(await campaignAvailability()).find(r=>r.slug==="valorant")!;
  vi.stubEnv("RIOT_VAL_API_KEY","");
  expect((await row()).issue).toMatch(/production API key/);
  await change("series-valorant",true);
  expect(await startableGames()).toEqual([]);
  vi.stubEnv("RIOT_VAL_API_KEY","test");
  vi.stubEnv("RIOT_CLIENT_ID","test");
  vi.stubEnv("RIOT_CLIENT_SECRET","");
  expect((await row()).issue).toMatch(/client credentials/);
  vi.stubEnv("RIOT_CLIENT_SECRET","test");
  vi.stubEnv("VERCEL_ENV","production");
  for(const uri of ["invalid","https://example.com/api/auth/riot","https://playbound.club/api/other"]){
    vi.stubEnv("RIOT_REDIRECT_URI",uri);
    expect(await startableGames()).toEqual([]);
  }
  vi.stubEnv("RIOT_REDIRECT_URI","https://playbound.club/api/auth/riot");
  expect(await startableGames()).toEqual(["valorant"]);
  vi.unstubAllEnvs();
});

it("requires write access, validates settings and rechecks stale clients on create", async () => {
  admin = false;
  expect((await change("northline", false)).status).toBe(403);
  admin = true;
  expect((await change("unregistered", true)).status).toBe(400);
  expect((await PATCH(request({key: "northline", active: "false"}, "PATCH"))).status).toBe(400);
  expect((await change("northline", false)).status).toBe(200);
  expect(await (await GET(new Request("https://playbound.club/api/campaigns"))).json()).toMatchObject({startable:[et]});
  for (const game of ["openra", "mindustry", "factorio", "valorant"]) {
    expect((await POST(request({action:"create",game,days:1}))).status).toBe(409);
  }
  await change("dead-letter", false);
  await change("northline", true);
  expect(await startableGames()).toEqual(["openra"]);
});

it("starts a real party record for each launch game and keeps existing runs accessible after pausing", async () => {
  await User.collection.insertMany([{_id:leader,username:"Leader",email:"leader@example.test"},{_id:guest,username:"Guest",email:"guest@example.test"}]);
  const party = new Types.ObjectId();
  for (const [game,key] of [[et,"dead-letter"],["openra","northline"]]) {
    const _id = game === et ? party : new Types.ObjectId();
    await Party.collection.insertOne({_id,leaderId:leader,gameSlug:game,status:"ready",members:[{userId:guest}]});
    const created = await POST(request({action:"create",game,days:7}));
    expect(await created.json()).toEqual({id:String(_id)});
    await change(key, false);
    const progress = await POST(request({action:"progress",id:String(_id)}));
    expect(await progress.json()).toMatchObject({next:0,complete:false});
    await Party.collection.updateOne({_id},{$set:{status:"disbanded"}});
  }
  const list = await (await GET(new Request("https://playbound.club/api/campaigns"))).json();
  expect(list.enabled).toBe(false);
  expect(list.items).toHaveLength(2);
});

it("lets one player finish a co-op campaign without a party, in one run at a time", async () => {
  await User.collection.updateOne({_id:leader}, {$set:{username:"Leader",email:"leader@example.test"}}, {upsert:true});
  const solo = () => POST(request({action:"solo",game:"mindustry"}));
  const list = async () => (await GET(new Request("https://playbound.club/api/campaigns"))).json();
  await change("series-mindustry", true);
  // An older game host still needs two seats, so the site must not offer this.
  expect((await list()).solo).toEqual([]);
  expect((await solo()).status).toBe(409);
  const host = {...health(), campaignSolo: true};
  vi.mocked(fetchGameHostHealth).mockResolvedValue({configured: true, health: host});
  expect((await list()).solo).toEqual(["mindustry"]);
  expect((await POST(request({action:"solo",game:"openra"}))).status).toBe(409);

  const started = await Promise.all((await Promise.all([solo(), solo(), solo()])).map(r => r.json()));
  expect(new Set(started.map(r => r.id)).size).toBe(1);
  const id = started[0].id as string;
  const runs = mongoose.connection.db!.collection<{_id:string;runner:{ended?:boolean;pollAt:number}}>("event_campaigns");
  expect(await runs.countDocuments()).toBe(1);

  let order: {attempt:string;map:string;seats:unknown[]} | undefined;
  vi.mocked(campaignHost).mockImplementation((async (input: Parameters<typeof campaignHost>[0]) => {
    if (input.action === "start") { order = input; return {host:"192.0.2.1",port:6567}; }
    if (input.action === "progress") return {running:true,report:{build:input.build,map:input.map,attempt:input.attempt,
      seats:input.seats,seconds:1,value:{Fork:5,Maze:10,Fortress:15}[input.map]}};
    return {};
  }) as typeof campaignHost);
  for (let mission = 1; mission <= 3; mission++) {
    expect(await (await solo()).json()).toEqual({id});
    const ready = await (await POST(request({action:"ready",id}))).json();
    expect(ready).toMatchObject({solo:true,available:true});
    expect(ready.seatCode).toMatch(/^[0-9a-f]{12}$/);
    expect(order!.seats).toHaveLength(1);
    await runs.updateOne({_id:id},{$set:{"runner.pollAt":0}});
    expect(await (await POST(request({action:"progress",id}))).json()).toMatchObject({next:mission,complete:mission===3});
  }
  const again = await (await solo()).json();
  expect(again.id).not.toBe(id);
  await mongoose.connection.db!.collection("platformevents").updateOne({_id:new Types.ObjectId(again.id as string)},{$set:{status:"cancelled"}});
  expect((await (await solo()).json()).id).not.toBe(again.id);
});

it("counts runs once, excludes demos, deduplicates humans and separates chapters not yet due", async () => {
  const now = new Date("2026-12-22T12:00:00Z");
  const past = "2026-12-20T12:00:00.000Z";
  const future = "2026-12-27T12:00:00.000Z";
  const evidence = { players: [{id:"a"},{id:"b",bot:false},{id:"c",bot:true}] };
  const first = { name:"First", startsAt:past, evidence };
  const run = { runner:{party:"group"},campaign:{gameSlug:et,source:etBuild.source,next:1,chapters:[first,{name:"Second", startsAt:future}]} };
  await mongoose.connection.db!.collection("event_campaigns").insertMany([
    run, { runner:run.runner, campaign:{...run.campaign,source:"local-demo"} },
    { runner:run.runner, campaign:{...run.campaign,gameSlug:"openra",next:2,chapters:[first,{...first,name:"Second"}]} },
  ]);
  const stats = await campaignAnalytics(null,now);
  expect(stats.players).toBe(2);
  expect(stats.campaigns.find(c => c.slug === et)).toMatchObject({
    groups:1, due:0, finished:0, players:2, chapters:[{due:1,finished:1},{due:0,finished:0}],
  });
  expect(stats.campaigns.find(c => c.slug === "openra")).toMatchObject({groups:1,due:1,finished:1,players:2});
  expect((await campaignAnalytics(now,now)).campaigns).toEqual([]);
});

it("keeps two planets independent of each other and the original Mindustry campaign",async()=>{
  const game="mindustry",route="coop-erekir",other="coop-serpulo";
  const guest=new Types.ObjectId();
  for(const [uid,username] of [[leader,"Captain"],[guest,"Pilot"]] as const)
    await User.collection.updateOne({_id:uid},{$set:{username,email:username+"@example.test"}},{upsert:true});
  expect((await change(route,true)).ok).toBe(true);
  const create=(key?:string)=>POST(request({action:"create",game,route:key}));
  expect((await create(route)).status).toBe(409);
  const host={...health(),campaignRoutes:[other,route]};
  vi.mocked(fetchGameHostHealth).mockResolvedValue({configured:true,health:host});
  const lobby=new Types.ObjectId();
  await Party.collection.insertOne({_id:lobby,leaderId:leader,gameSlug:game,status:"ready",members:[{userId:guest}]});
  expect((await create(other)).status).toBe(409);
  expect((await create()).status).toBe(409);
  expect(await (await create(route)).json()).toEqual({id:String(lobby)});
  const next=await POST(request({action:"next",id:String(lobby)}));
  expect(await next.json()).toMatchObject({fullCrew:true,mode:"coop",canInvite:false});
  expect((await change(other,true)).ok).toBe(true);
  expect((await create(other)).status).toBe(409);
  const stats=await campaignAnalytics(null,new Date(Date.now()+1000));
  expect(stats.campaigns.find(c=>c.slug===route)?.groups).toBe(1);
  expect(stats.campaigns.find(c=>c.slug===other)).toBeUndefined();
});
