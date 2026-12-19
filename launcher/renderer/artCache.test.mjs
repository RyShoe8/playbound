import test from "node:test";
import assert from "node:assert/strict";
import {createArtCache} from "./artCache.mjs";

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
