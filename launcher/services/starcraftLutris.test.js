const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {EventEmitter} = require("node:events");
const {applies, installed, discover, launch} = require("./starcraftLutris");

function fixture(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "pb-lutris-"));
  t.after(() => fs.rmSync(directory, {recursive:true,force:true}));
  const root = path.join(directory,"drive_c","Program Files (x86)");
  const row = {directory,slug:"starcraft",id:41,runner:"wine"};
  const store = path.join(root,"Battle.net","Battle.net.exe");
  const exe = path.join(root,"StarCraft","x86_64","StarCraft.exe");
  for (const f of [store,exe]) {
    fs.mkdirSync(path.dirname(f), {recursive:true});
    fs.writeFileSync(f,"fixture");
  }
  return {row,store,exe};
}
test("only the Linux StarCraft Battle.net Lutris route applies",()=>{
  const entry = {slug:"starcraft",kind:"external",urlLinux:"https://lutris.net/games/starcraft/"};
  assert.ok(applies(entry,"linux"));
  assert.ok(!applies(entry,"win32"));
  for(const change of [{slug:"starcraft-ii"},{editionSlug:"mod"},{steamAppId:"12"},{urlLinux:"https://example.org"}])
    assert.ok(!applies({...entry,...change},"linux"));
});
test("requires both binaries in the same prefix", t=>{
  const {row,exe,store} = fixture(t);
  assert.equal(installed([row]).exe,exe);
  fs.truncateSync(exe);
  assert.equal(installed([row]),null);
  fs.writeFileSync(exe,"valid");
  fs.unlinkSync(store);
  assert.equal(installed([row]),null);
});
test("rejects ambiguous, invalid, and unrelated records", t=>{
  const {row,exe}=fixture(t);
  assert.equal(installed([row,{...row,id:42}]),null);
  for(const change of [{slug:"starcraft-ii"},{runner:"linux"},{id:"41;exit"},{directory:"."}])
    assert.equal(installed([{...row,...change}]),null);
  assert.equal(installed([row],exe+".old"),null);
});
test("only passes the current numeric Lutris id to the native runner",async t=>{
  const {row,exe}=fixture(t);
  const find = file=>discover(file,async (cmd,args)=>{
    assert.deepEqual(args,["--list-games","--installed","--json"]);
    return {stdout:JSON.stringify([row])};
  },"/usr/bin/lutris");
  await launch(exe,find,(cmd,args)=>{
    assert.equal(cmd,"/usr/bin/lutris");
    assert.deepEqual(args,["lutris:rungameid/41"]);
    const child = new EventEmitter();
    child.unref=()=>{};
    process.nextTick(()=>child.emit("spawn"));
    return child;
  });
  await assert.rejects(launch(exe+".old",find),/could not match/);
  assert.equal(await discover(null,async()=>({stdout:"invalid"}),"/usr/bin/lutris"),null);
});
