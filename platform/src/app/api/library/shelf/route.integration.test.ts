import {beforeAll,afterAll,it,expect,vi} from "vitest";
import mongoose from "mongoose";
import {MongoMemoryServer} from "mongodb-memory-server";
import {GET,POST} from "./route";
import {createShelf} from "../../../../../public/library-owned/sync.mjs";
vi.mock("@/lib/db",()=>({default:async()=>{}}));
vi.mock("@/lib/auth",()=>({authOptions:{}}));
vi.mock("next-auth/next",()=>({getServerSession:async()=>({user:{id:"alice"}})}));
vi.mock("@/lib/library",()=>({userFromLauncherBearer:async(req:Request)=>{
 const name=req.headers.get("authorization")?.slice(7);
 return name==="alice"||name==="bob"?{_id:name}:null;
}}));
let db:MongoMemoryServer;
beforeAll(async()=>{db=await MongoMemoryServer.create();await mongoose.connect(db.getUri());},120000);
afterAll(async()=>{await mongoose.disconnect();await db?.stop();});
const call=(name:string,body?:unknown)=>{
 const headers=new Headers({"content-type":"application/json"});
 if(name)headers.set("authorization","Bearer "+name);
 const req=new Request("http://localhost/api/library/shelf",{method:body?"POST":"GET",headers,body:body?JSON.stringify(body):undefined});
 return body?POST(req):GET(req);
};
it("merges web and launcher edits and isolates accounts",async()=>{
 const send=(name:string,change:object,seed=false)=>call(name,{owner:"alice",changes:[{slug:"demo.1",...change}],seed});
 expect((await send("bob",{star:true})).status).toBe(409);
 expect((await call("expired")).status).toBe(401);
 expect((await send("alice",{foo:1})).status).toBe(400);
 expect((await send("",{star:true})).status).toBe(200);
 await Promise.all([send("alice",{folder:"$literal"}),send("",{star:false})]);
 await send("alice",{star:true,folder:"old"},true);
 expect((await (await call("alice")).json()).items).toEqual([{slug:"demo.1",star:false,folder:"$literal"}]);
 expect((await (await call("bob")).json()).items).toEqual([]);
});
it("keeps offline edits across restart without overwriting the other device",async()=>{
 const store=new Map<string,string>();
 const storage={getItem:(k:string)=>store.get(k),setItem:(k:string,v:string)=>store.set(k,v)};
 const connect=(offline=false)=>createShelf({owner:"alice",storage,legacyKey:"old",notify:()=>{},request:async(body?:unknown)=>{
   if(offline)throw Error("offline");
   return (await call("alice",body)).json();
 }});
 store.set("old",JSON.stringify({demo:{star:true}}));
 const first=connect();
 await first.refresh();first.stop();
 const offline=connect(true);
 await offline.edit("demo",{star:false});offline.stop();
 await call("",{owner:"alice",changes:[{slug:"demo",folder:"Co-op"}]});
 const last=connect();
 await last.refresh();
 expect(last.items.demo).toEqual({star:false,folder:"Co-op"});
});