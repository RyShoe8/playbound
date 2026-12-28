import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { once } from "node:events";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { recipes } from "./recipes.js";
import { control, fixedRecipe, forgeGames, roomPlan, serve } from "./forgeControl.js";
import { stamp, readiness, unchanged, inventory, requireIdle, report } from "./forgeRuntime.js";

const require = createRequire(import.meta.url);
const policy = require("./network/room-ports.json");
const native = require("../../launcher/services/selfHosted/games.json");

test("Forge never offers more places than the fixed Stratis mission supports", () => {
  const plan = players => roomPlan("arma-3", {"arma-3": {players}});
  assert.equal(plan(16).settings.maxPlayers,10);
  assert.equal(plan(6).settings.maxPlayers,6);
  assert.throws(() => plan(17),/allocation/);
  assert.equal(plan(16).settings.maxPlayers, require("../../launcher/services/selfHosted/forgeGames.json")["arma-3"].max);
});

function fixture(qualification = false) {
  const config = Object.fromEntries(Object.keys(forgeGames).map(key => [key, {players:6,approved:true}]));
  const rooms = new Map(), launches = [];
  const hooks = {
    config, qualification, available: () => true, find: id => rooms.get(id),
    healthy: room => room.ready, metrics: () => ({available:false}),
    async start(plan) {
      const spec = fixedRecipe(recipes[plan.gameSlug], plan.gameSlug, plan.editionSlug);
      const room = { ...plan, port: spec.portStart, ready:true };
      rooms.set(plan.communityServerId, room);
      launches.push(plan);
      return {room};
    },
    async stop(room) { rooms.delete(room.communityServerId); },
  };
  return { config, hooks, rooms, launches };
}

test("every optional game owns one distinct in-range reservation and exact public endpoints", () => {
  const occupied = new Set();
  for (const spec of Object.values(native))
    for(let i=0; i<(spec.rooms??10); i++) occupied.add(spec.port+i);
  const ids = new Set();
  const {config} = fixture();
  for (const [key, spec] of Object.entries(forgeGames)) {
    const recipe = fixedRecipe(recipes[spec.recipe], spec.recipe, key.split(":")[1]);
    assert.equal(recipe.portStart, spec.port);
    const net = policy[spec.recipe];
    assert.equal((spec.port - net.first) % net.stride, 0, key);
    assert.ok(spec.port >= net.first && spec.port <= net.last, key);
    for (const name of net.public) {
      assert.match(name,/^(udp|tcp)(\+\d+)?$/);
      assert.ok(Number(name.split("+")[1] || 0) < spec.span);
    }
    for(let p=spec.port; p<=recipe.portEnd; p++) {
      assert.ok(!occupied.has(p), key + " overlaps " + p);
      occupied.add(p);
    }
    const plan = roomPlan(key, config);
    assert.equal(plan.customerOwned,true);
    assert.match(plan.communityServerId, /^[a-f\d]{24}$/);
    assert.ok(!ids.has(plan.communityServerId));
    ids.add(plan.communityServerId);
  }
});

test("every qualification uses the correct recipe and edition twice and shuts down", async () => {
  const {hooks, launches, rooms} = fixture(true);
  const session = control(hooks);
  for(const [key, spec] of Object.entries(forgeGames)) {
    await session.qualify(key);
    assert.equal(rooms.size,0);
    assert.equal(launches.at(-1).gameSlug, spec.recipe);
    assert.equal(launches.at(-1).editionSlug, key.split(":")[1] ?? "");
  }
  assert.equal(launches.length,Object.keys(forgeGames).length*2);
});

test("missing packages, unapproved games, injected control options and occupied IDs fail closed", async () => {
  const {hooks, config, rooms} = fixture();
  config.trackmania.approved = false;
  hooks.available = plan => plan.gameSlug !== "triplea";
  const {request} = control(hooks);
  const list = (await request({action:"games"})).games;
  for(const game of ["trackmania","triplea","constructor","unknown"]) {
    assert.ok(!list.includes(game));
    await assert.rejects(request({action:"start",game}));
  }
  for(const action of ["configure","kick","backup","restore","map"])
    await assert.rejects(request({action,game:"triplea"}));
  await assert.rejects(request({action:"start",game:"triplea",port:22}));
  rooms.set(roomPlan("triplea",config).communityServerId,{customerOwned:false,gameSlug:"triplea",port:3303});
  await assert.rejects(request({action:"stop",game:"triplea"}));
  assert.equal(rooms.size,1);
});

test("changing the local engine or allocation invalidates qualification", t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),"forge-check-"));
  t.after(() => fs.rmSync(root,{recursive:true,force:true}));
  const file = path.join(root,"server");
  const {config} = fixture();
  fs.writeFileSync(file,"test",{mode:0o755});
  const plan = roomPlan("trackmania",config);
  const before = stamp("trackmania",plan,file);
  config.trackmania.players = 4;
  assert.notEqual(stamp("trackmania",roomPlan("trackmania",config),file),before);
  fs.appendFileSync(file,"updated");
  assert.notEqual(stamp("trackmania",plan,file),before);
});

test("Python connector and local socket agree on every private game", {skip:process.platform!=="linux"}, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),"forge-wire-"));
  const socket = path.join(root,"control");
  const {hooks,rooms} = fixture();
  const server = serve(control(hooks).request,socket);
  t.after(() => { server.close(); fs.rmSync(root,{recursive:true,force:true}); });
  await once(server,"listening");
  await promisify(execFile)("python3",["-B","-c",`
import connector as c, pathlib,sys,uuid,time
c.FORGE_SOCKET=sys.argv[1]
c.STATE=pathlib.Path(c.FORGE_SOCKET).parent
assert set(c.forge({'action':'games'})['games'])==set(c.FORGE)
for key, spec in c.FORGE.items():
 def run(action, **kw):
  return c.execute(dict(key=str(uuid.uuid4()),payload=dict(action=action,game=key,room=1,**kw)))
 for action in ['start','restart','stop']:
  result=run(action)
  for _ in range(50):
   if result.get('phase') not in ('starting','stopping'): break
   time.sleep(.001)
   result=run('status')
  assert 'phase' not in result and result['port']==spec['port'] and result['online']==(action!='stop')
 try: run('start',limit=42)
 except ValueError: pass
 else: raise AssertionError(key)
`,socket], {cwd:fileURLToPath(new URL("../../launcher/services/selfHosted/", import.meta.url))});
  assert.equal(rooms.size,0);
});

test("a changed engine blocks restart but the running game can still stop", async () => {
  const { hooks, rooms, config } = fixture();
  let verified = true;
  hooks.available = () => verified;
  const { request } = control(hooks);
  await hooks.start(roomPlan("triplea", config));
  verified = false;
  assert.deepEqual(await request({game:"triplea",action:"status"}),{port:3303,online:false,phase:"blocked"});
  await assert.rejects(request({game:"triplea",action:"restart"}), /qualification/);
  assert.equal(rooms.size, 1);
  await request({game:"triplea",action:"stop"});
  assert.equal(rooms.size, 0);
});

test("private occupancy is bounded and remains unknown when local queries fail", async () => {
  const { hooks, config } = fixture();
  await hooks.start(roomPlan("triplea",config));
  const status = {action:"status",game:"triplea"};
  const {request} = control({...hooks,occupancy:async () => ({players:4,bots:0,secret:"private"})});
  assert.deepEqual(await request(status),{port:3303,online:true,players:4,bots:0});
  for (const occupancy of [() => {throw Error("timeout");}, () => ({players:-1,bots:Infinity})])
    assert.deepEqual(await control({...hooks,occupancy}).request(status),{port:3303,online:true});
});

test("offline checks distinguish incomplete, changed and ready profiles without disclosing settings", t => {
  const {config} = fixture();
  const root = fs.mkdtempSync(path.join(os.tmpdir(),"forge-state-"));
  t.after(() => fs.rmSync(root,{recursive:true,force:true}));
  const file = path.join(root,"server");
  const evidence = () => path.join(root,"checked");
  const inspect = (key,plan) => stamp(key,plan,file,root);
  const state = () => readiness("trackmania",config,inspect,evidence);
  assert.equal(state(),"package missing or inaccessible");
  fs.writeFileSync(file,"server",{mode:0o755});
  assert.equal(state(),"qualification required");
  fs.writeFileSync(evidence(),inspect("trackmania",roomPlan("trackmania",config)));
  config.trackmania.approved = false;
  assert.equal(state(),"awaiting approval");
  config.trackmania.approved = true;
  assert.equal(state(),"awaiting approval");
  config.trackmania.approvedBuild = fs.readFileSync(evidence(),"utf8");
  assert.equal(state(),"ready");
  fs.appendFileSync(file,"new build");
  assert.equal(state(),"qualification expired");
  fs.writeFileSync(evidence(),inspect("trackmania",roomPlan("trackmania",config)));
  assert.equal(state(),"awaiting approval");
  const rows = report({trackmania:config.trackmania},inspect,evidence);
  assert.equal(rows.filter(row=>row.state==="awaiting approval").length,1);
  assert.ok(rows.every(row=>Object.keys(row).join()==="key,state"));
  // Windows ignores POSIX execute bits. Simulate a missing engine there.
  if (process.platform==="win32") fs.unlinkSync(file);
  else fs.chmodSync(file,0o644);
  assert.equal(state(),"package missing or inaccessible");
});

test("approval changes only revoke the affected game and unreadable config fails closed", () => {
  const {config} = fixture();
  const updated = structuredClone(config);
  updated.trackmania.approved = false;
  assert.equal(unchanged("trackmania",config,()=>updated),false);
  assert.equal(unchanged("triplea",config,()=>updated),true);
  delete updated.trackmania;
  assert.equal(unchanged("trackmania",config,()=>updated),false);
  assert.equal(unchanged("trackmania",config,()=>{throw Error();}),false);
});

test("inventory covers every private package including isolated and compatibility runtimes", t => {
  for (const key of Object.keys(forgeGames)) {
    const item = inventory(key);
    assert.ok(item.candidates.length && item.candidates.every(path.isAbsolute),key);
  }
  assert.match(inventory("trackmania").candidates[0],/trackmania/);
  const root = fs.mkdtempSync(path.join(os.tmpdir(),"forge-image-"));
  t.after(() => fs.rmSync(root,{recursive:true,force:true}));
  const file = path.join(root,"enshrouded_server.exe");
  fs.writeFileSync(file,"image",{mode:0o644});
  assert.ok(stamp("trackmania",roomPlan("trackmania",fixture().config),file,root));
});

test("Platinum uses its licensed image and a changed companion file revokes qualification", t => {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"forge-platinum-"));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const key="soldier-of-fortune-platinum-edition";
  const plan=roomPlan(key,fixture().config);
  const [image]=inventory(key).candidates;
  assert.match(image,/win107f[/\\]SoF\.exe$/);
  const folder=path.join(root,key,"win107f");
  fs.mkdirSync(path.join(folder,"base"),{recursive:true});
  const file=path.join(folder,"SoF.exe");
  fs.writeFileSync(file,"image",{mode:0o644});
  assert.throws(()=>stamp(key,plan,file,root));
  for (const name of ["gamex86.dll","player.dll","pak0.pak"])
    fs.writeFileSync(path.join(folder,"base",name),"fixture");
  const before=stamp(key,plan,file,root);
  fs.appendFileSync(path.join(folder,"base","pak0.pak"),"modified");
  assert.notEqual(stamp(key,plan,file,root),before);
});

test("maintenance requires empty, readable room registries even after a service stop", t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"forge-idle-"));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  requireIdle(root);
  fs.mkdirSync(path.join(root,"state"));
  for (const name of ["managed-rooms.json","party-rooms.json"]) {
    const file=path.join(root,"state",name);
    for (const value of ["{}", "[{}]", "{"]) {
      fs.writeFileSync(file,value);
      assert.throws(()=>requireIdle(root));
    }
    fs.writeFileSync(file,"[]");
    requireIdle(root);
  }
});
