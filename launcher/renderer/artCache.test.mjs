import test from "node:test";
import assert from "node:assert/strict";
import {createArtCache} from "./artCache.mjs";
import {partyPicks} from "../../platform/public/library-owned/picks.mjs";

test("artwork drops private URLs and evicts the least recently used entry by bytes",()=>{
 const cache=createArtCache({budget:800});
 const picture=src=>({src,naturalWidth:10,naturalHeight:10});
 const [a,b,c]=["a","b","c"].map(n=>picture("https://example.org/"+n));
 for(const url of ["file:///private","https://example.org/art?token=private","https://playbound.club/_next/image?url=https%3A%2F%2Fx.org%2Fa%3Fsig%3Dsecret"]){
   cache.remember(picture(url));assert.equal(cache.get(url),undefined);
 }
 cache.remember(a);cache.remember(b);assert.equal(cache.get(a.src),a);
 cache.remember(c);assert.equal(cache.get(b.src),undefined);
 cache.clear();assert.equal(cache.get(a.src),undefined);
});
test("party recommendations respect preferences and prioritize live friends over popularity",()=>{
 const games=["a","b","c","solo","d"].map(slug=>({slug,party:slug!=="solo",title:slug,genres:[slug==="c"?"Racing":"Strategy"],count:slug==="b"?5000:0}));
 const social={friends:[{online:true,username:"Sam",playing:{slug:"a"},sharedGames:[{slug:"d"},{slug:"solo"}]},{online:false,playing:{slug:"c"}}],preferences:{mode:"genres",genres:["Strategy"]}};
 const choices=partyPicks(games,social);
 assert.deepEqual(choices.map(x=>x.slug),["a","d","b"]);
 assert.equal(choices[0].reason,"Sam is playing");
 assert.deepEqual(partyPicks(games,{...social,preferences:{mode:"games",games:["b"]}}).map(x=>x.slug),["b"]);
 assert.deepEqual(partyPicks(games,null).map(x=>x.slug),["b"]);
});