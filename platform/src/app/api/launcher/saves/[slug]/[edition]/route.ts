import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { userFromLauncherBearer } from "@/lib/library";
import { saveStorageConfigured } from "@/lib/saves/storage";
import { validScope } from "@/lib/saves/allowance";
import { finishSave, reserveSave, saveInfo, setSync } from "@/lib/saves/account";

type Context = { params: Promise<{slug: string; edition: string}> };
async function handle(req:Request, context:Context) {
  const {slug:gameSlug, edition:editionSlug}=await context.params;
  const json=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
  if(!validScope(gameSlug)||!validScope(editionSlug))return json({error:"Invalid save scope"},400);
  const bearer = req.headers.has("authorization");
  if(!bearer && (req.method==="POST" || (req.method!=="GET" && req.headers.get("origin")!==new URL(req.url).origin)))return json({error:"Unauthorized"},403);
  const id=bearer?(await userFromLauncherBearer(req))?._id:(await getServerSession(authOptions))?.user?.id;
  if(!id)return json({error:"Unauthorized"},401);
  const scope={userId:String(id),gameSlug,editionSlug};
  try {
    const body=req.method==="GET"?null:await req.json().catch(()=>null);
    if(req.method==="PATCH"){
      if(typeof body?.enabled!=="boolean")return json({error:"Expected enabled flag"},400);
      await setSync(scope,body.enabled);
      return json({enabled:body.enabled});
    }
    if(!saveStorageConfigured())return json({error:"Cloud saves unavailable"},503);
    if(req.method==="GET"){
      const data=await saveInfo(scope);
      return json(bearer?data:{...data,snapshots:data.snapshots.map(({snapshotId,bytes,uploadedAt})=>({snapshotId,bytes,uploadedAt}))});
    }
    if(typeof body?.snapshotId!=="string"||!/^[a-z0-9_-]{1,120}$/i.test(body.snapshotId))return json({error:"Invalid snapshot ID"},400);
    if(body.confirm===true)return (await finishSave(scope,body.snapshotId))?json({ok:true}):json({error:"Snapshot has changed"},409);
    if(!Number.isSafeInteger(body.bytes)||body.bytes<=0)return json({error:"Invalid upload size"},400);
    const {status,data}=await reserveSave(scope,body);
    return json(data,status);
  }catch(err){
    console.error("[saves] Cloud storage request failed",err instanceof Error?err.name:"unavailable");
    return json({error:"Could not reach cloud storage"},502);
  }
}
export const GET=handle;
export const POST=handle;
export const PATCH=handle;
