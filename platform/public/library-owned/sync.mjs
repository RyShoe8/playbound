// Shared by the website and the packaged launcher. Only explicit edits are
// replayed. Reading a library on a second device must never undo a removal.
const valid=key=>/^[a-zA-Z0-9_.-]{1,180}$/.test(key)&&!["__proto__","constructor","prototype"].includes(key);
function clean(data){
  const out=Object.create(null);
  for(const [slug,m] of Object.entries(data||{})){
    if(!valid(slug)||!m)continue;
    const item={};
    if(typeof m.star==="boolean")item.star=m.star;
    if(typeof m.folder==="string")item.folder=m.folder.replace(/[\x00-\x1f]/g,"").trim().slice(0,36);
    if(Object.keys(item).length)out[slug]=item;
  }
  return out;
}
export function createShelf({owner,storage,request,notify,legacyKey}){
  const key="pb-shelf-"+owner, journal="pb-sync-v1-"+owner;
  const read=k=>{try{return JSON.parse(storage.getItem(k)||"null");}catch{return null;}};
  const saved=read(journal);
  let items=clean(saved?.items||read(key)||read(legacyKey));
  let pending=clean(saved?.pending),migrated=!!saved?.migrated;
  let lastRead=0;
  let active=false,again=false,stopped=false,failed=false;
  function publish(status){
    if(stopped)return;
    try{storage.setItem(journal,JSON.stringify({items,pending,migrated}));}
    catch{status="Local storage unavailable";}
    notify(items,status);
  }
  async function push(data,seed){
    const rows=Object.entries(data);
    for(let i=0;i<rows.length;i+=100){
      if(stopped)return;
      const batch=rows.slice(i,i+100);
      const result=await request({owner,seed,changes:batch.map(([slug,m])=>({slug,...m}))});
      if(result?.owner!==owner||!result.saved)throw Error("Sync failed");
      if(!seed)for(const [slug,m] of batch)if(pending[slug]===m)delete pending[slug];
    }
  }
  async function refresh(force=true){
    if(!force&&!failed&&Date.now()-lastRead<30000&&!Object.keys(pending).length)return;
    if(stopped||!request)return;
    if(active){again=true;return;}
    active=true;
    try{
      if(!migrated){await push(items,true);migrated=true;}
      const dirty=Object.keys(pending).length>0;
      await push(pending,false);
      if(stopped)return;
      const response=await request();
      if(response?.owner!==owner||!Array.isArray(response.items))throw Error("Sync failed");
      const fresh=clean(Object.fromEntries(response.items.map(m=>[m.slug,m])));
      for(const [slug,patch] of Object.entries(pending))fresh[slug]={...fresh[slug],...patch};
      if(stopped)return;
      lastRead=Date.now();items=fresh;
      publish(again?"Saving…":dirty||failed?"Synced to PlayBound":"");
      failed=false;
    }catch{failed=true;publish("Using local library · sync pending");}
    finally{active=false;if(again){again=false;void refresh();}}
  }
  function edit(slug,patch){
    const change=clean({[slug]:patch})[slug];
    if(!change||stopped)return;
    pending[slug]={...pending[slug],...change};
    items={...items,[slug]:{...items[slug],...change}};
    publish(request?"Saving…":"Saved on this device");
    return refresh();
  }
  return {get items(){return items;},loadLocal:()=>notify(items,""),edit,refresh,stop:()=>{stopped=true;}};
}
