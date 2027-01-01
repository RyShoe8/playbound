"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const vm=require("node:vm");
const {normalizedVersion,shouldUpdateEdition}=require("./autoUpdate");
const main=fs.readFileSync(path.join(__dirname,"../main.js"),"utf8");
const code=main.slice(main.indexOf("let updateReview,"),main.indexOf("async function downloadNewerThan("));

function setup(){
  const record={version:"1.0",exe:"demo.exe",dir:"game"};
  const state={demo:{editions:{blue:record}}};
  const target={versionLabel:"2.0",kind:"direct-zip",approxSize:"40 MB"};
  const installs=[];
  const context={
    require:id=>id==="./services/systemPackageInstall"?{WRAPPER:"package"}:require(id),console,autoUpdateRunning:false,activeInstallTask:null,activeLaunches:new Map(),
    experience:{playing:()=>false,running:()=>false,transfer:{canUpdate:()=>true},deferDuringPlay:()=>false},
    entryTitleFor:()=>"Demo",loadState:()=>state,saveState:()=>{},ensureGameInstallRecord:x=>x,
    saveOperationGuard:{isBusy:()=>false},exeOnDisk:()=>true,isPlayBoundManagedInstallDir:()=>true,
    catalogEntryFromEdition:x=>x,catalogEntry:()=>null,resolveEditionForInstall:async()=>target,
    normalizedVersion,shouldUpdateEdition,flatpakInstall:{WRAPPER:"wrapper"},path,
    AUTO_UPDATE_KINDS:["direct-zip"],remoteAutoUpdatesAllowed:async()=>true,
    fs:{promises:{statfs:async()=>({bavail:1e10,bsize:1})}},hasManifest:()=>true,
    libraryCare:{inspect:async()=>({bytes:1024})},setCarryPlayerFiles:()=>{},backgroundInstallActive:false,
    installGame:async(...args)=>{installs.push(args);return {status:"installed"};},takeRollbackDir:()=>null,
    notifyUpdated:()=>{},telemetry:{editionUpdated:()=>{}},editionInfoFor:()=>{},
  };
  const run=vm.runInNewContext(code+";reviewedUpdates",context);
  return {record,state,target,installs,context,preview:()=>run("update-preview"),apply:id=>run("update-reviewed",{id})};
}
test("only the reviewed version can run, once, through the normal installer",async()=>{
  const app=setup();
  const batch=await app.preview();
  assert.equal(batch.rows[0].eligible,true);
  assert.equal(batch.rows[0].fingerprint,undefined);
  assert.equal(app.record.autoUpdateTriedTo,undefined);
  assert.equal(app.installs.length,0);
  const result=await app.apply(batch.id);
  assert.equal(result.rows[0].reason,"Updated");
  assert.deepEqual(app.installs,[["demo","game","blue"]]);
  await assert.rejects(app.apply(batch.id),/again/);
});
test("changes after review and insufficient disk never start a bulk update",async()=>{
  for(const change of [
    app=>app.target.versionLabel="3",
    app=>app.record.dir="changed",
    app=>app.record.importedExisting=true,
    app=>app.context.activeLaunches.set("demo",{}),
    app=>app.state.__mods__={mod:{baseGameSlug:"demo"}},
    app=>app.context.libraryCare.inspect=async()=>{throw Error("Modified files");},
    app=>app.context.fs.promises.statfs=async()=>({bavail:3,bsize:1})
  ]){
    const app=setup(), batch=await app.preview();
    change(app);
    const result=await app.apply(batch.id);
    assert.equal(result.rows[0].eligible,false);
    assert.equal(app.installs.length,0);
    assert.equal(app.record.autoUpdateTriedTo,undefined);
  }
});
