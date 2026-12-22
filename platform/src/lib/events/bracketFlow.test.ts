import {it,expect} from "vitest";
import {seedOrder,validateScore} from "./bracketHelpers";
it("distributes all byes and separates the two top seeds",()=>{
  for(let n=2;n<=256;n++){
    const order=seedOrder(n);
    expect(order.filter(Boolean).sort((a,b)=>Number(a)-Number(b))).toEqual(Array.from({length:n},(_,i)=>i+1));
    expect(order[0]).toBe(1);
    expect(order[order.length/2]).toBe(2);
    for(let i=0;i<order.length;i+=2)if(!order[i+1])expect(order[i]).toBeLessThanOrEqual(order.length-n);
  }
  expect(seedOrder(5)).toEqual([1,null,4,5,2,null,3,null]);
});
it("rejects inconsistent, partial and invalid match scores",()=>{
  expect(validateScore("a","b","a",null,null)).toBeNull();
  expect(validateScore("a","b","b",0,2)).toBeNull();
  for(const n of [null,1,3,-1,0.1,NaN])expect(validateScore("a","b","a",1,n)).toBeTruthy();
  expect(validateScore("a","b","c",2,0)).toBeTruthy();
});
