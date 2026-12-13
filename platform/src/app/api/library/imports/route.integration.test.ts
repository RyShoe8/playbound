import { afterAll, beforeAll, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import ImportedDeviceLibrary from "@/lib/models/ImportedDeviceLibrary";
import { POST } from "./route";

const account = new mongoose.Types.ObjectId();
vi.mock("@/lib/db", () => ({default:async () => {}}));
vi.mock("@/lib/library", () => ({userFromLauncherBearer:async (req:Request) =>
  req.headers.get("authorization") === "Bearer fixture" ? {_id:account} : null}));

let mongo:MongoMemoryServer;
beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await ImportedDeviceLibrary.init();
},120000);
afterAll(async () => { await mongoose.disconnect(); await mongo?.stop(); });

it("keeps each device separate and only accepts game metadata from an authenticated launcher", async () => {
  const device = "d38112ae-f0de-48a1-bfa2-e64e72850b8d";
  const second = "630aff23-a070-4178-8959-c98b79204a6d";
  const game = {slug:"custom-steam-1234",title:"Fixture",matchable:false};
  const submit = (deviceId:string,games:unknown[],auth = true) => POST(new Request("http://localhost/api/library/imports",{
    method:"POST",headers:auth ? {authorization:"Bearer fixture"} : {},body:JSON.stringify({deviceId,games,platform:"linux"}),
  }));
  expect((await submit(device,[game],false)).status).toBe(401);
  expect((await submit(device,[{...game,exe:"/private/path"}])).status).toBe(400);
  expect(await (await submit(device,[game,game])).json()).toEqual({count:1});
  await submit(second,[game]);
  await submit(device,[]);
  expect(await ImportedDeviceLibrary.countDocuments({userId:account})).toBe(2);
  expect((await ImportedDeviceLibrary.findOne({deviceId:second}).lean())?.games).toMatchObject([game]);
  expect((await ImportedDeviceLibrary.findOne({deviceId:device}).lean())?.games).toEqual([]);
});
it("syncs discovered mods per device, preserves them on older clients, and clears a removed mod", async () => {
  const deviceId = "72811092-ea75-4791-b10f-ab33a515a216";
  const mod = { slug:"external-workshop-456", title:"My Workshop mod", baseGameSlug:"rimworld" };
  const post = (mods?: unknown[]) => POST(new Request("http://localhost/api/library/imports", {
    method:"POST", headers:{ authorization:"Bearer fixture" }, body:JSON.stringify({ deviceId, platform:"win32", games:[], mods }),
  }));
  expect((await post([{ ...mod, dir:"private folder" }])).status).toBe(400);
  expect((await post([mod])).status).toBe(200);
  await post();
  expect((await ImportedDeviceLibrary.findOne({deviceId}).lean())?.mods).toMatchObject([mod]);
  await post([]);
  expect((await ImportedDeviceLibrary.findOne({deviceId}).lean())?.mods).toEqual([]);
});
