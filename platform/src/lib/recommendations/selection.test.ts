import { expect,it } from "vitest";
import { nearby, commonGenres, selectPicks, type PickCard } from "./selection";
it("uses only matching genres and a 500 mile radius across the date line",()=>{
  expect(commonGenres(["RTS","FPS"],["rts"])).toEqual(["RTS"]);
  expect(nearby({lat:0,lon:179},{lat:0,lon:-179})).toBe(true);
  expect(nearby({lat:0,lon:0},{lat:7.3,lon:0})).toBe(false);
});
const pool:PickCard[]=Array.from({length:13},(_,n)=>({slug:String(n),title:String(n),reason:"",genres:[],friends:n,owned:n>10}));
it("schedules eligible owned editions without repeating parents or padding",()=>{
  const result=selectPicks([...pool,...pool.map(g=>({...g,edition:"remix"}))]);
  expect(result.map((g,i)=>g.edition?i:null).filter(n=>n!==null)).toEqual([4,9]);
  expect(result[4].owned).toBe(true);
  expect(new Set(result.map(g=>g.slug)).size).toBe(13);
});
it("preserves distinct games when several rows identify the same parent", () => {
  const duplicates = [pool[0], pool[0], ...pool.slice(1, 4), { ...pool[0], edition: "extra" }];
  expect(selectPicks(duplicates).map(game => game.slug)).toEqual(["0", "1", "2", "3"]);
});
it("personalizes locally and persists a hidden choice by exact key",()=>{
  expect(selectPicks(pool,"friends",["12"])[0].slug).toBe("11");
  expect(selectPicks(pool,"library")[0].owned).toBe(true);
});
