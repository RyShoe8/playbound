"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const {verify} = require("./verify-local-saves");

async function fixture(t) {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(),"pb-local-test-")));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  async function write(name, contents="original") {
    const target=path.join(root,name);
    await fs.mkdir(path.dirname(target),{recursive:true});
    await fs.writeFile(target,contents);
  }
  const run = (game,pause) => verify(game,root,pause,()=>path.join(root,"redirected"));
  return {root,write,run};
}
test("separate same-named anthology saves, refuse redirected writes",async t=>{
  const {write,run}=await fixture(t);
  await write("Cossacks - Back To War/dmcr.exe");
  const results=await run("cossacks-anthology",async()=>{
    for (const name of ["European Wars","Art Of War","Back To War"]) await write("Cossacks - "+name+"/quick.sav",name);
  });
  assert.equal(results.componentsChanged,3);
  assert.equal(results.separateRestore,true);
  const redirect=await run("cossacks-anthology",()=>write("redirected/Cossacks - Back To War/quick.sav","other"));
  assert.equal(redirect.redirected,1);
  assert.equal(redirect.separateRestore,false);
});
test("rider controls, stale data and unrelated files cannot qualify as progress",async t=>{
  const {root,write,run}=await fixture(t);
  await write("MCM2.EXE");
  await write("profile/test/test.prf");
  assert.equal((await run("motocross-madness-2",()=>write("control.ctl","custom"))).separateRestore,false);
  assert.equal((await run("motocross-madness-2",()=>write("profile/test/test.prf","race"))).separateRestore,true);
  assert.equal(await fs.readFile(path.join(root,"control.ctl"),"utf8"),"custom");
  await assert.rejects(run("motocross-madness-2",()=>write("profile/test/bad.prf")),/rider/);
});
test("checks the actual GOG task before observing a DOSBox save",async t=>{
  const {write,run}=await fixture(t);
  await write("DOSBOX/DOSBox.exe");
  await assert.rejects(run("slipstream-5000",()=>{}),/primary task/);
  await write("dosboxSlip5k.conf");
  await write("dosboxSlip5k_single.conf");
  await write("goggame-1207658953.info",JSON.stringify({gameId:"1207658953",playTasks:[
    {type:"FileTask",isPrimary:true,path:"DOSBOX\\DOSBox.exe",
      arguments:'-conf "..\\dosboxSlip5k.conf" -conf "..\\dosboxSlip5k_single.conf" -noconsole'}]}));
  assert.equal((await run("slipstream-5000",()=>write("SLIPSTRM.SAV"))).separateRestore,true);
});
for (const [game,exe,save] of [["caesar-iv","CaesarIV.exe","Data/Saved Games/rome.c4s"],
    ["slipstream-unity","Slipstream.exe","SLIPSTRM.SAV"],["cossacks-hd","dmcr.exe","city.sav"]]) {
  test(game+" round trip uses scratch space",async t=>{
    const {root,write,run}=await fixture(t);
    await write(exe);
    const result=await run(game,()=>write(save,"updated"));
    assert.equal(result.separateRestore,true);
    assert.equal(await fs.readFile(path.join(root,save),"utf8"),"updated");
    assert.equal((await run(game,async()=>{})).changed,0);
  });
}
