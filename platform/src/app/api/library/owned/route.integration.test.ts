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
  await table.updateOne({_id},{$set:{steamSyncAfter:0}});
  const unavailable=await read();
  expect(unavailable.warning).toContain("Steam");
  expect(unavailable.libraries).toEqual(result.libraries);
  await POST(request("first",{remove:"steam-profile"}));
  expect(JSON.stringify(await read())).not.toContain("Hidden hours");
  expect((await table.findOne({_id}))?.steam).toBeDefined();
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
  await OwnedStoreLibrary.updateOne({userId:accounts[1],source:"steam"},{$set:{syncAfter:0}});
  const {libraries}=await (await GET(request("second"))).json();
  expect(libraries).toContainEqual(expect.objectContaining({source:"steam",games:[
    {store:"Steam",id:"23",title:"One"},{store:"Steam",id:"24",title:"Two"}
  ]}));
  expect(JSON.stringify(libraries)).not.toContain(steamId);
  expect(remote).toHaveBeenCalledTimes(2);
});
