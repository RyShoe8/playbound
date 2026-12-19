// Keep recently decoded artwork above Chromium's HTTP cache. Do not keep
// personalized artwork lookups, signed URLs or local file paths here.
export function createArtCache({limit=24,budget=12*1024*1024}={}){
  const saved=new Map();
  let total=0;
  function eligible(src){
    try{
      const url=new URL(src);
      if(url.protocol!=="https:"||url.username||url.password||url.port||url.hash)return false;
      if(!url.search)return true;
      if(url.hostname!=="playbound.club"||url.pathname!=="/_next/image")return false;
      const nested=new URL(url.searchParams.get("url"));
      return nested.protocol==="https:"&&!nested.search&&!nested.hash&&!nested.username&&!nested.password;
    }catch{return false;}
  }
  function get(src){
    const hit=saved.get(src);
    if(!hit)return;
    saved.delete(src);
    if(hit.until<=Date.now()){total-=hit.size;return;}
    saved.set(src,hit);
    return hit.image;
  }
  function remember(image){
    const src=image.currentSrc||image.src;
    const size=image.naturalWidth*image.naturalHeight*4;
    if(!size||size>budget||!eligible(src)||get(src))return;
    const reference=image.cloneNode?image.cloneNode(false):image;
    saved.set(src,{image:reference,size,until:Date.now()+600000});
    total+=size;
    while(total>budget||saved.size>limit){
      const first=saved.keys().next().value;
      total-=saved.get(first).size;saved.delete(first);
    }
  }
  function warm(images){
    const batch=[...images].filter(i=>!i.complete&&eligible(i.src)&&!get(i.src)).slice(0,5);
    for(const image of batch){
      if(!image.isConnected||document.hidden||navigator.connection?.saveData)break;
      image.fetchPriority="low";image.loading="eager";
    }
  }
  function clear(){saved.clear();total=0;}
  return {remember,get,warm,clear};
}
export const covers=createArtCache();
