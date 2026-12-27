import {test} from "node:test";
import assert from "node:assert/strict";
import {installedCampaignBuilds} from "./campaignBuilds.js";
test("campaign inventory preserves release IDs and isolates missing or cold packages",()=>{
  const versions=installedCampaignBuilds("games",{
    openra:()=>({buildId:"release-20250330"}),
    "wolfenstein-enemy-territory":()=>({buildId:"2.86.2"}),
    cold:()=>{throw Error("incomplete installation");}
  });
  assert.deepEqual(versions,{openra:"release-20250330","wolfenstein-enemy-territory":"2.86.2",cold:null});
});

test("an archived game reports the build in its storage record without being restored",()=>{
  const missing=()=>{throw Error("missing");};
  const versions=installedCampaignBuilds("games",{xonotic:missing,openarena:()=>({buildId:"1.36"}),unvanquished:missing},(root,slug)=>{
    assert.equal(root,"games");
    assert.notEqual(slug,"openarena");
    return slug==="xonotic"?"0.8.6":null;
  });
  assert.deepEqual(versions,{xonotic:"0.8.6",openarena:"1.36",unvanquished:null});
});
