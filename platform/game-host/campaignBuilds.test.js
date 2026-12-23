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
