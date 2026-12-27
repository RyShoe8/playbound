import {createHash} from "node:crypto";
import mongoose from "mongoose";
import dbConnect from "@/lib/db";
import { membership } from "@/lib/multiPass/store";
import { accountFiles, deleteSnapshot, listRemoteSnapshots, presignUpload, saveKey } from "./storage";
import { savePlan, usage, canReplace, MB, type PendingUpload } from "./allowance";

type Scope = { userId: string; gameSlug: string; editionSlug: string };
type State = { _id: string; disabled?: string[]; pending?: PendingUpload[]; version?: number };
async function accounts() {
  await dbConnect();
  return mongoose.connection.collection<State>("cloudsaveaccounts");
}
// Steam data is partitioned by account. Its final component is the launcher’s
// edition digest, so the same opt-out applies without disclosing a Steam ID.
const prefKey = (s: Scope) => {
  const steam = /^steam-\d+-\d+-([0-9a-f]{20})$/.exec(s.editionSlug);
  const world = /^world-([0-9a-f]{24})-\d+$/.exec(s.editionSlug);
  // Linked slots share their edition switch. The Steam-owned world picker
  // is official-only and salts its folder hash with the local Steam user.
  const edition = world && s.gameSlug==="unfortunate-spacemen" ? "official" : s.editionSlug;
  const hash = createHash("sha256").update(edition).digest("hex").slice(0,20);
  return s.gameSlug + "/" + (edition!==s.editionSlug?hash:steam?.[1]??world?.[1].slice(0,20)??hash);
};
export async function setSync(s: Scope, enabled: boolean) {
  const table = await accounts();
  await table.updateOne({_id:s.userId}, {
    ...(enabled ? {$pull:{disabled:prefKey(s)}} : {$addToSet:{disabled:prefKey(s)}}), $inc:{version:1}
  }, {upsert:true});
}
export async function saveInfo(s: Scope) {
  const [state, pass, used, snapshots] = await Promise.all([
    (await accounts()).findOne({_id:s.userId}), membership(s.userId), accountFiles(s.userId), listRemoteSnapshots(s)
  ]);
  const plan = savePlan(pass.active);
  const {usedBytes} = usage(used,[],Date.now());
  return {snapshots, plan, usedBytes, enabled:!state?.disabled?.includes(prefKey(s))};
}

type Input = { snapshotId: string; bytes:number; expectedSnapshotId?:string|null };
export async function reserveSave(s: Scope, body: Input) {
  const table = await accounts();
  const plan = savePlan((await membership(s.userId)).active);
  const {bytes,snapshotId} = body;
  const key = saveKey({...s, snapshotId});
  const conflict = { status:409, data:{error:"Cloud save changed. Refresh your saves."} };
  if (bytes>plan.maxBytes) return {status:413,data:{error:"too-large",message:"This backup exceeds the "+plan.maxBytes/MB+" MB upload limit.",maxBytes:plan.maxBytes}};
  await table.updateOne({_id:s.userId},{$setOnInsert:{version:0}},{upsert:true});
  for(let i=0;i<4;i++){
    const state=await table.findOne({_id:s.userId});
    if(!state)return conflict;
    if(state.disabled?.includes(prefKey(s)))return {status:403,data:{error:"Cloud saves are off for this edition."}};
    const snapshots=await listRemoteSnapshots(s);
    const latest=snapshots[0];
    if(Object.hasOwn(body,"expectedSnapshotId") && body.expectedSnapshotId !== (latest?.snapshotId??null))return conflict;
    // Keep the last readable version until the next one has been uploaded.
    const files=await accountFiles(s.userId);
    const {active,usedBytes,reserved}=usage(files,state.pending||[],Date.now());
    const prefix=key.slice(0,key.lastIndexOf("/")+1);
    if(active.some(p=>p.key.startsWith(prefix)) || files.some(f=>f.key===key))return conflict;
    const extras=snapshots.slice(plan.keepPerGame);
    const credit=snapshots.reduce((n,v)=>n+v.bytes,0);
    if(!canReplace(usedBytes,reserved,credit,bytes,plan.maxAccountBytes)){
      return {status:413,data:{error:"account-full",message:"Cloud storage is full ("+plan.maxAccountBytes/MB+" MB). Your local save is safe.",usedBytes,maxAccountBytes:plan.maxAccountBytes}};
    }
    // Serialize concurrent launchers even when both saw the same object listing.
    const pending=active.concat({key,bytes,replaces:latest?.key??null,expires:Date.now()+16*60_000});
    const claim=await table.updateOne({_id:s.userId,version:state.version},{$set:{pending},$inc:{version:1}});
    if(!claim.modifiedCount)continue;
    try{
      await Promise.all(extras.map(x=>deleteSnapshot(x.key)));
      const uploadUrl=await presignUpload(key,bytes);
      return {status:200,data:{uploadUrl,key,snapshotId,pruned:extras.length,confirm:true}};
    }catch(err){
      await table.updateOne({_id:s.userId},{$pull:{pending:{key}},$inc:{version:1}});
      throw err;
    }
  }
  return conflict;
}
export async function finishSave(s:Scope,snapshotId:string) {
  const table=await accounts(),key=saveKey({...s,snapshotId});
  const state=await table.findOne({_id:s.userId});
  const record=state?.pending?.find(p=>p.key===key);
  const snaps=await listRemoteSnapshots(s);
  if(!record || snaps[0]?.key!==key || snaps[0].bytes!==record.bytes)return false;
  if(record.replaces && snaps.some(v=>v.key===record.replaces))await deleteSnapshot(record.replaces);
  await table.updateOne({_id:s.userId},{$pull:{pending:{key}},$inc:{version:1}});
  return true;
}
