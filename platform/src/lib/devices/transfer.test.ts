import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose, { Types } from "mongoose";
import { randomUUID } from "node:crypto";
import { advanceTransfer, browserRequest, deviceRequest, partyTarget, queueTransfer, receivers, transferStatus } from "./transfer";
import PlatformSession from "@/lib/models/PlatformSession";
import Party from "@/lib/models/Party";
import { launchSelection } from "@/lib/playTogether/party/launchSelection";
import { heartbeat, startPresence, sweepStalePresence } from "@/lib/presence/server";
import { STALE_AFTER_MS } from "@/lib/presence/types";

vi.mock("@/lib/db", () => ({default: async () => undefined}));
let mongo: MongoMemoryServer;
beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri(),{dbName:"private-transfer"});
},120000);
afterAll(async () => { await mongoose.disconnect(); await mongo?.stop(); });

async function create() {
  const userId = String(new Types.ObjectId());
  const ctx = {userId,userAgent:"playbound-launcher/1.0 (windows)",referrer:null};
  const info = {receiverName:"Living room"};
  const {sessionId} = await startPresence(ctx,info);
  const [{device}] = await receivers(userId);
  return {userId, sessionId, device, ctx, info};
}
const target={gameSlug:"sample",editionSlug:"extended",intent:"install" as const};

it("accepts only known navigation shapes and refuses commands, servers and malformed identifiers",()=>{
  const body = {action:"send",device:String(new Types.ObjectId()),target};
  expect(browserRequest.safeParse(body).success).toBe(true);
  for (const params of [{url:"https://example.org"},{host:"localhost"},{action:"play"},{intent:"uninstall"},{editionSlug:"../other"},{partyId:body.device}]) {
    expect(browserRequest.safeParse({...body,target:{...target,...params}}).success).toBe(false);
  }
  expect(deviceRequest.safeParse({action:"play",sessionId:randomUUID(),id:randomUUID()}).success).toBe(false);
});

it("uses an existing heartbeat and acknowledges only the exact PC, account and view",async()=>{
  const {userId,sessionId,device,ctx,info} = await create();
  const another=String(new Types.ObjectId());
  await startPresence({...ctx,userAgent:"Chrome"},info);
  expect(await receivers(userId)).toEqual([{device,name:"Living room",os:"windows"}]);
  expect(await receivers(userId,new Date(),sessionId)).toEqual([]);
  expect(await queueTransfer(another,device,target,"Sample")).toBeNull();
  const {id}=(await queueTransfer(userId,device,target,"Sample"))!;
  expect(await queueTransfer(userId,device,target,"Sample")).toBeNull();
  expect(await heartbeat(ctx,{sessionId,...info})).toEqual({transferId:id});
  expect(await advanceTransfer(another,{sessionId,id,action:"receive"})).toBeNull();
  expect(await advanceTransfer(userId,{sessionId:randomUUID(),id,action:"receive"})).toBeNull();
  expect(await advanceTransfer(userId,{sessionId,id,action:"opened"})).toBeNull();
  expect(await advanceTransfer(userId,{sessionId,id,action:"receive"})).toMatchObject({...target,phase:"received"});
  const attempts=await Promise.all([1,2].map(()=>advanceTransfer(userId,{sessionId,id,action:"accept"})));
  expect(attempts.filter(Boolean)).toHaveLength(1);
  expect(await transferStatus(userId,device,id,true)).toEqual({phase:"opening"});
  expect(await advanceTransfer(userId,{sessionId,id,action:"opened"})).toEqual({phase:"opened"});
  expect(await transferStatus(userId,device,id,false)).toEqual({phase:"opened"});
  expect(await transferStatus(another,device,id,false)).toEqual({phase:"expired"});
  expect(await heartbeat(ctx,{sessionId,...info})).toBeUndefined();
});

it("cancel and expiry prevent a delayed acceptance, including after a replacement",async()=>{
  const {userId,sessionId,device}=await create();
  const {id}=(await queueTransfer(userId,device,target,"Sample"))!;
  await advanceTransfer(userId,{sessionId,id,action:"receive"});
  expect(await transferStatus(userId,device,id,true)).toEqual({phase:"cancelled"});
  const next=(await queueTransfer(userId,device,target,"Next"))!;
  expect(await advanceTransfer(userId,{sessionId,id,action:"accept"})).toBeNull();
  expect(await advanceTransfer(userId,{sessionId,id:next.id,action:"receive"},next.expiresAt)).toBeNull();
  await sweepStalePresence(new Date(Date.now()+STALE_AFTER_MS+5000));
  expect(await receivers(userId)).toEqual([]);
  expect((await PlatformSession.findById(device)).transfer).toBeUndefined();
});

it("revokes a party handoff when the selection or membership changes",async()=>{
  const {userId,sessionId,device}=await create();
  const owner=new Types.ObjectId(userId);
  const room={_id:new Types.ObjectId(),leaderId:owner,members:[{userId:owner}],status:"forming",gameSlug:"fixture"};
  await Party.collection.insertOne(room);
  const original={partyId:String(room._id),selection:launchSelection(room)};
  expect(await partyTarget(userId,original)).toBeTruthy();
  expect(await partyTarget(String(new Types.ObjectId()),original)).toBeNull();
  const {id}=(await queueTransfer(userId,device,original,"Team"))!;
  await advanceTransfer(userId,{sessionId,id,action:"receive"});
  await Party.updateOne({_id:room._id},{$set:{editionSlug:"alternate"}});
  expect(await advanceTransfer(userId,{sessionId,id,action:"accept"})).toBeNull();
  expect((await transferStatus(userId,device,id,false)).phase).toBe("changed");
  await Party.updateOne({_id:room._id},{$set:{members:[],editionSlug:null}});
  expect(await partyTarget(userId,original)).toBeNull();
});
