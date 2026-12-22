import {expect,it} from "vitest";
import {launchSelection,selectedRevision} from "./launchSelection";
const room={_id:"one",leaderId:"captain",gameSlug:"game",editionSlug:"edition",modSlugs:["a","b"],hostMode:"public",publicServer:{id:"s",host:"example.invalid",port:1234}};
it("invalidates only meaningful choices and current launch attempts",()=>{
  const tag=launchSelection(room);
  expect(launchSelection({...room,updatedAt:new Date(),status:"ready",members:[{ready:true}],launchAttempt:"old",keepWorld:false})).toBe(tag);
  expect(launchSelection({...room,status:"playing",launchAttempt:"one"})).toBe(launchSelection({...room,status:"launching",launchAttempt:"one"}));
  for(const patch of [{_id:"other"},{leaderId:"other"},{gameSlug:"other"},{editionSlug:"other"},{modSlugs:["b","a"]},{hostMode:"self"},
    {publicServer:{...room.publicServer,port:2}},{publicServer:{...room.publicServer,protected:true}},{keepWorld:true},
    {savedWorldId:"world"},{hostingSource:"subscription"},{openRaMod:"ra"},{status:"playing",launchAttempt:"new"}])
    expect(launchSelection({...room,...patch})).not.toBe(tag);
});
it("keeps legacy requests working but rejects explicit malformed choices",async()=>{
  const read=(body:string)=>selectedRevision(new Request("http://localhost",{method:"POST",body}));
  for(const value of ["","{}"])expect(await read(value)).toBeUndefined();
  for(const value of ["invalid","null","[]",'{"selection":null}','{"selection":""}'])expect(await read(value)).toBeNull();
  expect(await read(JSON.stringify({selection:launchSelection(room)}))).toBe(launchSelection(room));
});
