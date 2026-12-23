import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {retainReplay} from "./campaignRooms.js";

test("only consenting OpenRA missions can hand off a recording and survive cleanup",t=>{
  const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),"pb-recaps-")));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const file=path.join(root,"test.orarep"),spool=path.join(root,"spool");
  fs.writeFileSync(file,"original recording");
  const spec={attempt:"a".repeat(32),gameSlug:"openra"};
  assert.equal(retainReplay(spec,file,spool),false);
  spec.recapEvent="b".repeat(24);
  assert.equal(retainReplay({...spec,attempt:"../test"},file,spool),false);
  assert.equal(retainReplay({...spec,gameSlug:"factorio"},file,spool),false);
  assert.equal(retainReplay(spec,file,spool),true);
  assert.equal(retainReplay(spec,file,spool),false);
  fs.unlinkSync(file);
  const held=path.join(spool,fs.readdirSync(spool)[0]);
  assert.equal(fs.readFileSync(held,"utf8"),"original recording");
  assert.equal(fs.statSync(held).nlink,1);
});

test("a full spool leaves the recorded game untouched",t=>{
  const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),"pb-spool-")));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const file=path.join(root,"record.orarep"),spool=path.join(root,"spool");
  fs.mkdirSync(spool);
  for(let i=0;i<32;i++)fs.writeFileSync(path.join(spool,i+".orarep"),"held");
  fs.writeFileSync(file,"score");
  assert.equal(retainReplay({attempt:"a".repeat(32),gameSlug:"openra",recapEvent:"b".repeat(24)},file,spool),false);
  assert.equal(fs.readdirSync(spool).length,32);
  assert.equal(fs.statSync(file).nlink,1);
  assert.equal(fs.readFileSync(file,"utf8"),"score");
});
