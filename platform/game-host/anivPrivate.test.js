import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {anivAction,anivStatus} from "./anivControl.js";

import {validAnivEnvelope, anivDirectory} from "./anivControl.js";
import {createWorldBackup, restoreWorldBackup, worldDataDirectory} from "./dedicatedDataBackups.js";

test("private registration is required and unrelated to world snapshots", t=>{
  assert.ok(validAnivEnvelope(Buffer.alloc(462).toString("base64")));
  for (const value of [undefined, "", "0".repeat(32), "x".repeat(615)]) assert.equal(validAnivEnvelope(value),false);
  const home = fs.mkdtempSync(path.join(os.tmpdir(),"aniv-restore-"));
  t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
  const id="a".repeat(24), game="aneurism-iv";
  const room=anivDirectory(id,path.join(home,"aneurism-iv-servers"));
  const dir=worldDataDirectory(id,game,home);
  assert.equal(dir,path.join(room,"data"));
  fs.mkdirSync(dir,{recursive:true});
  const file=path.join(dir,"save.dat");
  fs.writeFileSync(file,"before");
  fs.writeFileSync(path.join(room,"gslt.txt"),"dummy");
  const backup=createWorldBackup(id,game,3,home);
  assert.equal(backup.files,1);
  fs.writeFileSync(file,"after");
  assert.throws(()=>restoreWorldBackup("b".repeat(24),game,backup.id,3,home));
  assert.ok(restoreWorldBackup(id,game,backup.id,3,home).beforeRestoreSaved);
  assert.equal(fs.readFileSync(file,"utf8"),"before");
  assert.equal(fs.readFileSync(path.join(room,"gslt.txt"),"utf8"),"dummy");
});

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
