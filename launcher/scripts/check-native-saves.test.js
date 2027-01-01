"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { compare } = require("./check-native-saves");

async function fixture(t) {
  const root=await fs.mkdtemp(path.join(os.tmpdir(),"pb-save-fixture-"));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const game=path.join(root,"game"), work=path.join(root,"work");
  await fs.mkdir(work);
  await fs.mkdir(path.join(game,"slots"),{recursive:true});
  const write=(name,content)=>fs.writeFile(path.join(game,name),content);
  const run=step=>compare(step,game,work);
  await write("controls.ini","original");
  await write("other.dat","unchanged");
  await write("slots/old.sav","old");
  return {game,work,write,run};
}

test("separate settings files are controls, never backups, even on the clean profile", async t => {
  const a = await fixture(t), b = await fixture(t);
  const settings = f => path.join(f.game, "controls.ini");
  const run = (phase, f = a) => compare(phase, path.join(f.game, "slots"), a.work, settings(f));
  await run("baseline");
  await a.write("controls.ini", "first profile bindings");
  await assert.rejects(compare("settings", path.join(a.game, "slots"), a.work), /same settings file/);
  await run("settings");
  await run("idle");
  await a.write("slots/old.sav", "checkpoint 1");
  await run("first");
  await a.write("slots/old.sav", "checkpoint 2");
  await a.write("controls.ini", "changed again");
  await assert.rejects(run("progress"), /stay stable/);
  await a.write("controls.ini", "first profile bindings");
  assert.deepEqual((await run("progress")).candidates, ["old.sav"]);
  const reading = await fs.readFile(path.join(a.work, "settings.json"), "utf8");
  assert.doesNotMatch(reading, /controls.ini|first profile bindings/);
  await assert.rejects(compare("clean", path.join(b.game, "slots"), a.work, settings(a)), /second profile/);
  await run("clean", b);
  await b.write("slots/old.sav", "checkpoint 2");
  await run("restored", b);
  await b.write("controls.ini", "first profile bindings");
  await assert.rejects(run("reopened", b), /preferences changed/);
  await b.write("controls.ini", "original");
  assert.equal((await run("reopened", b)).verifiedInGame, false);
});

test("rejects settings within the backup and excludes cartridge data and emulator memory from native checks", async t => {
  const a = await fixture(t);
  await assert.rejects(compare("baseline", a.game, a.work, path.join(a.game,"controls.ini")), /outside/);
  await a.run("baseline");
  await a.write("controls.ini","different");
  await a.run("settings");
  for (const ext of ["sfc","smc","neo","memcard","fs","srm","state1"]) await a.write("test."+ext,"private");
  await assert.rejects(a.run("progress"), /No independent progress/);
});

test("a new rider profile excludes control.ctl even when created alongside progress",async t=>{
  const {game,write,run}=await fixture(t);
  await run("baseline");
  await write("controls.ini","new");
  await run("settings");
  await fs.mkdir(path.join(game,"profile","rider"),{recursive:true});
  await write("profile/rider/control.ctl","new bindings");
  await write("profile/rider/rider.prf","race progress");
  const result=await run("progress");
  assert.deepEqual(result.candidates,["profile/rider/rider.prf"]);
  assert.equal(result.verifiedInGame,false);
});

test("clean restore uses only progress deltas and leaves the original profile intact",async t=>{
  const {game,work,write,run}=await fixture(t);
  await run("baseline");
  await write("controls.ini","new");
  await write("mixed.dat","key binding");
  await run("settings");
  await write("slots/old.sav","new progress");
  await write("slots/new.sav","chapter two");
  await write("mixed.dat","score plus controls");
  await write("settings.ini","volume");
  await write("samsho4.srm","emulator");
  await write("native.exe","game");
  await write("empty.dat","");
  const result=await run("progress");
  assert.deepEqual(result.candidates.sort(),["slots/new.sav","slots/old.sav"]);
  assert.equal(result.verifiedInGame,false);
  assert.equal(result.restored,2);
  assert.equal(await fs.readFile(path.join(game,"controls.ini"),"utf8"),"new");
  assert.equal(await fs.readFile(path.join(game,"slots/old.sav"),"utf8"),"new progress");
  assert.deepEqual((await fs.readdir(work)).sort(),["baseline.json","progress.json","settings.json"]);
  assert.doesNotMatch(await fs.readFile(path.join(work,"settings.json"),"utf8"),/key binding|original|unchanged/);
});

async function prepare(t) {
  const source = await fixture(t), target = await fixture(t);
  await source.run("baseline");
  await source.write("controls.ini","different binding");
  await source.run("settings");
  await source.write("slots/score.dat","new high score");
  await source.write("slots/old.sav","changed slot");
  await source.run("progress");
  const check = phase => compare(phase,target.game,source.work);
  return {source, target, check};
}

test("the second profile must receive the exact files and keep its own controls", async t=>{
  const {source, target, check}=await prepare(t);
  await assert.rejects(source.run("clean"),/second disposable/);
  await check("clean");
  await target.write("slots/score.dat","new high score");
  await assert.rejects(check("restored"),/incomplete/);
  await target.write("slots/old.sav","changed slot");
  await target.write("controls.ini","overwritten binding");
  await assert.rejects(check("restored"),/unrelated/);
  await target.write("controls.ini","original");
  await target.write("extra.cfg","added by mistake");
  await assert.rejects(check("restored"),/unrelated/);
  await fs.unlink(path.join(target.game,"extra.cfg"));
  const result=await check("restored");
  assert.equal(result.restored,2);
  assert.equal(result.verifiedInGame,false);
  assert.equal(await fs.readFile(path.join(target.game,"controls.ini"),"utf8"),"original");
  for (const name of ["progress","clean","restored"])
    assert.doesNotMatch(await fs.readFile(path.join(source.work,name+".json"),"utf8"),
      /original|changed slot|new high score|different binding/);
  await assert.rejects(check("restored"),/EEXIST/);
});

async function restoredFixture(t) {
  const pair=await prepare(t);
  await pair.check("clean");
  await pair.target.write("slots/old.sav","changed slot");
  await pair.target.write("slots/score.dat","new high score");
  await pair.check("restored");
  return pair;
}

test("reopening records modified slots without assuming a game loaded them",async t=>{
  const {source,target,check}=await restoredFixture(t);
  await target.write("slots/old.sav","updated play time");
  await target.write("other.dat","last session");
  const result=await check("reopened");
  assert.deepEqual(result.rewritten,["slots/old.sav"]);
  assert.equal(result.verifiedInGame,false);
  const evidence=await fs.readFile(path.join(source.work,"reopened.json"),"utf8");
  assert.doesNotMatch(evidence,/updated play time|new high score|last session|original/);
  await assert.rejects(check("reopened"),/EEXIST/);
});

test("a second launch can lose a restored slot or reset controls",async t=>{
  const {target,check}=await restoredFixture(t);
  await target.write("controls.ini","reset after launch");
  await assert.rejects(check("reopened"),/preferences changed/);
  assert.equal(await fs.readFile(path.join(target.game,"controls.ini"),"utf8"),"reset after launch");
  await target.write("controls.ini","original");
  await target.write("slots/score.dat","");
  await assert.rejects(check("reopened"),/became empty/);
  await fs.unlink(path.join(target.game,"slots/score.dat"));
  await assert.rejects(check("reopened"),/disappeared/);
});

test("reopened requires the same clean profile and intact restore evidence",async t=>{
  const {source,check}=await restoredFixture(t);
  const third=await fixture(t);
  await assert.rejects(compare("reopened",third.game,source.work),/same game folder/);
  const file=path.join(source.work,"restored.json");
  const reading=JSON.parse(await fs.readFile(file,"utf8"));
  reading.files=reading.files.filter(([key])=>key!=="slots/score.dat");
  await fs.writeFile(file,JSON.stringify(reading));
  await assert.rejects(check("reopened"),/incomplete/);
  await fs.unlink(file);
  await assert.rejects(check("reopened"),/ENOENT/);
});

test("an already synced profile or a missing control is not clean evidence",async t=>{
  const {target,check}=await prepare(t);
  await fs.unlink(path.join(target.game,"controls.ini"));
  await assert.rejects(check("clean"),/Set a control/);
  await target.write("controls.ini","different binding");
  await assert.rejects(check("clean"),/different from the source/);
  await target.write("controls.ini","personal");
  await target.write("slots/old.sav","changed slot");
  await assert.rejects(check("clean"),/already has/);
  await target.write("slots/score.dat","new high score");
  await assert.rejects(check("clean"),/already has/);
});

test("rejects nested profiles and clean evidence from a partial store sync",async t=>{
  const {source,target,check}=await prepare(t);
  await assert.rejects(compare("clean",path.join(source.game,"slots"),source.work),/outside the first/);
  await check("clean");
  const file=path.join(source.work,"clean.json");
  const clean=JSON.parse(await fs.readFile(file,"utf8"));
  const saved=JSON.parse(await fs.readFile(path.join(source.work,"progress.json"),"utf8"));
  clean.files.push(saved.files.find(([name])=>name==="slots/score.dat"));
  await fs.writeFile(file,JSON.stringify(clean));
  await target.write("slots/score.dat","new high score");
  await target.write("slots/old.sav","changed slot");
  await assert.rejects(check("restored"),/already has/);
  clean.files.push(clean.files[0]);
  await fs.writeFile(file,JSON.stringify(clean));
  await assert.rejects(check("restored"),/Duplicate/);
});
test("the restored reading is bound to the second profile",async t=>{
  const {source,check}=await prepare(t);
  const different=await fixture(t);
  await check("clean");
  await assert.rejects(compare("restored",different.game,source.work),/same game folder/);
});

test("rejects mixed profiles, overwrites, missing controls and settings-only changes",async t=>{
  const {game,work,write,run}=await fixture(t);
  await assert.rejects(compare("baseline",game,game),/outside/);
  await assert.rejects(run("settings"),/ENOENT/);
  await run("baseline");
  await assert.rejects(run("baseline"),/EEXIST/);
  await assert.rejects(compare("settings",path.join(game,"slots"),work),/same game folder/);
  await run("settings");
  await write("score.dat","new");
  await assert.rejects(run("progress"),/No settings change/);
  const other=await fixture(t);
  await other.run("baseline");
  await other.write("controls.ini","changed");
  await other.run("settings");
  await other.write("controls.ini","again");
  await assert.rejects(other.run("progress"),/No independent progress/);
});

test("a linked file cannot become a save candidate",async t=>{
  const {game,work,run}=await fixture(t);
  await fs.link(path.join(game,"controls.ini"),path.join(work,"other"));
  await assert.rejects(run("baseline"),/linked files/);
});

test("a repeated run excludes idle writes, one-time unlocks and settings",async t=>{
  const {run,write}=await fixture(t);
  await run("baseline");
  await write("controls.ini","new keys");
  await run("settings");
  await write("clock.dat","1");
  await run("idle");
  await assert.rejects(run("progress"),/ENOENT/);
  await write("clock.dat","2");
  await write("slots/old.sav","level one");
  await write("score.dat","20");
  await write("played.dat","yes");
  await write("controls.ini","custom");
  await run("first");
  await write("clock.dat","3");
  await write("slots/old.sav","level two");
  await write("score.dat","40");
  await write("controls.ini","custom again");
  await write("newfile.dat","late");
  const result=await run("progress");
  assert.deepEqual(result.candidates.sort(),["score.dat","slots/old.sav"]);
  assert.equal(result.restored,2);
  assert.equal(result.verifiedInGame,false);
});

test("a repeated run rejects volatile files and requires an idle reading first",async t=>{
  const {run,write}=await fixture(t);
  await run("baseline");
  await write("controls.ini","new");
  await run("settings");
  await assert.rejects(run("first"),/ENOENT/);
  await write("clock.dat","1");
  await run("idle");
  await write("clock.dat","2");
  await run("first");
  await write("clock.dat","3");
  await assert.rejects(run("progress"),/No independent progress/);
});

test("a moving clock alone cannot establish the repeat trial settings baseline",async t=>{
  const {run,write}=await fixture(t);
  await run("baseline");
  await write("clock.dat","1");
  await run("settings");
  await write("clock.dat","2");
  await run("idle");
  await write("score.dat","20");
  await run("first");
  await write("score.dat","50");
  await assert.rejects(run("progress"),/No settings change/);
});
