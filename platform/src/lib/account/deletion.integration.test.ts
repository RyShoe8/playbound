import { afterAll,beforeAll,expect,it,vi } from "vitest";
import mongoose,{Types} from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { POST } from "@/app/api/account/delete/route";
import { processDeletion } from "./erase";
import { requestDeletion } from "./deletion";

const account = new Types.ObjectId(), friend = new Types.ObjectId(), id=String(account);
const files = new Set(["saves/"+id+"/test/game/a.zip","saves/"+friend+"/test/game/b.zip"]);
let failStorage = true, code = "", signedIn = true;
const mail = vi.fn(async (_to:string,_subject:string,html:string)=>{code=html.match(/<strong>([A-F0-9]{12})/)![1];});
vi.mock("@/lib/db",()=>({default:async()=>{if(!mongoose.connection.db)throw Error("Missing temporary Mongo");}}));
vi.mock("next-auth/next",()=>({getServerSession:async()=>signedIn?{user:{id}}:null}));
vi.mock("@/lib/auth",()=>({authOptions:{}}));
vi.mock("@/lib/mailer",()=>({sendMail:(...args:Parameters<typeof mail>)=>mail(...args)}));
vi.mock("@vercel/blob",()=>({list:async()=>({blobs:[]}),del:vi.fn()}));
vi.mock("@/lib/saves/storage",()=>({
  legacyStore:()=>null,saveStorageConfigured:()=>true,assertSaveKey:vi.fn(),
  saveStore:()=>({bucket:"fake",client:{destroy:vi.fn(),send:async(cmd:{input:{Prefix:string;Key:string}})=>{
    if(failStorage)throw Error("Storage offline");
    if(cmd.input.Key)return files.delete(cmd.input.Key);
    return {Contents:[...files].filter(k=>k.startsWith(cmd.input.Prefix)).map(Key=>({Key}))};
  }}}),
}));
const db=()=>mongoose.connection.db!;
let mongo:MongoMemoryServer;
beforeAll(async()=>{
  mongo=await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri("user_deletion_test"));
  vi.stubEnv("BREVO_API_KEY","local-mock");
  vi.stubEnv("BLOB_READ_WRITE_TOKEN","local-mock");
  await db().collection("users").insertMany([{_id:account,email:"one@example.com",username:"one",usernameNormalized:"one"},{_id:friend,email:"two@example.com",username:"two",usernameNormalized:"two"}]);
},30000);
afterAll(async()=>{vi.unstubAllEnvs();await mongoose.disconnect();await mongo?.stop();});
const post=(body:object,origin="https://test.local")=>POST(new Request("https://test.local/api/account/delete",{
  method:"POST",body:JSON.stringify(body),headers:{origin,"content-type":"application/json"},
}));
it("requires a session, same origin and a strict body without a target account",async()=>{
  signedIn=false;
  expect((await post({action:"send"})).status).toBe(401);
  signedIn=true;
  expect((await post({action:"send"},"https://elsewhere.test")).status).toBe(403);
  expect((await post({action:"send",id:String(friend)})).status).toBe(400);
  expect((await post({action:"delete",code:"A".repeat(12)})).status).toBe(400);
  expect(mail).not.toHaveBeenCalled();
});
it("rejects active billing and expired, replaced, incorrect or replayed codes",async()=>{
  const plans=db().collection<{_id:string;status:string}>("multipasssubscriptions");
  await plans.insertOne({_id:id,status:"active"});
  expect((await post({action:"send"})).status).toBe(409);
  await plans.deleteOne({_id:id});
  expect((await post({action:"send"})).status).toBe(200);
  expect(mail.mock.calls[0][0]).toBe("one@example.com");
  const first=code;
  expect((await requestDeletion(id)).status).toBe(429);
  const users=db().collection("users");
  await users.updateOne({_id:account},{$set:{deletionCodeExpires:new Date(0)}});
  expect((await requestDeletion(id,first)).status).toBe(400);
  await requestDeletion(id);
  expect((await requestDeletion(id,first)).status).toBe(400);
  expect((await requestDeletion(String(friend),code)).status).toBe(400);
  expect(await processDeletion()).toBe(false);
  const body={action:"delete",confirmed:true,code};
  const statuses=await Promise.all([post(body),post(body)]).then(rs=>rs.map(r=>r.status));
  expect(statuses.filter(status=>status===202)).toHaveLength(1);
  expect(await users.findOne({_id:account})).toMatchObject({disabled:true});
  expect(await processDeletion()).toBe(false);
});
it("retries storage failures, removes only the confirmed user and preserves other members' records",async()=>{
  const when=Date.now()+25*60000;
  const worlds=db().collection("savedworlds");
  await worlds.insertOne({memberIds:[account,friend],createdBy:account});
  for(const name of ["reviews","libraryentries","launchercredentials","telemetryevents","userhardwareprofiles","partymessages","ownedstorelibraries","storeawardcache","storeinstalljobs","storeinstalldevices","ownedstorelibraries","storeawardcache","storeinstalljobs","storeinstalldevices"]){
    await db().collection(name).insertMany([{userId:account},{userId:id},{userId:friend}]);
  }
  const campaigns=db().collection<{_id:string;campaign:object}>("event_campaigns");
  await campaigns.insertOne({_id:"event",campaign:{organizerId:id,players:[{id,name:"Former"},{id:String(friend),name:"Friend"}],revision:1,chapters:[{recap:"Former won",evidence:{players:[{id}]}}]}});
  await expect(processDeletion(new Date(when))).rejects.toThrow("Storage offline");
  expect(await db().collection("users").countDocuments()).toBe(2);
  failStorage = false;
  expect(await processDeletion(new Date(when+12*60000))).toBe(true);
  expect(await processDeletion(new Date(when+24*60000))).toBe(false);
  expect(await db().collection("users").find().toArray()).toEqual([{_id:friend,email:"two@example.com",username:"two",usernameNormalized:"two"}]);
  for(const name of ["reviews","libraryentries","launchercredentials","telemetryevents","userhardwareprofiles","partymessages"]){
    expect(await db().collection(name).find({},{projection:{_id:0}}).toArray()).toEqual([{userId:friend}]);
  }
  expect([...files]).toEqual(["saves/"+friend+"/test/game/b.zip"]);
  expect(await worlds.findOne()).toMatchObject({memberIds:[friend],createdBy:friend});
  const campaign = JSON.stringify(await campaigns.findOne());
  expect(campaign).not.toContain(id);
  expect(campaign).not.toContain("Former");
  expect(campaign).toContain(String(friend));
});
