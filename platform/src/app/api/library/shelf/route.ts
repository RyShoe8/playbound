import { getServerSession } from "next-auth/next";
import { NextResponse } from "next/server";
import { z } from "zod";
import mongoose from "mongoose";
import { authOptions } from "@/lib/auth";
import { userFromLauncherBearer } from "@/lib/library";
import dbConnect from "@/lib/db";
import { checkRateLimit } from "@/lib/discussion/rateLimit";

type Mark = { slug:string; star?:boolean; folder?:string };
type Shelf = { _id:string; items:Record<string,Mark> };
const patch=z.object({
  slug:z.string().regex(/^[a-zA-Z0-9_.-]{1,180}$/),
  star:z.boolean().optional(),
  folder:z.string().trim().max(36).regex(/^[^\u0000-\u001f]*$/).optional(),
}).strict().refine(m=>m.star!==undefined||m.folder!==undefined);
const schema=z.object({owner:z.string().min(1), seed:z.boolean().optional(),changes:z.array(patch).min(1).max(100)}).strict();
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
async function account(req:Request){
  const id=req.headers.has("authorization")?(await userFromLauncherBearer(req))?._id:(await getServerSession(authOptions))?.user?.id;
  return id?String(id):null;
}
const collection=()=>mongoose.connection.db!.collection<Shelf>("libraryshelves");
export async function GET(req:Request){
  const owner=await account(req);
  if(!owner)return reply({error:"Sign in required"},401);
  await dbConnect();
  const doc=await collection().findOne({_id:owner});
  return reply({owner,items:Object.values(doc?.items||{})});
}
export async function POST(req:Request){
  const owner=await account(req);
  if(!owner)return reply({error:"Sign in required"},401);
  if(!req.headers.get("content-type")?.startsWith("application/json"))return reply({error:"Expected JSON"},415);
  if(Number(req.headers.get("content-length"))>65536)return reply({error:"Request too large"},413);
  const input=schema.safeParse(await req.json().catch(()=>null));
  if(!input.success)return reply({error:"Invalid library changes"},400);
  if(owner!==input.data.owner)return reply({error:"Account changed"},409);
  await dbConnect();
  if(!(await checkRateLimit("library-shelf:"+owner,{max:120,windowMs:60000})).ok)return reply({error:"Retry later"},429);
  // Each field merges atomically. A stale device importing its old local shelf
  // can only fill missing fields, including when another device cleared a mark.
  const fields:Record<string,unknown>={};
  for(const mark of input.data.changes){
    const path="items."+Buffer.from(mark.slug).toString("base64url");
    const old={$ifNull:["$"+path,{}]}, next={$literal:mark};
    fields[path]={$mergeObjects:input.data.seed?[next,old]:[old,next]};
  }
  const store=collection();
  await store.updateOne({_id:owner},{$setOnInsert:{items:{}}},{upsert:true});
  const result=await store.updateOne({_id:owner,$expr:{$lte:[{$size:{$setUnion:[
    {$map:{input:{$objectToArray:"$items"},as:"entry",in:"$$entry.k"}},
    Object.keys(fields).map(path=>path.slice(6))
  ]}},10000]}},[{$set:fields}]);
  return result.matchedCount?reply({owner,saved:true}):reply({error:"Library preference limit reached"},409);
}
