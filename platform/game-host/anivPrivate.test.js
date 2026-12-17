import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {anivAction,anivStatus} from "./anivControl.js";

test("customer launches cannot silently use the older shared ANEURISM helper",()=>{
  assert.equal(anivAction({customerOwned:false}),"run");
  for (const resourceLimits of [undefined,null,{}, {cpuMillis:1,memoryMiB:256},{cpuMillis:500,memoryMiB:8193}])
    assert.throws(()=>anivAction({customerOwned:true,resourceLimits}),/allocation/);
  assert.equal(anivAction({customerOwned:true,resourceLimits:{cpuMillis:1500,memoryMiB:2048}}),"run-customer");
});

test("ANEURISM ready state requires private runtime evidence for a customer",t=>{
  const cwd=fs.mkdtempSync(path.join(os.tmpdir(),"pb-private-aniv-"));
  t.after(()=>fs.rmSync(cwd,{recursive:true,force:true}));
  const room={cwd,customerOwned:true,pid:123};
  for(const runtimeUid of [undefined,0,12345]) {
    fs.writeFileSync(path.join(cwd,"aniv-status.json"),JSON.stringify({ready:true,pid:123,updatedAt:Date.now(),privateRuntime:!!runtimeUid,runtimeUid}));
    assert.equal(!!anivStatus(room),runtimeUid===12345);
    assert.ok(anivStatus({...room,customerOwned:false}));
  }
});
