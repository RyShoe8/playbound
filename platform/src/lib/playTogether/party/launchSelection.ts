import { createHash } from "node:crypto";

// A revision of the *choice*, not a lock or an authorization token. A chat
// message, another ready check or a provisioning heartbeat must not invalidate it.
export function launchSelection(doc:Record<string,unknown>) {
  const server=doc.publicServer as Record<string,unknown>|undefined;
  const selected=[
    doc._id, doc.leaderId, doc.gameSlug, doc.importedSlug, doc.editionSlug, doc.openRaMod,
    doc.hostMode, doc.savedWorldId, !!doc.keepWorld, doc.hostingSource ?? "community",
    doc.subscriptionId, doc.modSlugs ?? [], server?.id, server?.host, server?.port,
    server?.accessId, server?.orbitMachine, server?.mod, !!server?.protected,
    ["playing","launching"].includes(String(doc.status)) ? doc.launchAttempt : null
  ];
  if (server?.pulse) selected.push(server.pulse);
  return createHash("sha256").update(JSON.stringify(selected)).digest("hex");
}

export const changedSelection = {
  error:"The game or session changed. Check the new selection and try again.",status:409
} as const;

// Older launchers send an empty POST. Reject invalid JSON and explicit
// nulls instead of silently dropping a supplied selection.
export async function selectedRevision(req:Request) {
  const raw=await req.text();
  if(!raw.trim())return undefined;
  try{
    const data=JSON.parse(raw);
    if(!data || typeof data!=="object" || Array.isArray(data))return null;
    if(!("selection" in data))return undefined;
    return typeof data.selection==="string" && /^[a-f0-9]{64}$/.test(data.selection) ? data.selection : null;
  } catch {return null;}
}

// Match the same settings again at the write, including legacy missing defaults.
// Ready flags are independent so simultaneous confirmations can both succeed.
export function selectionFilter(doc:{
  _id:unknown;leaderId:unknown;gameSlug:string;editionSlug?:string|null;openRaMod?:string|null;
  hostMode?:string|null;savedWorldId?:unknown;modSlugs?:string[];importedSlug?:string|null;
  keepWorld?:boolean;subscriptionId?:unknown;hostingSource?:string;
  publicServer?:{host?:string|null;port?:number|null;id?:string|null;mod?:string|null;
    protected?:boolean;accessId?:string|null;orbitMachine?:string|null;pulse?:{choice:string}}|null;
}){
  return {
    _id:doc._id, leaderId:doc.leaderId, gameSlug:doc.gameSlug,
    editionSlug:doc.editionSlug ?? null, openRaMod:doc.openRaMod ?? null,
    hostMode:doc.hostMode ?? null, savedWorldId:doc.savedWorldId ?? null,
    "publicServer.host":doc.publicServer?.host ?? null, "publicServer.port":doc.publicServer?.port ?? null,
    "publicServer.id":doc.publicServer?.id ?? null,
    "publicServer.accessId":doc.publicServer?.accessId ?? null,
    "publicServer.orbitMachine":doc.publicServer?.orbitMachine ?? null,
    "publicServer.pulse.choice":doc.publicServer?.pulse?.choice ?? null,
    "publicServer.mod":doc.publicServer?.mod ?? null,
    "publicServer.protected":doc.publicServer?.protected ? true : {$ne:true},
    importedSlug:doc.importedSlug ?? null,subscriptionId:doc.subscriptionId ?? null,
    hostingSource:doc.hostingSource==="subscription" ? "subscription" : {$ne:"subscription"},
    // Legacy rooms omit these defaults. Match the empty array exactly, including
    // when the stored field is missing, without matching a different mod set.
    $and: doc.modSlugs?.length ? [{modSlugs:doc.modSlugs}] : [{$or:[{modSlugs:{$size:0}},{modSlugs:null}]}],
    keepWorld:doc.keepWorld ? true : {$ne:true},
  };
}
