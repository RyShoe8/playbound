"use strict";
const cache=new Map();
const plain=(s,n=200)=>typeof s==="string"?s.replace(/<[^>]*>/g," ").replace(/&amp;/g,"&").replace(/&quot;/g,'"').replace(/\s+/g," ").trim().slice(0,n):"";
const normalize=s=>plain(s).replace(/[™®]/g,"").normalize("NFKC").toLowerCase().trim();
const names=items=>Array.isArray(items)?items.slice(0,10).map(x=>plain(x?.name||x?.description||x)).filter(Boolean):[];
function media(url){
  if(typeof url!=="string"||url.length>2000)return null;
  try{
    const u=new URL(url.startsWith("//")?"https:"+url:url);
    if(u.protocol==="https:"&&!u.username&&!u.password&&!u.port&&/(^|\.)((steamstatic|gog-statics|gog)\.com|s-microsoft\.com)$/.test(u.hostname))return u.href;
  }catch{ /* Unrecognized store media. */ }
  return null;
}
async function details(slug,record,request=fetch){
  if(!record?.custom||!slug.startsWith("custom-"))return null;
  const match=/^custom-(steam|gog|xbox)-([a-z0-9]+)$/i.exec(slug);
  const exact=match&&((match[1]==="xbox"&&match[2].length===12)||/^[1-9]\d{0,15}$/.test(match[2]));
  const key=JSON.stringify([slug,record.title]);
  const hit=cache.get(key);
  if(hit&&Date.now()<hit.until)return hit.data;
  const get=async url=>{
    const res=await request(url,{redirect:"error",signal:AbortSignal.timeout(6000)});
    if(!res.ok)throw Error("Store information unavailable");
    return res.json();
  };
  let data;
  if(exact&&match[1]==="gog"){
    const g=await get("https://api.gog.com/products/"+match[2]+"?expand=description,screenshots&locale=en");
    if(String(g.id)!==match[2])return null;
    data={source:"GOG",summary:plain(g.description?.lead||g.description?.full,700),
      developers:names(g.developers),publishers:names(g.publishers),
      images:[g.images?.background,...(g.screenshots||[]).slice(0,5).map(x=>/^[a-f0-9]{16,80}$/i.test(x.image_id)?"https://images.gog-statics.com/"+x.image_id+".jpg":null)]};
  }else if(exact&&match[1]==="xbox"){
    const id=match[2].toUpperCase();
    const xbox=await get("https://displaycatalog.mp.microsoft.com/v7.0/products?bigIds="+id+"&market=US&languages=en-US");
    const local=xbox.Products?.find(x=>x.ProductId===id)?.LocalizedProperties?.[0];
    if(!local)return null;
    data={source:"Xbox",summary:plain(local.ShortDescription||local.Description,700),developers:names([local.DeveloperName]),
      publishers:names([local.PublisherName]),images:(local.Images||[]).filter(x=>["BoxArt","Screenshot","SuperHeroArt"].includes(x.ImagePurpose)).map(x=>x.Uri)};
  }else{
    let id=exact?match[2]:null;
    if(!id){
      const title=plain(record.title);
      if(!title||/[\\/:]/.test(title.slice(0,3))||/[\\/]/.test(title))return null;
      const found=await get("https://store.steampowered.com/api/storesearch/?cc=us&l=english&term="+encodeURIComponent(title));
      const hits=(found.items||[]).filter(x=>Number.isSafeInteger(x.id)&&x.id>0&&x.type==="app"&&normalize(x.name)===normalize(title));
      if(hits.length!==1)return null;
      id=String(hits[0].id);
    }
    const raw=await get("https://store.steampowered.com/api/appdetails?appids="+id+"&cc=us&l=english");
    const game=raw[id]?.data;
    if(String(game?.steam_appid)!==id||game.type!=="game"||(!exact&&normalize(game.name)!==normalize(record.title)))return null;
    data={source:exact?"Steam":"Steam · exact title match",summary:plain(game.short_description,700),genres:names(game.genres),
      developers:names(game.developers),publishers:names(game.publishers),release:plain(game.release_date?.date),
      images:[game.header_image,...(game.screenshots||[]).slice(0,5).map(x=>x.path_thumbnail)]};
  }
  data.images=data.images.map(media).filter(Boolean).slice(0,6);
  if(cache.size>=128)cache.delete(cache.keys().next().value);
  cache.set(key,{until:Date.now()+86400000,data});
  return data;
}
module.exports={details,media};
