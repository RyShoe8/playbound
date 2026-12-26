import { connectGame } from "./client";
import { POST as route } from "@/app/api/v1/[...segments]/route";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import { type Actor, launchGrant, exchange, nativeActor } from "./access";
import { arrive, createRoom, getRoom, heartbeat, inbox, leave, preview, reserve, roster, sendSignal } from "./rooms";
import { hashLauncherToken } from "@/lib/library";
import LauncherCredential from "@/lib/models/LauncherCredential";
import User from "@/lib/models/User";

vi.mock("@/lib/db", () => ({default: async () => mongoose}));
let mongo:MongoMemoryServer;
beforeAll(async()=>{
  mongo=await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri(),{dbName:"native-test"});
},120000);
afterAll(async()=>{vi.unstubAllEnvs(); await mongoose.disconnect(); await mongo.stop();});

const build = {game:"fixture",edition:"official",protocol:"1",platform:"win32",version:"1",contentDigest:"test"};
const actor = (id:number):Actor=>({id:String(id),name:"Viewer"+id,grouped:false,build,maxPlayers:10});
const host=actor(0);

it("allows exactly one of ten simultaneous three-player reservations for four remaining seats",async()=>{
  const {id} = await createRoom(host,"Fixture",5,"group-room");
  const groups=Array.from({length:10},(_,i)=>[actor(i*3+1),actor(i*3+2),actor(i*3+3)]);
  const results=await Promise.allSettled(groups.map((group,i)=>reserve(id,group,1,"request-"+i)));
  expect(results.filter(r=>r.status==="fulfilled")).toHaveLength(1);
  const winner=results.findIndex(r=>r.status==="fulfilled");
  expect(await getRoom(id,host)).toMatchObject({occupied:1,held:3});
  const second=await reserve(id,groups[winner],1,"request-"+winner);
  expect(results[winner]).toMatchObject({value:second});
  const last=actor(41);
  await reserve(id,[last],(await preview(id,last)).roomRevision,"fourth");
  expect(await getRoom(id,host)).toMatchObject({occupied:1,held:4});
  expect(await preview(id,actor(42))).toMatchObject({reason:"FULL"});
});

it("checks the build, Party context, lease and holds independently of TTL cleanup",async()=>{
  const {id}=await createRoom(host,"Expiry",2,"expire-key");
  const guest=actor(1);
  expect(await preview(id,{...guest,grouped:true})).toMatchObject({action:"openParty"});
  await expect(reserve(id,[guest,{...actor(2),build:{...build,version:"2"}}],1,"bad")).rejects.toThrow("INCOMPATIBLE");
  expect(await getRoom(id,host)).toMatchObject({held:0,revision:1});
  const entry=await reserve(id,[guest],1,"hold-key");
  await mongoose.models.NativeRoom.updateOne({_id:id},{$set:{"seats.1.holdUntil":Date.now()-1000}});
  expect(await getRoom(id,host)).toMatchObject({held:0});
  await expect(arrive(id,guest,entry.attemptId)).rejects.toThrow("EXPIRED");
  await expect(reserve(id,[guest],1,"hold-key")).rejects.toThrow("EXPIRED");
  await mongoose.models.NativeRoom.updateOne({_id:id},{$set:{expiresAt:new Date(Date.now()-100)}});
  await expect(heartbeat(id,host,"waiting")).rejects.toThrow("NOT_FOUND");
});

it("derives the sender from membership and never shares one client's inbox with another",async()=>{
  const {id}=await createRoom(host,"Signals",3,"signals-key");
  for (const guest of [actor(1),actor(2)]) {
    const held=await reserve(id,[guest],(await preview(id,guest)).roomRevision,"hold-key");
    await expect(roster(id,guest)).rejects.toThrow("FORBIDDEN");
    await arrive(id,guest,held.attemptId);
  }
  const {members}=await roster(id,host);
  const input={kind:"offer",payload:"only for one",toMember:members[1].memberId};
  await sendSignal(id,host,input,"signal-key");
  await sendSignal(id,host,input,"signal-key");
  const one=await inbox(id,actor(1),0);
  expect(one.items).toHaveLength(1);
  expect(one.items[0].senderMember).toBe(members[0].memberId);
  expect((await inbox(id,actor(2),0)).items).toEqual([]);
  await expect(heartbeat(id,actor(2),"waiting")).rejects.toThrow("FORBIDDEN");
  await leave(id,actor(1));
  await expect(inbox(id,actor(1),0)).rejects.toThrow("FORBIDDEN");
  await leave(id,host,true);
  await expect(heartbeat(id,host,"waiting")).rejects.toThrow("NOT_FOUND");
});

it("binds one-time game credentials to a registered build and revocable launcher sign-in",async()=>{
  const userId=new mongoose.Types.ObjectId();
  await User.collection.insertOne({_id:userId,username:"pilot"});
  const credential=await LauncherCredential.create({userId,tokenHash:hashLauncherToken("pilot-token")});
  const req=(token:string)=>new Request("https://test/api/v1/auth/launch-grant",{headers:{authorization:"Bearer "+token}});
  vi.stubEnv("PLAYBOUND_NATIVE_PILOTS",JSON.stringify([{build,maxPlayers:4,users:[String(userId)]}]));
  await expect(launchGrant(req("pilot-token"),{...build,game:"other"})).rejects.toThrow("FORBIDDEN");
  const grant=await launchGrant(req("pilot-token"),build);
  await expect(exchange(grant.launchGrant,{...build,version:"2"})).rejects.toThrow("AUTH_REQUIRED");
  const game=await exchange(grant.launchGrant,build);
  await expect(exchange(grant.launchGrant,build)).rejects.toThrow("AUTH_REQUIRED");
  expect(await nativeActor(req(game.accessToken))).toMatchObject({id:String(userId),grouped:false,build});
  await expect(nativeActor(req("pilot-token"))).rejects.toThrow("AUTH_REQUIRED");
  await LauncherCredential.updateOne({_id:credential._id},{$set:{revokedAt:new Date()}});
  await expect(nativeActor(req(game.accessToken))).rejects.toThrow("AUTH_REQUIRED");
});

it("runs two isolated game clients through the actual routes and preserves read access during rollback",async()=>{
  vi.stubEnv("PLAYBOUND_NATIVE_READ","1");
  vi.stubEnv("PLAYBOUND_NATIVE_WRITE","1");
  const ids = [new mongoose.Types.ObjectId(), new mongoose.Types.ObjectId()];
  const fixture = {...build, game:"fixture-two"};
  vi.stubEnv("PLAYBOUND_NATIVE_PILOTS",JSON.stringify([{build:fixture,maxPlayers:4,users:ids.map(String)}]));
  const local:typeof fetch=async(input,init)=>{
    const url=new URL(String(input));
    const segments=url.pathname.split("/").slice(3);
    expect(url.search).not.toMatch(/token|launchGrant/i);
    return route(new Request(url,init),{params:Promise.resolve({segments})});
  };
  const clients=await Promise.all(ids.map(async(userId,n)=>{
    const token="token"+n;
    await User.collection.insertOne({_id:userId,username:"fixture"+n,email:n+"@example.test"});
    await LauncherCredential.create({userId,tokenHash:hashLauncherToken(token)});
    const grant=await local("https://test/api/v1/auth/launch-grant",{method:"POST",
      headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({build:fixture})});
    expect(grant.status).toBe(200);
    return connectGame("https://test",fixture,(await grant.json()).launchGrant,local);
  }));
  const [owner,player]=clients;
  expect((await owner.capabilities()).supported).toContain("create");
  const room=await owner.create("Pilot",4,"create-key");
  expect((await player.browse()).items[0].id).toBe(room.id);
  const guest=player.room(room.id);
  const leader=owner.room(room.id);
  const plan=await guest.preview();
  const ticket=await guest.join(plan.roomRevision,"join-key");
  expect(await guest.recover()).toEqual(ticket);
  await guest.arrive(ticket.attemptId,plan.roomRevision,"arrival-key");
  await guest.ready(true);
  const roster=await leader.roster();
  expect(roster.members).toHaveLength(2);
  await leader.signal(roster.members[1].memberId,"offer","fixture","message-key");
  expect((await guest.inbox()).items[0].payload).toBe("fixture");
  const state=await leader.snapshot();
  await leader.heartbeat(state.revision,"running");
  vi.stubEnv("PLAYBOUND_NATIVE_WRITE","0");
  await expect(guest.ready(false)).rejects.toThrow("UNAVAILABLE");
  expect((await guest.snapshot()).phase).toBe("running");
  await guest.leave();
  await leader.close();
  expect((await owner.browse()).items).toEqual([]);
  vi.stubEnv("PLAYBOUND_NATIVE_READ","0");
  await expect(player.browse()).rejects.toThrow("NOT_FOUND");
});
