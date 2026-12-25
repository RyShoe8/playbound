import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import OwnedStoreLibrary from "@/lib/models/OwnedStoreLibrary";
import { GET, POST } from "./route";

const accounts = [new mongoose.Types.ObjectId(),new mongoose.Types.ObjectId()];
vi.mock("@/lib/db", () => ({default: async () => {}}));
vi.mock("@/lib/auth", () => ({authOptions:{}}));
vi.mock("next-auth/next", () => ({getServerSession:async () => null}));
vi.mock("@/lib/library", () => ({userFromLauncherBearer:async (req:Request) => {
  const index = ["Bearer first","Bearer second"].indexOf(req.headers.get("authorization") || "");
  return index < 0 ? null : {_id:accounts[index]};
}}));
let mongo:MongoMemoryServer;
beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await OwnedStoreLibrary.init();
},120000);
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});
afterAll(async () => { await mongoose.disconnect(); await mongo?.stop(); });
const request = (account:string, body?:unknown) => new Request("http://localhost/api/library/owned", {
  method:body ? "POST" : "GET",headers:{authorization:"Bearer "+account,"content-type":"application/json"},
  body:body ? JSON.stringify(body) : undefined,
});
it("stores multiple providers privately, replaces one import, and removes only that source",async () => {
  const row = {title:"Fixture",store:"EA",id:"123",coverUrl:"https://images.gog.com/example.jpg"};
  const body = {source:"playnite",games:[row,row,{...row,store:"Xbox"}]};
  expect((await POST(request("none",body))).status).toBe(401);
  expect(await (await POST(request("first",body))).json()).toEqual({count:2});
  await POST(request("second",body));
  await POST(request("first",{source:"file",games:[{...row,coverUrl:"https://untrusted.invalid/cover.png"}]}));
  await POST(request("first",{source:"playnite",games:[row]}));
  const get = async (account:string) => (await (await GET(request(account))).json()).libraries;
  const libraries = await get("first");
  expect(libraries).toHaveLength(2);
  expect(libraries.find((r:{source:string})=>r.source==="file").games[0]).not.toHaveProperty("coverUrl");
  expect(libraries.find((r:{source:string})=>r.source==="playnite").games[0].coverUrl).toBe(row.coverUrl);
  expect((await get("first")).find((r:{source:string})=>r.source==="playnite").games).toHaveLength(1);
  expect((await POST(request("first",{remove:"playnite"}))).status).toBe(200);
  expect((await get("first")).map((r:{source:string})=>r.source)).toEqual(["file"]);
  expect((await get("second"))[0].games).toHaveLength(2);
  expect((await POST(request("first",{source:"file",games:[{...row,launch:"evil"}]}))).status).toBe(400);
});

it("backfills a previously linked profile privately and keeps the last complete snapshot on failure", async()=>{
  const table=mongoose.connection.collection<{_id:string;steam:object;steamSyncAfter?:number}>("gamingprofiles");
  const _id=String(accounts[0]);
  await table.insertOne({_id,steam:{steamId:"76561190000000003",updated:1000,games:2,top:[]}});
  vi.stubEnv("STEAM_WEB_API_KEY","fixture");
  const remote=vi.fn().mockResolvedValueOnce(Response.json({response:{games:[
    {appid:45,name:"Not played",playtime_forever:0},{appid:46,name:"Hidden hours"}
  ]}})).mockResolvedValueOnce(new Response("",{status:502}));
  vi.stubGlobal("fetch",remote);
  const read=async(account="first")=>(await GET(request(account))).json();
  const result=await read();
  expect(result.libraries).toContainEqual(expect.objectContaining({source:"steam-profile",games:[
    {store:"Steam",id:"45",title:"Not played"},{store:"Steam",id:"46",title:"Hidden hours"}
  ]}));
  expect(JSON.stringify(await read("second"))).not.toContain("Hidden hours");
  await read();
  expect(remote).toHaveBeenCalledTimes(1);
  await OwnedStoreLibrary.updateOne({userId:_id,steamId:"76561190000000003"},{$set:{syncAfter:0}});
  const unavailable=await read();
  expect(unavailable.warning).toContain("Steam");
  expect(unavailable.libraries).toEqual(result.libraries);
  await POST(request("first",{remove:"steam-profile"}));
  expect(JSON.stringify(await read())).not.toContain("Hidden hours");
  expect((await table.findOne({_id}))?.steam).toBeUndefined();
  expect(await OwnedStoreLibrary.findOne({userId:_id,steamId:"76561190000000003"}).lean()).toMatchObject({libraryOff:true,steam:{games:2}});
  expect(remote).toHaveBeenCalledTimes(2);
});

it("refreshes a direct Steam import without leaking IDs or overwriting other providers",async()=>{
  vi.stubEnv("STEAM_WEB_API_KEY","fixture");
  const remote=vi.fn().mockResolvedValueOnce(Response.json({response:{games:[{appid:23,name:"One"}]}}))
    .mockResolvedValueOnce(Response.json({response:{games:[{appid:23,name:"One"},{appid:24,name:"Two"}]}}));
  vi.stubGlobal("fetch",remote);
  const steamId="76561190000000004";
  expect((await POST(request("second",{steamId}))).status).toBe(200);
  expect(remote.mock.calls[0][0].searchParams.get("include_played_free_games")).toBe("1");
  await OwnedStoreLibrary.updateOne({userId:accounts[1],steamId},{$set:{syncAfter:0}});
  const {libraries}=await (await GET(request("second"))).json();
  expect(libraries).toContainEqual(expect.objectContaining({source:"steam",games:[
    {store:"Steam",id:"23",title:"One"},{store:"Steam",id:"24",title:"Two"}
  ]}));
  expect(JSON.stringify(libraries)).not.toContain(steamId);
  expect(remote).toHaveBeenCalledTimes(2);
});

it("keeps one list per store that a player signs in to",async()=>{
  const stores=["epic","ea","battlenet","amazon","humble","itch","playstation"];
  const list=(store:string,title:string)=>({source:store+"-account",games:[{title,id:"1",store}]});
  for(const store of stores)expect((await POST(request("first",list(store,"Old")))).status,store).toBe(200);
  expect((await POST(request("first",list("epic","New")))).status).toBe(200);
  expect((await POST(request("first",{...list("epic","New"),accountRef:"e".repeat(64)}))).status).toBe(400);
  const {accounts}=await (await GET(request("first"))).json();
  const mine=accounts.filter((a:{source:string})=>stores.includes(a.source.replace("-account","")));
  expect(mine).toHaveLength(stores.length);
});
it("isolates device library grants, revokes stale writes and never accepts the same upload twice",async()=>{
  const userId=String(accounts[0]);
  const {changeConnection}=await import("@/lib/library/ownedSources");
  const library={source:"galaxy",accountRef:"d".repeat(64),games:[{title:"Never played",id:"55",store:"GOG"}]};
  expect((await POST(request("first",{...library,auto:true}))).status).toBe(200);
  const read=async()=>(await (await GET(request("first"))).json()).accounts.find((a:{source:string})=>a.source==="galaxy");
  const account=await read();
  expect(account.auto).toBe(true);
  const sync={id:account.id,revision:account.revision};
  expect((await POST(request("second",{...library,sync}))).status).toBe(409);
  expect((await POST(request("first",{...library,sync}))).status).toBe(200);
  expect((await POST(request("first",{...library,sync}))).status).toBe(409);
  const next=await read();
  expect(await changeConnection(userId,next.id,next.revision,"disconnect")).toBe(true);
  expect((await POST(request("first",{...library,sync:{id:next.id,revision:next.revision}}))).status).toBe(409);
  expect(await read()).toBeUndefined();
});

it("coalesces links from two devices and keeps separate Steam accounts and permissions",async()=>{
  const {linkSteam,storeSnapshot,changeConnection}=await import("@/lib/library/ownedSources");
  const userId=String(new mongoose.Types.ObjectId());
  vi.stubEnv("STEAM_WEB_API_KEY","fixture");
  const remote=vi.fn(async()=>Response.json({response:{games:[{appid:10,name:"Game",playtime_forever:4}]}}));
  vi.stubGlobal("fetch",remote);
  const one="76561198000000001",two="76561198000000002";
  await Promise.all([linkSteam(userId,one),linkSteam(userId,one)]);
  expect(remote).toHaveBeenCalledTimes(1);
  await linkSteam(userId,two);
  const {accounts:links,libraries}=await storeSnapshot(userId);
  expect(links).toHaveLength(2);
  expect(libraries).toHaveLength(2);
  const first=links.find(a=>a.steamId===one)!;
  expect(await changeConnection(userId,first.id,first.revision,"library",false)).toBe(true);
  expect(await changeConnection(userId,first.id,first.revision,"disconnect")).toBe(false);
  expect((await storeSnapshot(userId)).libraries).toHaveLength(1);
  expect(await changeConnection(userId,first.id,first.revision+1,"achievements",true)).toBe(true);
  expect((await storeSnapshot(userId)).accounts.find(a=>a.id===first.id)).toMatchObject({library:false,achievements:true});
});
it("migrates both legacy Steam snapshots once, retaining a hidden choice",async()=>{
  const {storeSnapshot,profileSettings}=await import("@/lib/library/ownedSources");
  const userId=String(new mongoose.Types.ObjectId()),steamId="76561198000000003";
  await OwnedStoreLibrary.create({userId,source:"steam",steamId,games:[{id:"100",store:"Steam",title:"Example"}]});
  await (await profileSettings()).insertOne({_id:userId,steam:{steamId,updated:100,minutes:55,games:1,top:[]},steamLibraryHidden:true});
  const a=await storeSnapshot(userId,false);
  expect(a.accounts).toHaveLength(1);
  expect(a.libraries).toHaveLength(0);
  expect(a.steam?.minutes).toBe(55);
  expect(await storeSnapshot(userId,false)).toEqual(a);
});
it("queues once per device, consumes once, and rejects cross-account, canceled, expired or disconnected work",async()=>{
  const dev=await import("@/lib/library/storeDevices");
  const {changeConnection}=await import("@/lib/library/ownedSources");
  const user=String(new mongoose.Types.ObjectId());
  const {id}=await dev.register(user,"a","Desktop",[]);
  const {id:other}=await dev.register(user,"b","Laptop",["custom-steam-20"]);
  const game={id:"20",store:"Steam",title:"Example"};
  const linked=await OwnedStoreLibrary.create({userId:user,source:"fixture",games:[game]});
  const product="custom-steam-20";
  expect(await dev.enqueue(user,id,"custom-steam-21")).toHaveProperty("error");
  expect(await dev.enqueue(String(accounts[0]),id,product)).toHaveProperty("error");
  expect(await dev.enqueue(user,other,product)).toHaveProperty("error");
  const queue=()=>dev.enqueue(user,id,product);
  const [a,b]=await Promise.all([queue(),queue()]);
  expect(a.jobId).toBeTruthy();expect(a.jobId).toBe(b.jobId);
  expect(await dev.poll(user,"b",id)).toEqual({disabled:true});
  expect(await dev.poll(user,"b",other)).toEqual({});
  const results=await Promise.all([dev.poll(user,"a",id),dev.poll(user,"a",id)]);
  expect(results.filter(r=>r.jobId)).toHaveLength(1);
  expect(results.find(r=>r.jobId)?.game).toMatchObject({store:"Steam",id:"20"});
  await dev.acknowledge(user,"a",id,a.jobId!,true);
  expect((await dev.targets(user)).jobs[0].state).toBe("opened");
  await dev.poll(user,"a",id,[product]);
  expect((await dev.targets(user)).jobs[0].state).toBe("complete");
  await dev.poll(user,"a",id,[]);
  expect((await dev.targets(user)).jobs).toEqual([]);
  const reinstall=await queue();
  expect(reinstall.state).toBe("queued");
  expect(reinstall.jobId).not.toBe(a.jobId);
  const table=mongoose.connection.collection("storeinstalljobs");
  await table.updateMany({userId:user},{$set:{expires:new Date(0)}});
  await dev.cancel(user,(await queue()).jobId!);
  expect(await dev.poll(user,"a",id)).toEqual({});
  await queue();
  await table.updateMany({userId:user},{$set:{expires:new Date(0)}});
  expect(await dev.poll(user,"a",id)).toEqual({});
  await queue();
  expect(await changeConnection(user,String(linked._id),0,"disconnect")).toBe(true);
  expect(await dev.poll(user,"a",id)).toEqual({});
  expect((await dev.targets(user)).jobs).toEqual([]);
  await dev.forget(user,id);
  expect(await dev.poll(user,"a",id)).toEqual({disabled:true});
});

it("binds Galaxy progress to matching products and removes it independently of Owned",async()=>{
  const {storeSnapshot,changeConnection}=await import("@/lib/library/ownedSources");
  const userId=String(accounts[1]);
  const game={title:"Fortress",store:"GOG",id:"88"};
  const payload={source:"galaxy",accountRef:"b".repeat(64),games:[game]};
  const award={...game,id:"gog:88",earned:["First step"],locked:["Hidden achievement"]};
  expect((await POST(request("second",{...payload,progress:[{...award,id:"gog:99"}]}))).status).toBe(400);
  expect((await POST(request("second",{...payload,progress:[award]}))).status).toBe(200);
  const view=await storeSnapshot(userId,false);
  const item=view.accounts.find(a=>a.source==="galaxy")!;
  expect(view.linkedProgress[0].games[0]).toMatchObject({id:"gog:88",earned:1,total:2});
  const {platformGamesForTitle}=await import("@/lib/gameActivity/readProfile");
  expect(await platformGamesForTitle(userId,game.title)).toMatchObject([{id:"gog:88",earned:["First step"]}]);
  expect(await platformGamesForTitle(String(accounts[0]),game.title)).toEqual([]);
  expect(JSON.stringify(await (await GET(request("second"))).json())).not.toContain("First step");
  expect(await changeConnection(userId,item.id,item.revision,"achievements",false)).toBe(true);
  const next=await storeSnapshot(userId,false);
  expect(next.linkedProgress).toEqual([]);
  expect(next.libraries.find(l=>l.connectionId===item.id)?.games).toEqual([game]);
  expect(await OwnedStoreLibrary.findById(item.id).select("+progress").lean()).not.toHaveProperty("progress");
  await POST(request("second",{...payload,progress:[award]}));
  await POST(request("second",{...payload,auto:true}));
  const libraryOnly=await storeSnapshot(userId,false);
  expect(libraryOnly.accounts.find(a=>a.id===item.id)).toMatchObject({auto:true,achievements:false});
  expect(libraryOnly.linkedProgress).toEqual([]);
});
it("uses the selected Steam profile once, caches its progress, and revokes access without hiding Owned",async()=>{
  const {changeConnection}=await import("@/lib/library/ownedSources");
  const {POST:awards}=await import("../steam-achievements/route");
  const steamId="76561198000000009",userId=String(accounts[1]);
  const row=await OwnedStoreLibrary.create({userId,source:"steam-fixture",steamId,selectedAt:Date.now()+10000,games:[{id:"20",store:"Steam",title:"Fixture"}]});
  vi.stubEnv("STEAM_WEB_API_KEY","fixture");
  const remote=vi.fn(async()=>Response.json({playerstats:{steamID:steamId,success:true,achievements:[{apiname:"test",name:"Earned",achieved:1}]}}));
  vi.stubGlobal("fetch",remote);
  const read=()=>awards(request("second",{appId:"20"}));
  expect((await read()).status).toBe(409);
  expect(remote).toHaveBeenCalledTimes(0);
  expect(await changeConnection(userId,String(row._id),0,"achievements",true)).toBe(true);
  expect((await (await read()).json()).awards[0].earned).toBe(true);
  expect((await read()).status).toBe(200);
  expect(remote).toHaveBeenCalledTimes(1);
  expect(await changeConnection(userId,String(row._id),1,"achievements",false)).toBe(true);
  expect((await read()).status).toBe(409);
  expect(await mongoose.connection.collection("storeawardcache").countDocuments({userId})).toBe(0);
  expect(await OwnedStoreLibrary.findById(row._id).lean()).toMatchObject({games:[{title:"Fixture"}]});
});
