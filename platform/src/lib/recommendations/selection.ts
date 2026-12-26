export type Point = {lat:number; lon:number};
export function nearby(a:Point,b:Point) {
  const r=Math.PI/180;
  const hav=Math.sin((b.lat-a.lat)*r/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin((b.lon-a.lon)*r/2)**2;
  return 3959 * 2 * Math.asin(Math.sqrt(Math.min(1,hav))) <= 500;
}
export function commonGenres(a:string[],b:string[]) {
  const genres=new Set(b.map(s=>s.toLowerCase()));
  return [...new Set(a.filter(s=>genres.has(s.toLowerCase())))];
}
export type PickCard = {platforms?:string[];browserPlayable?:boolean;slug:string; title:string; edition?:string; cover?:string; reason:string; owned:boolean; friends:number; genres:string[]};
export function selectPicks(pool:PickCard[], mode:"similar"|"friends"|"library"="similar", hidden:string[]=[]) {
  const seen=new Set<string>();
  const list=pool.filter(g=>!hidden.includes(g.slug+(g.edition?":"+g.edition:"")));
  const games=list.filter(g=>!g.edition).sort((a,b)=> (mode==="friends"? b.friends-a.friends : 0) || (mode==="library"?Number(b.owned)-Number(a.owned):Number(a.owned)-Number(b.owned)));
  const editions=list.filter(g=>g.edition).sort((a,b)=>Number(b.owned)-Number(a.owned)||b.friends-a.friends);
  const result:PickCard[]=[];
  // Reserve one distinct parent only if a group can fit four other games.
  while(games.length) {
    const edition=editions.find(e=>!seen.has(e.slug) && games.filter(g=>!seen.has(g.slug)&&g.slug!==e.slug).length>=4);
    const batch=games.filter(g=>g.slug!==edition?.slug && !seen.has(g.slug)).slice(0,4);
    if(!batch.length)break;
    if(edition && batch.length===4)batch.push(edition);
    for(const g of batch){ if(!seen.has(g.slug))result.push(g); seen.add(g.slug); }
  }
  return result;
}
