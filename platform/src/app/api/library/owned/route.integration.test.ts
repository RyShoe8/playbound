import { afterAll, beforeAll, expect, it, vi } from "vitest";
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
