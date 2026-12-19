// A one-shot request is bound to one player, leader and loadout, in memory only.
export function joinKey(party, userId) {
  if(!party?.id || !userId || !party.leaderId || String(party.leaderId)===String(userId) ||
     !party.gameSlug || party.status==="ended" || party.importedSlug || party.couch?.enabled ||
     party.hostMode==="couch" || party.couchOnlyGames?.includes(party.gameSlug)) return null;
  const sync=party.configSync;
  const me=party.members?.find(m=>String(m.userId)===String(userId));
  const files=sync?.members?.find(m=>String(m.userId)===String(userId));
  if(!me?.ready || !files?.hasGame || (sync.editionSlug && sync.editionSlug!=="__base__" && !files.hasEdition) ||
    files.missingMods?.length || files.versionGaps?.length) return null;
  return JSON.stringify([party.id,String(userId),String(party.leaderId),party.gameSlug,
    party.editionSlug,sync.editionSlug,party.hostMode,party.modSlugs||[],sync.modSlugs||[]]);
}
export function joinIntent(){
  let request;
  function clear(){request=null;}
  function armed(party,user,now=Date.now()){
    if(!request)return false;
    if(now>=request.until||request.key!==joinKey(party,user))clear();
    return Boolean(request);
  }
  function arm(party,user,now=Date.now()){
    const key=joinKey(party,user);
    request=key?{key,until:now+15*60*1000}:null;
    return Boolean(request);
  }
  function consume(party,user){
    if(!armed(party,user)||!["launching","playing"].includes(party.status))return false;
    clear();return true;
  }
  return {arm,armed,consume,clear};
}
