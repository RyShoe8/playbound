import { availableCwrContent, CWR_GAME } from "@/lib/multiplayer/armaCwrContent";
import { releasePartyHost } from "@/lib/gameHost/provision";
import { releasePartyLan } from "@/lib/virtualLan/provision";
import { loadPartyAsLeader, partyReply } from "./guards";
import { resetPartyConnectState } from "./connect";
import { attachConfigSync } from "./serialize";

export async function setPartyArmaContent(partyId: string, userId: string, key: unknown, includeTesting: boolean) {
  const loaded = await loadPartyAsLeader(partyId,userId,"Only the leader can change the party content");
  if ("error" in loaded) return loaded;
  const doc = loaded.doc;
  if (doc.gameSlug !== CWR_GAME || doc.hostMode === "public" || doc.couch?.enabled) return {error:"Choose content only for your own ARMA party server",status:400 as const};
  const option = (await availableCwrContent(includeTesting)).find(o=>o.key === key);
  if (!option) return {error:"This ARMA content is not available",status:400 as const};
  if (doc.editionSlug === option.editionSlug && JSON.stringify(doc.modSlugs || []) === JSON.stringify(option.modSlugs)) return partyReply(doc);
  if (doc.hosted?.roomId) await releasePartyHost(doc);
  await releasePartyLan(doc);
  doc.editionSlug = option.editionSlug;
  doc.modSlugs = option.modSlugs;
  doc.versionSelectedByHost = true;
  doc.status = "forming";
  for (const member of doc.members) member.ready = false;
  resetPartyConnectState(doc);
  doc.selfHostControl = { ...(doc.selfHostControl?.toObject?.() || doc.selfHostControl || {}), desiredRevision: (Number(doc.selfHostControl?.desiredRevision) || 0) + 1 };
  doc.lastActivity = new Date();
  await doc.save();
  const result = await partyReply(doc);
  return { ...result, party: await attachConfigSync(result.party,userId,{doc:doc.toObject(),fresh:true}) };
}
