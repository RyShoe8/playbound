// All inputs are viewer-visible. No recommendations persist outside this session.
export function partyPicks(games,social,limit=8){
  const friends=(social?.friends||[]).filter(f=>f.online);
  const shared=new Map(), playing=new Map();
  for(const f of friends){
    if(f.playing?.slug&&!playing.has(f.playing.slug))playing.set(f.playing.slug,f.username);
    for(const slug of new Set((f.sharedGames||[]).map(g=>g.slug)))shared.set(slug,(shared.get(slug)||0)+1);
  }
  const recent=new Set(social?.recentGames||[]);
  const tastes=new Set(games.filter(g=>recent.has(g.title)).flatMap(g=>g.genres||[]));
  const p=social?.preferences;
  const picks=[];
  for(const g of games){
    if(!g.party)continue;
    if(p?.mode==="games"&&!p.games?.includes(g.slug))continue;
    if(p?.mode==="genres"&&!g.genres?.some(x=>p.genres?.includes(x)))continue;
    const live=playing.get(g.slug), common=shared.get(g.slug)||0;
    const next=(g.genres||[]).find(x=>tastes.has(x));
    const reason=live?live+" is playing":common?common+" online "+(common===1?"friend has":"friends have")+" it":
      p?.mode==="games"?"On your play list":p?.mode==="genres"?"Matches your genres":
      recent.has(g.title)?"Recently played":next?"More "+next:g.count>0?g.count+" playing":"";
    if(!reason)continue;
    const score=(live?1000:0)+Math.min(common,12)*32+(recent.has(g.title)?22:next?12:0)+Math.min(10,Math.log2(1+(g.count||0)));
    picks.push({slug:g.slug,reason,score,genre:g.genres?.[0]});
  }
  picks.sort((a,b)=>b.score-a.score||a.slug.localeCompare(b.slug));
  const chosen=[],remaining=[],genres=new Map();
  for(const pick of picks){
    const n=genres.get(pick.genre)||0;
    if(pick.score<32&&pick.genre&&n>=2)remaining.push(pick);
    else{chosen.push(pick);genres.set(pick.genre,n+1);}
  }
  return chosen.concat(remaining).slice(0,limit);
}
