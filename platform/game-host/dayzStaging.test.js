import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { checkDayzDepot, prepareDayzRoom, dayzStatus } from "./tools/dayz-private-smoke.mjs";

function temporary(t) {
  const dir=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),"pb-dayz-test-")));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return dir;
}

test("DayZ requires a complete server depot and the Chernarus mission", t=>{
  const root=temporary(t);
  const mission=path.join(root,"mpmissions/dayzOffline.chernarusplus");
  fs.mkdirSync(path.join(mission,"db"),{recursive:true});
  fs.mkdirSync(path.join(root,"steamapps"));
  const manifest=path.join(root,"steamapps/appmanifest_223350.acf");
  fs.writeFileSync(manifest,'"appid" "223350"\n"StateFlags" "4"\n"buildid" "333"');
  fs.writeFileSync(path.join(root,"DayZServer"),"fixture",{mode:0o755});
  assert.throws(()=>checkDayzDepot(root));
  fs.writeFileSync(path.join(mission,"init.c"),"fixture");
  const types=path.join(mission,"db/types.xml");
  fs.writeFileSync(types,"");
  assert.throws(()=>checkDayzDepot(root),/stock/);
  fs.writeFileSync(types,"<types/>");
  assert.deepEqual(checkDayzDepot(root),{buildId:"333"});
  fs.writeFileSync(manifest,'"appid" "221100"\n"StateFlags" "4"\n"buildid" "333"');
  assert.throws(()=>checkDayzDepot(root),/another app/);
});

test("private DayZ test rooms have separate storage, non-reused secrets and no public launcher options",t=>{
  const root=temporary(t);
  const homes=[6,12].map(n=>path.join(root,String(n)));
  const configs = homes.map((home,i)=>{
    const slots=[6,12][i];
    const args=prepareDayzRoom(home,slots);
    const file=path.join(home,"serverDZ.cfg");
    const config=fs.readFileSync(file,"utf8");
    assert.ok(args.includes("-storage="+path.join(home,"storage")));
    assert.ok(args.includes("-profiles="+path.join(home,"profiles")));
    assert.ok(args.includes("-adminlog"));
    assert.match(config,/verifySignatures = 2;/);
    assert.match(config,/forceSameBuild = 1;/);
    assert.match(config,/adminLogPlayerList = 1;/);
    assert.ok(config.includes("maxPlayers = "+slots+";"));
    const secrets=[...config.matchAll(/password(?:Admin)? = "([a-f0-9]{32,})";/g)].map(m=>m[1]);
    assert.equal(secrets.length,2);
    assert.ok(secrets.every(secret=>!args.join(" ").includes(secret)));
    assert.throws(()=>prepareDayzRoom(home,slots),/EEXIST/);
    assert.equal(fs.readFileSync(file,"utf8"),config);
    return secrets;
  });
  assert.equal(new Set(configs.flat()).size,4);
  assert.throws(()=>prepareDayzRoom(path.join(root,"extra"),"6;"),/test size/);
});

test("DayZ checks the game's Steam ID and refuses a stale, occupied or missing response",async()=>{
  const empty={players:0,bots:0,maxPlayers:6};
  const status=await dayzStatus(6,async(port,options)=>{
    assert.equal(port,2305);
    assert.deepEqual(options,{appId:221100});
    return empty;
  });
  assert.deepEqual(status,empty);
  for(const packet of [null,{...empty,bots:1},{...empty,players:1},{...empty,maxPlayers:12}])
    assert.equal(await dayzStatus(6,async()=>packet),null);
});
