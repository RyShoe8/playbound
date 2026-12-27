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
  const seen = new Set<string>();
  const excluded = new Set(hidden);
  const list=pool.filter(g=>!excluded.has(g.slug+(g.edition?":"+g.edition:"")));
  const games=list.filter(g=>!g.edition).sort((a,b)=> (mode==="friends"? b.friends-a.friends : 0) || (mode==="library"?Number(b.owned)-Number(a.owned):Number(a.owned)-Number(b.owned)));
  const editions=list.filter(g=>g.edition).sort((a,b)=>Number(b.owned)-Number(a.owned)||b.friends-a.friends);
  const result: PickCard[] = [];
  // Preserve the first ranked base row for each game. Reserve the highest
  // ranked edition only if four other distinct titles still fit.
  const remaining = new Map<string, PickCard>();
  for (const game of games) if (!remaining.has(game.slug)) remaining.set(game.slug, game);
  for (const edition of editions) {
    if (seen.has(edition.slug)) continue;
    if (remaining.size - Number(remaining.has(edition.slug)) < 4) {
      if (remaining.size < 4) break;
      continue;
    }
    remaining.delete(edition.slug);
    let slots = 4;
    for (const [slug, game] of remaining) {
      remaining.delete(slug);
      seen.add(slug);
      result.push(game);
      if (--slots === 0) break;
    }
    result.push(edition);
    seen.add(edition.slug);
  }
  return result.concat([...remaining.values()]);
}
