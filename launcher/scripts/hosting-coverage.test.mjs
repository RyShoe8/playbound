import { depots, stage } from "../../platform/game-host/tools/stage-forge-steam.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { coverage, preparedCatalog } from "./hosting-coverage.mjs";
import { recipes } from "../../platform/game-host/recipes.js";
import { forgeTargets as INSTALLATION_TARGETS } from "../../platform/game-host/tools/inspect-forge-staging.mjs";

const catalog = createRequire(import.meta.url)("../services/selfHosted/games.json");

test("every recipe and configuration appears once, including edition-only aliases", () => {
  const rows = coverage();
  assert.deepEqual(rows.filter(r => r.windowsCheck === "Windows lifecycle check pending").map(r => r.slug), []);
  const reborn = rows.find(r=>r.slug==="battlefield-1943-reborn");
  assert.deepEqual(reborn.ubuntu, ["battlefield-1943:reborn"]);
  assert.match(reborn.ubuntuStatus,/owner-supplied/);
  assert.deepEqual(rows.filter(r=>r.bundled && r.ubuntuStatus==="Ubuntu installer").flatMap(r=>r.optional).sort(),
    ["bombsquad","freedoom:zandronum","wolfenstein-enemy-territory"]);
  const prepared=Object.values(preparedCatalog());
  assert.equal(prepared.filter(r=>r.app).length,8);
  assert.deepEqual(prepared.filter(r=>r.depotPlatform==="windows").map(r=>r.directory).sort(),
    ["alien-swarm-reactive-drop","ark-survival-ascended","enshrouded","unfortunate-spacemen"]);
  assert.equal(rows.filter(r=>r.windowsCheck.includes("under Wine")).length,0);
  assert.equal(rows.filter(r=>r.windows.length).length,35);
  assert.equal(rows.find(r=>r.slug==="triplea").publisher,"2026-10.16.15815");
  assert.match(rows.find(r=>r.slug==="space-station-14").windowsCheck,/authentication mode/);
  assert.match(rows.find(r=>r.slug==="assaultcube").windowsCheck,/32-bit/);
  assert.ok(rows.every(r => !!r.ubuntu.length !== !!r.optional.length));
  assert.deepEqual(rows.flatMap(r => r.optional).sort(), Object.keys(createRequire(import.meta.url)("../services/selfHosted/forgeGames.json")).sort());
  assert.equal(rows.length, new Set(Object.values(recipes)).size);
  assert.deepEqual(rows.flatMap(r => [r.slug, ...r.aliases]).sort(), Object.keys(recipes).sort());
  assert.deepEqual(rows.flatMap(r => r.ubuntu).sort(), Object.keys(catalog).sort());
  assert.deepEqual(rows.flatMap(r => r.windows).sort(), Object.keys(catalog).filter(k => catalog[k].windows).concat("bombsquad","wolfenstein-enemy-territory","freedoom:zandronum").sort());
  assert.deepEqual(rows.find(r => r.slug === "ddnet").ubuntu, ["teeworlds:ddnet"]);
  assert.deepEqual(rows.find(r => r.slug === "openrct2").ubuntu, ["rollercoaster-tycoon:openrct2"]);
  assert.deepEqual(rows.find(r => r.slug === "rimworld-together").ubuntu, ["rimworld:rimworld-together"]);
  assert.ok(rows.every(r => r.next && !r.staged));
});

test("staging checks every reviewed Steam target without promoting any room", t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "hosting-staging-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const steam = () => coverage(root).filter(r => r.app && r.optional.length);
  const missing = steam();
  assert.ok(missing.length > 0);
  for (const { slug, app, staged } of missing) {
    assert.equal(staged, "Missing package files");
    const target = INSTALLATION_TARGETS[slug];
    const dir = path.join(root, slug);
    fs.mkdirSync(path.join(dir, "steamapps"), { recursive: true });
    fs.writeFileSync(path.join(dir, "steamapps", 'appmanifest_' + app + '.acf'),
      '"appid" "' + app + '"\n"StateFlags" "4"\n"buildid" "123"');
    for (const file of [...target.binaries, ...(target.files ?? [])]) {
      const dest = path.join(dir, file);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, "fixture", { mode: 0o755 });
    }
  }
  const checked = steam();
  for (const row of checked) assert.equal(row.staged, "Files checked for build 123", row.slug);
  assert.deepEqual(checked.map(r => r.ubuntu), missing.map(r => r.ubuntu));
  fs.writeFileSync(path.join(root, "aneurism-iv", "steamapps", "appmanifest_2832030.acf"),
    '"appid" "1"\n"StateFlags" "4"\n"buildid" "123"');
  assert.equal(steam().find(r => r.slug === "aneurism-iv").staged, "Package check failed");
});

test("the private package starts with its staged files alone", {skip:process.platform !== "linux"}, async t => {
  const { spawnSync } = await import("node:child_process");
  const { fileURLToPath } = await import("node:url");
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "forge-package-"));
  t.after(() => fs.rmSync(root, { recursive:true, force:true }));
  const dir = path.join(root, "runtime");
  const script = fileURLToPath(new URL("../../platform/game-host/tools/pack-forge-runtime.py", import.meta.url));
  const stage = spawnSync("python3", ["-B", script, dir], {encoding:"utf8"});
  assert.equal(stage.status, 0, stage.stderr);
  for (const name of ["forgeGames.json","tes3mp/playboundAdmin.lua","playbound-forge.socket","playbound-forge.service","playbound-forge-qualify.service"])
    assert.ok(fs.statSync(path.join(dir,name)).isFile(), name);
  const env = { HOME:root, PATH:process.env.PATH };
  const boot = spawnSync(process.execPath, ["index.js"], {cwd:dir,env,encoding:"utf8",timeout:10000});
  assert.equal(boot.status, 1);
  assert.match(boot.stderr, /GAME_HOST_SECRET is required/);
  const modules = spawnSync(process.execPath, ["--input-type=module","-e","await import('./forgeRuntime.js')"], {cwd:dir,env,encoding:"utf8"});
  assert.equal(modules.status, 0, modules.stderr);
  const inspect = (...args) => spawnSync(process.execPath, ["tools/inspect-forge-staging.mjs",root,...args],
    {cwd:dir,env,encoding:"utf8",timeout:10000});
  const missing = inspect();
  assert.equal(missing.status, 1, missing.stderr);
  const reports = JSON.parse(missing.stdout);
  assert.equal(reports.length, 28);
  assert.ok(reports.every(row => !row.checked && row.status === "Missing package files"));
  assert.equal(inspect("../unknown").status, 2);
  fs.mkdirSync(path.join(root,"quake-ii-original"));
  fs.writeFileSync(path.join(root,"quake-ii-original","q2ded"),"fixture",{mode:0o755});
  const incomplete = inspect("quake-ii-enhanced:original");
  assert.equal(incomplete.status,1);
  const [quake] = JSON.parse(incomplete.stdout);
  assert.match(quake.status,/baseq2.*pak0/);
  fs.mkdirSync(path.join(root,quake.directory,"baseq2"));
  for (const name of quake.required) fs.writeFileSync(path.join(root,quake.directory,name),"fixture");
  const subset = inspect("quake-ii-enhanced:original");
  assert.equal(subset.status, 0, subset.stderr);
  assert.deepEqual(JSON.parse(subset.stdout).map(r=>r.status),["Engine and required files present: q2ded"]);
});


test("private Steam staging accepts only reviewed keys and checks every game before promotion", async t => {
  const root = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()),"forge-depot-"));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const destination=path.join(root,"games");
  const expected=coverage().filter(row=>row.app && row.optional.length).flatMap(row=>row.optional);
  assert.deepEqual([...depots.keys()].sort(),expected.sort());
  await assert.rejects(stage(destination,["aneurism-iv","+quit"]), /exact private/);
  assert.equal(fs.existsSync(destination),false);
  await assert.rejects(stage(path.join(root,"invalid path"),expected,()=>assert.fail("Steam called")),/new local staging directory/);
  const transfer=async (args,cwd)=>{
    const [,temp,,platform,,,,id]=args;
    assert.equal(cwd,path.dirname(temp));
    assert.deepEqual(args,["+force_install_dir",temp,"+@sSteamCmdForcePlatformType",platform,"+login","anonymous","+app_update",id,"validate","+quit"]);
    const {key,app}=[...depots.values()].find(d=>String(d.app)===id);
    const target=INSTALLATION_TARGETS[key];
    assert.equal(platform,target.platform ?? "linux");
    fs.mkdirSync(path.join(temp,"steamapps"));
    fs.writeFileSync(path.join(temp,"steamapps","appmanifest_"+app+".acf"),
      '"appid" "'+app+'" "StateFlags" "4" "buildid" "999"');
    for(const name of [...target.binaries,...(target.files??[])]){
      const file=path.join(temp,name);
      fs.mkdirSync(path.dirname(file),{recursive:true});
      fs.writeFileSync(file,"fixture",{mode:0o755});
    }
    return "Success! App '"+app+"' fully installed.";
  };
  const rows=await stage(destination,[...expected,expected[0]],transfer);
  assert.equal(rows.length,expected.length);
  assert.ok(rows.every(r=>r.buildId==="999"),JSON.stringify(rows));
  await assert.rejects(stage(destination,expected,transfer),{code:"EEXIST"});
  const mixed=path.join(root,"mixed");
  const results=await stage(mixed,["unturned","aneurism-iv"],(args,cwd)=>
    args.includes("1110390")?"Success! App '1110390' fully installed.":transfer(args,cwd));
  assert.equal(results[0].failure,"package check failed");
  assert.equal(results[1].buildId,"999");
  assert.ok(!fs.existsSync(path.join(mixed,"unturned")));
  const invalid = path.join(root,"invalid");
  const rejected = await stage(invalid,["unturned","aneurism-iv"],async (args,cwd) => {
    const reply = await transfer(args,cwd);
    const temp = args[1];
    if (args.includes("1110390"))
      fs.appendFileSync(path.join(temp,"steamapps","appmanifest_1110390.acf"),' "BetaKey" "preview"');
    else fs.truncateSync(path.join(temp,INSTALLATION_TARGETS["aneurism-iv"].binaries[0]));
    return reply;
  });
  assert.ok(rejected.every(row=>row.failure === "package check failed"));
  assert.ok(!fs.existsSync(path.join(invalid,"unturned")) && !fs.existsSync(path.join(invalid,"aneurism-iv")));
});

test("all optional packages report staging needs independently of approval", t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "hosting-inventory-"));
  t.after(() => fs.rmSync(root, {recursive:true, force:true}));
  const rows = coverage(root).filter(r => r.optional.length);
  assert.equal(rows.length, 28);
  assert.equal(rows.filter(r => r.engines.length).length, 9);
  for (const row of rows) {
    assert.match(row.directory, /^[a-z0-9-]+$/);
    assert.equal(row.staged, "Missing package files", row.slug);
    fs.mkdirSync(path.join(root, row.directory));
  }
  for (const row of coverage(root).filter(r => r.optional.length)) {
    assert.match(row.staged, /Missing|failed/, row.slug);
    for (const name of row.required) {
      const file = path.join(root,row.directory,name);
      fs.mkdirSync(path.dirname(file),{recursive:true});
      fs.writeFileSync(file,"data");
    }
    for (const name of row.engines) {
      assert.ok(!path.isAbsolute(name) && !name.split(path.sep).includes(".."));
      const file = path.join(root, row.directory, name);
      fs.mkdirSync(path.dirname(file), {recursive:true});
      fs.writeFileSync(file, "#!/bin/sh\ntouch " + path.join(root,"executed") + "\n",
        {mode:/\.exe$/i.test(name) ? 0o644 : 0o755});
    }
  }
  for (const row of coverage(root).filter(r => r.engines.length)) {
    assert.equal(row.staged, (row.required.length ? "Engine and required files present: " : "Engine file only: ") + row.engines[0], row.slug);
    assert.deepEqual(row.ubuntu, []);
    assert.deepEqual(row.windows, row.optional.filter(id=>["bombsquad","wolfenstein-enemy-territory","freedoom:zandronum"].includes(id)));
  }
  assert.equal(fs.existsSync(path.join(root,"executed")), false);
});

test("staging rejects malformed reviewed packages, empty engines and redirects", {skip:process.platform !== "linux"}, t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "hosting-invalid-"));
  t.after(() => fs.rmSync(root, {recursive:true, force:true}));
  const status = key => coverage(root).find(r => r.directory === key).staged;
  const quake = path.join(root, "quake-ii-original");
  fs.mkdirSync(path.join(quake,"baseq2"),{recursive:true});
  for(const name of ["pak0.pak","pak1.pak","pak2.pak","game.so"]) fs.writeFileSync(path.join(quake,"baseq2",name),"fixture");
  fs.writeFileSync(path.join(quake,"q2ded"),"engine",{mode:0o755});
  assert.equal(status("quake-ii-original"), "Engine and required files present: q2ded");
  const wrapper = path.join(quake,"run-server");
  fs.writeFileSync(wrapper,"",{mode:0o755});
  assert.match(status("quake-ii-original"), /Invalid.*run-server/);
  fs.writeFileSync(wrapper,"script",{mode:0o755});
  fs.chmodSync(wrapper,0o644);
  assert.match(status("quake-ii-original"), /Invalid.*run-server/);
  const outcast = path.join(root,"star-wars-jedi-knight-ii");
  fs.mkdirSync(path.join(outcast,"base"),{recursive:true});
  for (const n of ["0","1","2","5","mv","mv2"]) fs.writeFileSync(path.join(outcast,"base","assets"+n+".pk3"),"fixture");
  fs.symlinkSync(quake,path.join(outcast,"linux-amd64"));
  fs.writeFileSync(path.join(quake,"jk2mvded"),"engine",{mode:0o755});
  assert.match(status("star-wars-jedi-knight-ii"), /Invalid/);
  for (const [dir,file] of [["triplea","bin/game-headless.jar"],["freedoom","zandronum-server"],
    ["openmohaa","run-server"],["wolfenstein-enemy-territory","run-server"]]) {
    const target = path.join(root,dir,file);
    fs.mkdirSync(path.dirname(target),{recursive:true});
    fs.writeFileSync(target,"not reviewed",{mode:0o755});
    for (const name of coverage(root).find(row=>row.directory===dir).required) {
      const file=path.join(root,dir,name);
      fs.mkdirSync(path.dirname(file),{recursive:true});
      fs.writeFileSync(file,"fixture");
    }
    assert.equal(status(dir),"Package check failed",dir);
  }
});

test("offline host assembly preserves source files, refuses collisions and never activates rooms", async t => {
  const {prepare,requirements}=await import("../../platform/game-host/tools/prepare-forge-games.mjs");
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"forge-prepare-"));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const keys=coverage().flatMap(r=>r.optional);
  const all=keys.map(requirements);
  assert.equal(all.length,28);
  assert.equal(all.filter(r=>r.app).length,8);
  assert.deepEqual(all.filter(r=>r.publisherBuild).map(r=>r.id).sort(),[
    "medal-of-honor-allied-assault","triplea","wolfenstein-enemy-territory","bombsquad",
    "freedoom:zandronum","re-volt-rvgl:rvgl-online","battlefield-1942-anthology","trackmania","vintage-story",
  ].sort());
  assert.equal(all.filter(r=>r.isolated).length,24);
  assert.equal(all.filter(r=>r.privateEngine).length,5);
  const first="arma-cold-war-assault-remastered";
  const output=path.join(root,"prepared");
  const dir=path.join(root,first);
  fs.mkdirSync(dir);
  const file=path.join(dir,"PoseidonServer");
  fs.writeFileSync(file,"fixture",{mode:0o755});
  await assert.rejects(prepare(null,output,[first]),/Steam/);
  await assert.rejects(prepare(root,output,["../escape"]),/exact private/);
  await assert.rejects(prepare(root,path.join(dir,"copy"),[first]),/outside/);
  const result=await prepare(root,output,[first,first]);
  assert.equal(result.length,1);
  assert.equal(result[0].checked,true);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(output,"forge-rooms.json"))),
    {[first]:{players:6,approved:false}});
  assert.equal(fs.readFileSync(path.join(output,"games",first,"PoseidonServer"),"utf8"),"fixture");
  await assert.rejects(prepare(root,output,[first]),{code:"EEXIST"});
  assert.equal(fs.readFileSync(file,"utf8"),"fixture");
  if(process.platform==="linux")fs.symlinkSync("../../private",path.join(dir,"external"));
  const incomplete=path.join(root,"partial");
  const blocked=await prepare(root,incomplete,[first,"aneurism-iv"]);
  assert.equal(blocked[1].checked,false);
  if(process.platform==="linux") assert.equal(blocked[0].checked,false);
  for (const name of ["forge-rooms.json","games"]) assert.equal(fs.existsSync(path.join(incomplete,name)),false);
  const downloaded=path.join(root,"download");
  const invalid=await prepare(null,downloaded,["aneurism-iv"],async work=>{
    fs.mkdirSync(work);
    return [{game:"aneurism-iv",buildId:"123"}];
  });
  assert.equal(invalid[0].checked,false);
  assert.equal(fs.existsSync(path.join(downloaded,"forge-rooms.json")),false);
});


test("publisher staging rejects unreviewed games and never publishes incomplete archives",async t=>{
  const {stagePublisher}=await import("../../platform/game-host/tools/prepare-forge-games.mjs");
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"forge-reviewed-"));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  await assert.rejects(stagePublisher(root,"aneurism-iv"),/No reviewed/);
  for(const [game,host] of [
    ["medal-of-honor-allied-assault","github.com"], ["wolfenstein-enemy-territory","www.etlegacy.com"],
    ["bombsquad","files.ballistica.net"], ["freedoom:zandronum","debian.drdteam.org"],
    ["re-volt-rvgl:rvgl-online","rvgl.org"], ["battlefield-1942-anthology","files.bf1942.online"],
    ["trackmania","nadeo-download.cdn.ubi.com"],
  ]) {
    await assert.rejects(stagePublisher(root,game,async url=>{
      assert.equal(new URL(url).hostname,host);
      return new Response("incomplete");
    }),/SHA-256 check/);
  }
  await assert.rejects(stagePublisher(root,"triplea",async url=>{
    assert.equal(new URL(url).hostname,"github.com");
    return new Response("incomplete");
  }),/SHA-256 check/);
  assert.equal(fs.existsSync(path.join(root,"triplea")),false);
  await assert.rejects(stagePublisher(root,"triplea"),{code:"EEXIST"});
});

test("mixed host batch plans all sources, preserves incomplete local games and fails closed",async t=>{
  const {sources,prepare}=await import("../../platform/game-host/tools/prepare-forge-games.mjs");
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"forge-mixed-"));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const all=sources(root,coverage().flatMap(r=>r.optional));
  assert.deepEqual(["steam","publisher","missing"].map(method=>all.filter(r=>r.method===method).length),[8,9,11]);
  const local="arma-cold-war-assault-remastered";
  fs.mkdirSync(path.join(root,local));
  fs.writeFileSync(path.join(root,local,"PoseidonServer"),"fixture",{mode:0o755});
  fs.mkdirSync(path.join(root,"aneurism-iv"));
  fs.mkdirSync(path.join(root,"triplea"));
  const destination=path.join(root,"checked");
  const rows=await prepare(root,destination,[local,"aneurism-iv","triplea","unturned","arma-3"],async (work,ids)=>{
    assert.deepEqual(ids,["unturned"]);
    fs.mkdirSync(work);
    return [{game:"unturned",failure:"download failed"}];
  },{includePublisher:true});
  assert.deepEqual(rows.map(r=>r.method),["copy","copy","copy","steam","missing"]);
  assert.deepEqual(rows.map(r=>r.checked),[true,false,false,false,false]);
  assert.ok(fs.existsSync(path.join(destination,"pending",local,"PoseidonServer")));
  assert.ok(!fs.existsSync(path.join(destination,"games")));
  assert.ok(!fs.existsSync(path.join(destination,"forge-rooms.json")));
});

test("private GOG import rejects unrecognized Quake data without modifying the source", async t => {
  const {prepare,sources}=await import("../../platform/game-host/tools/prepare-forge-games.mjs");
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"forge-private-"));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const pak=path.join(root,"Quake II","baseq2","pak0.pak");
  fs.mkdirSync(path.dirname(pak),{recursive:true});
  fs.writeFileSync(pak,"invalid");
  const ids=["quake-ii-enhanced:original"];
  assert.equal(sources(root,ids)[0].method,"owner");
  const [report]=await prepare(root,path.join(root,"output"),ids,undefined,{offline:true});
  assert.equal(report.checked,false);
  assert.equal(fs.readFileSync(pak,"utf8"),"invalid");
});

test("Windows packages require verified archives and unbundled trials require opt-in", async t => {
  const {candidates, packages, stage} = createRequire(import.meta.url)("../../self-hosted/ci/windows-candidates.cjs");
  const ids = candidates.map(p=>p.slug);
  assert.equal(ids.length,15);
  assert.match(coverage().find(r=>r.slug==="flightgear").windowsCheck,/two-way relay/);
  const managed = createRequire(import.meta.url)("../services/selfHosted/gamePorts").catalog;
  const owners = Object.keys(managed).filter(id => managed[id].ownerFolder);
  for (const slug of ["alien-swarm-reactive-drop", "unfortunate-spacemen", "counter-strike-source", "fistful-of-frags", "no-more-room-in-hell", "unturned", "dont-starve-together", "team-fortress-2", "goldeneye-source"]) {
    assert.match(coverage().find(row => row.slug === slug).windowsCheck, /LAN only/);
  }
  const service = fs.readFileSync(new URL("../../self-hosted/windows/OwnerPackages.cs",import.meta.url),"utf8");
  for (const id of owners) {
    const entry = service.split("\n").find(line => line.includes('new("' + id + '",'));
    assert.ok(entry?.includes(',' + (managed[id].windowsPort ?? managed[id].port) + ',"'), id);
    assert.match(entry, /"(?!0{64}")[0-9A-F]{64}"/);
    assert.equal(managed[id].windowsPrepared, true);
  }
  assert.deepEqual(coverage().flatMap(r=>r.candidates).sort(),
    candidates.filter(p=>!p.bundled || p.requiresData).map(p=>p.slug).concat(owners).sort());
  assert.equal(packages(ids).size,21);
  assert.ok(candidates.every(p=>p.bundled));
  assert.equal(packages(ids).get("terraria-xna.msi").url.split("/")[2],"download.microsoft.com");
  assert.throws(()=>packages(["../unknown"]),/Unknown candidate/);
  const defaults = createRequire(import.meta.url)("../services/selfHosted/windowsServers.js").packages;
  for(const p of candidates) {
    const game = catalog[p.slug] ?? createRequire(import.meta.url)("../services/selfHosted/forgeGames.json")[p.slug];
    assert.equal(!!game.windowsPrepared,!p.bundled || !!p.requiresData);
    assert.equal(!!game.windows,!!p.bundled && !p.requiresData);
    assert.equal(game.port,p.port);
    assert.deepEqual(game.windowsMaps ?? game.maps,p.maps ?? []);
    assert.equal(game.managed ? undefined : game.lobby,p.lobby);
    assert.match(p.sha256,/^[A-F0-9]{64}$/);
    if(p.build) {
      assert.equal(p.slug,"flightgear");
      assert.equal(p.build,"self-hosted/ci/build-fgms-windows.sh");
      assert.ok(fs.existsSync(new URL("../../"+p.build,import.meta.url)));
      continue;
    }
    assert.match(p.url,/^https:\/\//);
    assert.equal(defaults.some(pkg=>pkg[1]===p.url),!!p.bundled);
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),"pb-trial-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const relay=packages(["flightgear"]).get("flightgear.zip");
  const binary=new URL("../../platform/public"+new URL(relay.url).pathname,import.meta.url);
  assert.equal((await import("node:crypto")).createHash("sha256").update(fs.readFileSync(binary)).digest("hex"),relay.sha256.toLowerCase());
  await assert.rejects(stage(dir,["terraria"],async (_,tmp)=>fs.writeFileSync(tmp,"wrong")),/failed verification/);
  assert.deepEqual(fs.readdirSync(dir),[]);
});

test("standalone desktop export stages Linux depots and imports only checked copies", {skip:process.platform!=="linux"}, async t=>{
  const {execFileSync}=await import("node:child_process");
  const {fileURLToPath,pathToFileURL}=await import("node:url");
  const {prepare}=await import("../../platform/game-host/tools/prepare-forge-games.mjs");
  const base=fs.mkdtempSync(path.join(os.tmpdir(),"forge-desktop-"));
  t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
  const helper=path.join(base,"desktop.mjs");
  const script=fileURLToPath(new URL("../../platform/game-host/tools/stage-forge-steam.mjs",import.meta.url));
  execFileSync(process.execPath,[script,"--desktop",helper]);
  const list=file=>execFileSync(process.execPath,[file,"--list"],{encoding:"utf8"});
  assert.equal(list(helper),list(script));
  const {download}=await import(pathToFileURL(helper));
  const source=path.join(base,"downloads");
  await assert.rejects(download(helper,source,["aneurism-iv","../unknown"]),/Choose games/);
  assert.ok(!fs.existsSync(source));
  const mock=async (_,args)=>{

    assert.deepEqual(args.slice(8,10),["+login","anonymous"]);
    const dir=args[7], app=args[11];
    const target=Object.values(INSTALLATION_TARGETS).find(t=>String(t.appId)===app);
    assert.deepEqual(args.slice(4,6),["+@sSteamCmdForcePlatformType",target.platform ?? "linux"]);
    fs.mkdirSync(path.join(dir,"steamapps"));
    fs.writeFileSync(path.join(dir,"steamapps","appmanifest_"+app+".acf"),
      '"appid" "'+app+'"\n"StateFlags" "4"\n"buildid" "123"');
    for(const name of [...target.binaries,...(target.files??[])]) {
      const file=path.join(dir,name);
      fs.mkdirSync(path.dirname(file),{recursive:true});
      fs.writeFileSync(file,"fixture",{mode:0o600});
    }
    return {stdout:"private log Success! App '"+app+"' fully installed."};
  };
  const ids=[...depots.keys()];
  const rows=await download(helper,source,ids,mock);
  assert.ok(rows.every(r=>r.buildId==="123"));
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(source,"report.json"))),rows);
  await assert.rejects(download(helper,source,ids,mock),/EEXIST/);
  const batch=async (name,games)=>prepare(source,path.join(base,name),games,undefined,{desktop:true});
  const ready=await batch("ready",ids);
  assert.ok(ready.every(r=>r.checked));
  const binary="aneurism-iv/aniv_server.x86_64";
  assert.equal(fs.statSync(path.join(source,binary)).mode&0o111,0);
  assert.equal(fs.statSync(path.join(base,"ready/games",binary)).mode&0o111,0o100);
  await assert.rejects(batch("invalid",["triplea"]),/reviewed Steam/);
  fs.appendFileSync(path.join(source,"aneurism-iv/steamapps/appmanifest_2832030.acf"),'\n"BetaKey" "private"');
  fs.symlinkSync(helper,path.join(source,"unturned","link"));
  const rejected=await batch("bad",["aneurism-iv","unturned","dont-starve-together"]);
  assert.deepEqual(rejected.map(r=>r.checked),[false,false,true]);
  assert.ok(!fs.existsSync(path.join(base,"bad/games")));
  const failed=await download(helper,path.join(base,"failed"),["unturned"],async()=>({stdout:"private log"}));
  assert.deepEqual(failed,[{game:"unturned",app:1110390,failure:"download failed"}]);
});

test("offline assembly uses only local packages and pinned archives and never falls back to network",async t=>{
  const {prepare,sources}=await import("../../platform/game-host/tools/prepare-forge-games.mjs");
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"forge-offline-"));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const keys=coverage().flatMap(row=>row.optional);
  const releases=sources(root,keys).filter(row=>row.archive);
  for (const {archive} of releases) {
    assert.ok(archive.bytes>0);
    assert.match(archive.sha256,/^[0-9a-f]{64}$/);
    fs.writeFileSync(path.join(root,archive.name),"invalid");
  }
  fs.unlinkSync(path.join(root,"triplea.archive"));
  fs.unlinkSync(path.join(root,"bombsquad.archive"));
  fs.symlinkSync("openmohaa.archive",path.join(root,"bombsquad.archive"));
  fs.mkdirSync(path.join(root,"freedoom"));
  const rows=await prepare(root,path.join(root,"batch"),keys,()=>assert.fail("Steam called"),{offline:true});
  assert.equal(rows.length,28);
  assert.equal(rows.filter(r=>r.method==="archive").length,7);
  assert.ok(rows.every(r=>!r.checked && ["archive","missing","copy"].includes(r.method)));
  assert.equal(rows.find(r=>r.id==="freedoom:zandronum").method,"copy");
  assert.ok(!fs.existsSync(path.join(root,"batch","games")));
});

test("admin package requirements match the reviewed server recipes",()=>{
  const expected=preparedCatalog();
  assert.deepEqual(createRequire(import.meta.url)("../../platform/src/lib/selfHosted/preparedCatalog.json"),expected,
    "Regenerate with node launcher/scripts/hosting-coverage.mjs --admin-catalog");
});
