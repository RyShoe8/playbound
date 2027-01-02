import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { awaitingHost, coverage, partyOnly, preparedCatalog } from "./hosting-coverage.mjs";
import { recipes } from "../../platform/game-host/recipes.js";

const catalog = createRequire(import.meta.url)("../services/selfHosted/games.json");

test("every Windows gap has matching admin, coverage and qualification guidance", () => {
  const require = createRequire(import.meta.url);
  const trials = require("../../platform/src/lib/selfHosted/windowsTrials.json");
  const included = require("../services/selfHosted/gamePorts.js").catalog;
  const missing = Object.keys(included).filter(id => !included[id].windows && !included[id].windowsPrepared);
  assert.deepEqual(Object.keys(trials).sort(), missing.sort());
  const rows = coverage();
  const profiles = fs.readFileSync(new URL("../../self-hosted/windows/OwnerPackages.cs", import.meta.url),"utf8");
  for (const [id, spec] of Object.entries(trials)) {
    const row = rows.find(r => [...r.ubuntu, ...r.optional].includes(id));
    assert.equal(row.windowsCheck, spec.check, id);
    if (included[id].steam) assert.equal(spec.steamTool, included[id].steam.app);
    if (!spec.mod) {
      assert.equal(id, "aneurism-iv");
      assert.equal(included[id].steam.exe, "aniv_server.x86_64");
      continue;
    }
    assert.ok(profiles.includes(`new("${id}","${spec.mod}",`), id);
    assert.ok(profiles.includes(`"${spec.files[0]}"`), id);
    if (spec.property) assert.ok(profiles.includes(`ReviewPin("${spec.property.slice(6)}")`), id);
  }
});

test("Ubuntu uses the same reviewed SDK assembly as the game host", () => {
  const setup = fs.readFileSync(new URL("../services/selfHosted/extra-games.sh", import.meta.url),"utf8").replaceAll("\r","");
  for (const [tag,filename] of [["OF","openFortressPackage.py"],["GE","goldenEyePackage.py"]]) {
    const code = fs.readFileSync(new URL("../../platform/game-host/"+filename,import.meta.url),"utf8").replaceAll("\r","").trimEnd();
    assert.ok(setup.includes("<<'PB_ASSEMBLE_"+tag+"'\n"+code+"\nPB_ASSEMBLE_"+tag+"\n"),filename);
  }
  assert.match(setup,/\+app_update 244310 -beta previous2021 validate \+quit/);
  assert.match(setup,/\+app_update 310 validate \+quit/);
});

test("Ubuntu owner package instructions and digests match the specific edition", async () => {
  const details = preparedCatalog();
  assert.match(details["soldier-of-fortune-platinum-edition:openmerc"].next, /playbound-import\/sof\/base/);
  assert.match(details["soldier-of-fortune-platinum-edition"].next, /SoF\.exe/i);
  assert.doesNotMatch(details["soldier-of-fortune-platinum-edition"].next, /openmerc/i);
  assert.match(details["deus-ex-goty-edition:hx-coop"].next, /playbound-import\/Deus Ex/);
  const { PACKAGES } = await import("../../platform/scripts/cwr-mod-packages.mjs");
  const require = createRequire(import.meta.url);
  const { files } = require("../../platform/game-host/customerArmaCwrAssets.json");
  const { createHash } = await import("node:crypto");
  const source = fs.readFileSync(new URL("../services/selfHosted/extra-games.sh", import.meta.url), "utf8");
  const digest = createHash("sha256");
  const stock = files.filter(file=>!file.path.startsWith("mods/")).map(file=>file.path+"\0"+file.sha256+"\n").sort();
  assert.equal(stock.length, 445);
  assert.ok(source.includes(digest.update(stock.join("")).digest("hex")));
  for (const key of ["csla-ii", "fdfmod"]) {
    const id = "arma-cold-war-assault-remastered:"+key;
    const mod = require("../services/selfHosted/forgeGames.json")[id].cwrMod;
    assert.equal(mod.id, PACKAGES[key].id);
    assert.equal(mod.folder, PACKAGES[key].folder);
    assert.ok(source.includes(PACKAGES[key].sha256));
    assert.match(details[id].next, /playbound-import\/Remastered/);
  }
});

test("every recipe and configuration appears once, including edition-only aliases", () => {
  const rows = coverage();
  assert.deepEqual(rows.filter(r => r.windowsCheck === "Windows lifecycle check pending").map(r => r.slug), []);
  const reborn = rows.find(r=>r.slug==="battlefield-1943-reborn");
  assert.deepEqual(reborn.ubuntu, ["battlefield-1943:reborn"]);
  assert.match(reborn.ubuntuStatus,/owner-supplied/);
  assert.deepEqual(rows.filter(r=>r.bundled && r.ubuntuStatus==="Ubuntu installer").flatMap(r=>r.optional).sort(),
    ["battlefield-1942-anthology","bombsquad","freedoom:zandronum","re-volt-rvgl:rvgl-online","trackmania","triplea","unreal-tournament","vintage-story","wolfenstein-enemy-territory"]);
  assert.equal(rows.filter(r=>r.windowsCheck.includes("under Wine")).length,0);
  assert.equal(rows.filter(r=>r.windows.length).length,35);
  assert.equal(rows.find(r=>r.slug==="triplea").publisher,"2026-10.16.15815");
  assert.match(rows.find(r=>r.slug==="space-station-14").windowsCheck,/authentication mode/);
  assert.match(rows.find(r=>r.slug==="assaultcube").windowsCheck,/32-bit/);
  assert.ok(rows.every(r => !!r.ubuntu.length !== !!r.optional.length));
  assert.deepEqual(rows.flatMap(r => r.optional).sort(), Object.keys(createRequire(import.meta.url)("../services/selfHosted/forgeGames.json")).sort());
  const released = Object.keys(recipes).filter(slug => !awaitingHost.has(slug) && !partyOnly.has(slug));
  assert.equal(rows.length, new Set(released.map(slug => recipes[slug])).size);
  assert.deepEqual(rows.flatMap(r => [r.slug, ...r.aliases]).sort(), released.sort());
  assert.deepEqual(rows.flatMap(r => r.ubuntu).sort(), Object.keys(catalog).sort());
  assert.deepEqual(rows.flatMap(r => r.windows).sort(), Object.keys(catalog).filter(k => catalog[k].windows).concat("bombsquad","wolfenstein-enemy-territory","freedoom:zandronum").sort());
  assert.deepEqual(rows.find(r => r.slug === "ddnet").ubuntu, ["teeworlds:ddnet"]);
  assert.deepEqual(rows.find(r => r.slug === "openrct2").ubuntu, ["rollercoaster-tycoon:openrct2"]);
  assert.deepEqual(rows.find(r => r.slug === "rimworld-together").ubuntu, ["rimworld:rimworld-together"]);
  assert.ok(rows.every(r => r.next && !r.staged));
});

test("recipes awaiting their first host check stay blocked and have no machine profile", () => {
  const pending = fs.readFileSync(new URL("../../platform/src/lib/dedicatedHosting/pendingGames.ts", import.meta.url), "utf8");
  const forge = createRequire(import.meta.url)("../services/selfHosted/forgeGames.json");
  for (const slug of awaitingHost) {
    assert.ok(Object.hasOwn(recipes, slug), slug);
    assert.ok(pending.includes(`gameSlug: "${slug}"`), slug);
    assert.ok(!Object.hasOwn(catalog, slug) && !Object.hasOwn(forge, slug), slug);
  }
});

test("party-only recipes match the site's list and have no machine profile", () => {
  const site = fs.readFileSync(new URL("../../platform/src/lib/gameHost/partyOnlyGames.ts", import.meta.url), "utf8");
  const forge = createRequire(import.meta.url)("../services/selfHosted/forgeGames.json");
  assert.equal(partyOnly.size, 16);
  for (const slug of partyOnly) {
    assert.ok(Object.hasOwn(recipes, slug), slug);
    assert.ok(site.includes(slug), slug);
    assert.ok(!Object.hasOwn(catalog, slug) && !Object.hasOwn(forge, slug), slug);
  }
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
  assert.equal(reports.length, 21);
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


test("all optional packages report staging needs independently of approval", t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "hosting-inventory-"));
  t.after(() => fs.rmSync(root, {recursive:true, force:true}));
  const rows = coverage(root).filter(r => r.optional.length);
  assert.equal(rows.length, 18);
  assert.equal(rows.filter(r => r.engines.length).length, 7);
  for (const row of rows) {
    assert.match(row.directory, /^[a-z0-9-]+$/);
    assert.equal(row.staged, row.optional.length === 1 ? "Missing package files" :
      row.optional.map(id => id + ": Missing package files").join(" | "), row.slug);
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
    const details = preparedCatalog();
    assert.equal(row.staged, row.optional.map(id => (row.optional.length > 1 ? id + ": " : "") +
      (details[id].requiredFiles.length ? "Engine and required files present: " : "Engine file only: ") +
      details[id].engines[0]).join(" | "), row.slug);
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
  assert.equal(all.length,21);
  assert.deepEqual(all.filter(r=>r.publisherBuild).map(r=>r.id).sort(),[
    "medal-of-honor-allied-assault","triplea","wolfenstein-enemy-territory","bombsquad",
    "freedoom:zandronum","re-volt-rvgl:rvgl-online","battlefield-1942-anthology","trackmania","vintage-story",
  ].sort());
  assert.equal(all.filter(r=>r.isolated).length,17);
  assert.equal(all.filter(r=>r.privateEngine).length,2);
  const first="arma-cold-war-assault-remastered";
  const output=path.join(root,"prepared");
  const dir=path.join(root,first);
  fs.mkdirSync(dir);
  const file=path.join(dir,"PoseidonServer");
  fs.writeFileSync(file,"fixture",{mode:0o755});
  await assert.rejects(prepare(null,output,[first]),/No reviewed/);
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
  const blocked=await prepare(root,incomplete,[first,"goldeneye-source"]);
  assert.equal(blocked[1].checked,false);
  if(process.platform==="linux") assert.equal(blocked[0].checked,false);
  for (const name of ["forge-rooms.json","games"]) assert.equal(fs.existsSync(path.join(incomplete,name)),false);
});


test("publisher staging rejects unreviewed games and never publishes incomplete archives",async t=>{
  const {stagePublisher}=await import("../../platform/game-host/tools/prepare-forge-games.mjs");
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"forge-reviewed-"));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  await assert.rejects(stagePublisher(root,"goldeneye-source"),/No reviewed/);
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
  assert.deepEqual(["publisher","missing"].map(method=>all.filter(r=>r.method===method).length),[9,12]);
  const local="arma-cold-war-assault-remastered";
  fs.mkdirSync(path.join(root,local));
  fs.writeFileSync(path.join(root,local,"PoseidonServer"),"fixture",{mode:0o755});
  fs.mkdirSync(path.join(root,"goldeneye-source"));
  fs.mkdirSync(path.join(root,"triplea"));
  const destination=path.join(root,"checked");
  const rows=await prepare(root,destination,[local,"goldeneye-source","triplea","arma-3"],{includePublisher:true});
  assert.deepEqual(rows.map(r=>r.method),["copy","copy","copy","missing"]);
  assert.deepEqual(rows.map(r=>r.checked),[true,false,false,false]);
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
  const [report]=await prepare(root,path.join(root,"output"),ids,{offline:true});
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

test("Windows qualification stages the same filenames and pinned packages as the launcher", () => {
  const require = createRequire(import.meta.url);
  const { profiles, packages } = require("../../self-hosted/ci/windows-candidates.cjs");
  const launcher = require("../services/selfHosted/windowsServers");
  const strategy = require("../services/selfHosted/windowsStrategy.json");
  const staged = packages(profiles.map(p => p.slug));
  const expected = [
    ...launcher.packages,
    ...launcher.components,
    ...strategy.map(p => [p.mod + ".zip", p.url, p.sha256]),
  ];
  assert.equal(staged.size, expected.length);
  for (const [file, url, hash] of expected) {
    assert.equal(staged.get(file)?.url, url, file);
    assert.equal(staged.get(file)?.sha256.toLowerCase(), hash.toLowerCase(), file);
  }
  assert.deepEqual([...packages(["luanti", "luanti"]).keys()], ["luanti.zip", "minetest-game.zip"]);
  assert.deepEqual([...packages(["space-station-14"]).keys()], ["space-station-14.zip", "space-station-14-dotnet.zip"]);
  assert.deepEqual([...packages(["mindustry"]).keys()], ["jre.zip", "mindustry.jar", "ysoccer.jar"]);
  assert.deepEqual([...packages(["openra"]).keys()], ["ra.zip"]);
  assert.throws(() => packages(["factorio"]), /Unknown candidate/);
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
  const rows=await prepare(root,path.join(root,"batch"),keys,{offline:true});
  assert.equal(rows.length,21);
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

test("shared installs copy once and validate each Arma edition independently", async t => {
  const { prepare } = await import("../../platform/game-host/tools/prepare-forge-games.mjs");
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "forge-editions-"));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const slug = "arma-cold-war-assault-remastered";
  const keys = [slug,slug+":csla-ii",slug+":fdfmod"];
  const add = folder => {
    const dir = path.join(root,slug,"mods",folder);
    fs.mkdirSync(dir,{recursive:true});
    fs.writeFileSync(path.join(dir,"mod.json"),"{}");
  };
  add("@CSLA");
  fs.writeFileSync(path.join(root,slug,"PoseidonServer"),"fixture",{mode:0o755});
  const first = await prepare(root,path.join(root,"partial"),keys);
  assert.deepEqual(first.map(r=>r.checked),[true,true,false]);
  assert.match(first[2].status,/finmod/);
  add("finmod");
  const second = await prepare(root,path.join(root,"full"),keys);
  assert.ok(second.every(r=>r.checked));
  assert.deepEqual(second.map(r=>r.ports.first),[1985,1986,1987]);
});
