import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import dgram from "node:dgram";
import { createArma3Recipe, privateArmaSettings } from "./arma3.js";
import { queryRoomOccupancy } from "./playerQueries.js";
import { missionEvidence } from "./tools/arma3-mission-evidence.mjs";

test("Arma 3 isolates rooms, caps slots and refuses absent CWR dependencies", t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-arma3-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const recipe = createArma3Recipe({ gamesRoot: root, homeRoot: path.join(root, "home"), playerLimit: () => 8, onDemand: () => false });
  const ctx = { partyId: "party", settings: { password: "private", maxPlayers: 12 } };
  for (const dir of ["addons", "keys"]) {
    const folder = path.join(root, "arma-3", dir);
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, "fixture"), "");
  }
  const binary = path.join(root, "arma-3", "arma3server_x64");
  assert.equal(recipe.binaries[0], binary);
  fs.writeFileSync(binary, "", { mode: 0o700, flag: "wx" });
  assert.throws(() => recipe.prepareSpawn(2402, ctx), /mission archive/);
  fs.writeFileSync(path.join(root, "arma-3", "addons", "missions_f.pbo"), "fixture");
  const characters = path.join(root, "arma-3", "addons", "characters_f.pbo");
  fs.writeFileSync(characters + ".a3.bisign", "signature");
  assert.throws(() => recipe.prepareSpawn(2402, ctx), /characters_f[.]pbo/);
  fs.writeFileSync(characters, "");
  assert.throws(() => recipe.prepareSpawn(2402, ctx), /characters_f[.]pbo/);
  fs.writeFileSync(characters, "fixture");
  recipe.prepareSpawn(2402, ctx);
  const config = recipe.args(2402, ctx).find(arg => arg.startsWith("-config=")).slice(8);
  assert.match(fs.readFileSync(config, "utf8"), /maxPlayers=8;/);
  assert.match(fs.readFileSync(config, "utf8"), /MP_COOP_m01.Stratis/);
  assert.throws(() => recipe.prepareSpawn(2402, {...ctx, settings:{mission:"../other"}}), /Unsupported/);
  recipe.prepareSpawn(2402, {...ctx, settings:{mission:"MP_COOP_m02.Stratis"}});
  assert.match(fs.readFileSync(config, "utf8"), /MP_COOP_m02.Stratis/);
  assert.match(fs.readFileSync(config, "utf8"), /maxPlayers=7;/);
  fs.writeFileSync(path.join(root, "arma-3", "addons", "missions_f_warlords.pbo"), "fixture");
  recipe.prepareSpawn(2402, {...ctx, settings:{mission:"MP_Warlords_01.Altis"}});
  assert.ok(fs.readFileSync(config, "utf8").includes('template="MP_Warlords_official_01.Altis";'));
  assert.match(fs.readFileSync(config, "utf8"), /maxPlayers=8;/);
  if (process.platform !== "win32") assert.equal(fs.statSync(config).mode & 0o777, 0o600);
  assert.equal(recipe.args(2402, ctx).join(" ").includes("private"), false);
  assert.throws(() => recipe.prepareSpawn(2402, { ...ctx, editionSlug: "cold-war-rearmed-iii" }));
  assert.throws(() => recipe.prepareSpawn(2402, { ...ctx, customerOwned: true }));
  assert.throws(() => recipe.prepareSpawn(2402, { ...ctx, name: 'x";' }));
  assert.throws(() => recipe.args(2402, { ...ctx, editionSlug: "fdfmod" }));
});

test("Arma 3 waits for the query port and subtracts bots", async t => {
  const server = dgram.createSocket("udp4");
  await new Promise(resolve => server.bind(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const packet = Buffer.concat([Buffer.from([255,255,255,255,73,17]), Buffer.from("Test\0Altis\0arma3\0Arma 3\0"),Buffer.from([0,0,5,12,2])]);
  packet.writeUInt16LE(107410 & 0xffff, packet.length - 5);
  server.on("message", (_, remote) => server.send(packet, remote.port, remote.address));
  const room = { gameSlug: "arma-3", port: server.address().port - 1 };
  assert.deepEqual(await queryRoomOccupancy(room), { players: 3, maxPlayers: 12, bots: 2 });
  packet.writeUInt16LE(0, packet.length - 5);
  assert.equal(await queryRoomOccupancy(room), null);
  packet.write("Arma3", packet.indexOf("arma3"));
  assert.deepEqual(await queryRoomOccupancy(room), { players: 3, maxPlayers: 12, bots: 2 });
  packet.writeUInt16LE(730, packet.length - 5);
  assert.equal(await queryRoomOccupancy(room), null);
});

test("each base mission respects both available roles and the original rental allocation", () => {
  for (const [mission, slots] of [["MP_COOP_m01.Stratis",10],["MP_COOP_m02.Stratis",7],
    ["MP_COOP_m03.Altis",10],["MP_COOP_m04.Stratis",11],["MP_Warlords_01.Altis",32]]) {
    const settings = {mission, maxPlayers:32};
    const ctx = {identityProfile:"arma-3-unix-v1", settings};
    assert.equal(privateArmaSettings(2402,ctx).maxPlayers,slots);
    assert.equal(settings.maxPlayers,32);
    settings.maxPlayers = 3;
    assert.equal(privateArmaSettings(2402,ctx).maxPlayers,3);
  }
});

test("CWR requires all six prepared add-ons, server keys and a separately selected private mission", t => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "pb-cwr-")));
  t.after(() => fs.rmSync(root, {recursive:true,force:true}));
  const base = path.join(root,"arma-3");
  const recipe = createArma3Recipe({gamesRoot:root,homeRoot:root,playerLimit:()=>16,onDemand:()=>false});
  const ctx = {partyId:"private",editionSlug:"cold-war-rearmed-iii",settings:{maxPlayers:12}};
  function write(file, value="fixture") {
    const target = path.join(base,file);
    fs.mkdirSync(path.dirname(target),{recursive:true});
    fs.writeFileSync(target,value,{mode:0o700});
  }
  write("arma3server_x64");
  write("addons/missions_f.pbo");
  write("keys/readme.txt");
  const start = (extra={}) => recipe.prepareSpawn(2402,{...ctx,...extra});
  assert.throws(()=>start(),/keys/);
  write("keys/staging.bikey");
  for (const id of ["450814997","497660133","497661914","541888371","583496184","2316343124"]) {
    const file = "workshop/"+id+"/addons/content.pbo";
    write(file,"");
    assert.throws(()=>start(),new RegExp(id));
    write(file);
  }
  assert.throws(()=>start(),/reviewed/);
  const preset = (template,slots) => write("playbound-cwr.json", JSON.stringify({template,slots}));
  for (const pair of [["../file.test",8], ["mp_coop_m01.stratis",10], ["rescue.cain",33], ["rescue.cain",6]]) {
    preset(...pair);
    assert.throws(()=>start(),/mission/);
  }
  write("mpmissions/rescue.cain.pbo");
  assert.throws(()=>start({managed:true}),/private staging/);
  assert.throws(()=>start({settings:{mission:"MP_COOP_m01.Stratis"}}),/mission/);
  assert.equal(fs.existsSync(path.join(base,"private","server.cfg")),false);
  start();
  const cfg = fs.readFileSync(path.join(base,"private","server.cfg"),"utf8");
  assert.match(cfg,/maxPlayers=6;/);
  assert.match(cfg,/template="rescue.cain";/);
  assert.doesNotMatch(cfg,/MP_COOP/);
});

test("the Workshop preset is ordered and readiness requires a live query", async () => {
  const recipe = createArma3Recipe({ gamesRoot: "/games", homeRoot: "/profiles", playerLimit: () => 16, onDemand: () => false });
  const args = recipe.args(2408, { partyId: "room2", editionSlug: "cold-war-rearmed-iii" });
  assert.equal(args.at(-1), "-mod=workshop/450814997;workshop/497660133;workshop/497661914;workshop/541888371;workshop/583496184;workshop/2316343124");
  const live = { exitCode: null, signalCode: null };
  const room = { port: 2408 };
  assert.equal(await recipe.waitReady(room, live, 1000, async () => ({ players: 0 })), true);
  assert.equal(await recipe.waitReady(room, live, 0, async () => null), false);
  assert.equal(await recipe.waitReady(room, live, 1000, async () => {
    live.exitCode = 1;
    return { players: 0 };
  }), false);
});

test("on-demand Arma checks use a new private identity and a built-in mission", () => {
  const paths = { gamesRoot:"/fixture", homeRoot:"/private", playerLimit:()=>4 };
  const recipe = createArma3Recipe({...paths, onDemand:()=>true});
  assert.equal(recipe.binaries[0], "/usr/local/libexec/playbound-isolated-arma-3-data-v1/arma3server_x64");
  assert.equal(recipe.requiresVolumeReceipt, true);
  const options = recipe.startupTestOptions();
  assert.match(options.communityServerId,/^[0-9a-f]{24}$/);
  assert.notEqual(options.communityServerId, recipe.startupTestOptions().communityServerId);
  assert.equal(options.identityProfile, "arma-3-unix-v1");
  assert.ok(options.settings.password);
  assert.deepEqual(recipe.args(2402,options),[]);
  const local = createArma3Recipe({...paths, onDemand:()=>false});
  assert.equal(local.requiresVolumeReceipt, undefined);
  assert.equal(local.startupTestOptions, undefined);
  assert.equal(local.binaries[0],path.join(paths.gamesRoot,"arma-3","arma3server_x64"));
});

test("private Arma 3 only hands typed mission settings to the Unix supervisor", async () => {
  const {customerIsolationLaunch} = await import("./customerIsolation.js");
  const plan = {
    gameSlug:"arma-3", identityProfile:"arma-3-unix-v1", customerOwned:true,
    communityServerId:"b9d3802dbaac2bf16eec0f63", home:"/var/lib/playbound-host",
    binary:"/usr/local/libexec/playbound-isolated-arma-3-data-v1/arma3server_x64", args:[], startupPort:2408,
    serverName:"Friday", settings:{maxPlayers:6, password:"private",mission:"MP_COOP_m03.Altis"},
  };
  const { privateSourceBinary } = await import("./customerIsolation.js");
  assert.equal(privateSourceBinary("arma-3", {...plan, managed:true}), plan.binary);
  assert.equal(privateSourceBinary("arma-3", {...plan, managed:false}), null);
  const handoff = customerIsolationLaunch(plan);
  assert.deepEqual(JSON.parse(handoff.identityRuntime.config), {name:"Friday",...plan.settings});
  assert.equal(handoff.args.length,0);
  for (const bad of [{args:["-mod=untrusted"]},{startupPort:2409},{editionSlug:"cold-war-rearmed-iii"},
    {settings:{...plan.settings,maxPlayers:33}}, {settings:{...plan.settings,password:'";'}},
    {binary:"/tmp/arma3server_x64"}]) assert.throws(()=>customerIsolationLaunch({...plan,...bad}));
});

const startupWarning = "Warning Message: You cannot play/edit this mission; it is dependent on downloadable content that has been deleted.\\na3_characters_f";
const loaded = "addons/characters_f.pbo - 151185";
const missionLog = ["Reading mission ...", "Starting mission:", "Mission file: MP_COOP_m01",
  "Mission world: Stratis", "Mission read.", "Game started."];

function replay(lines) {
  const evidence = missionEvidence("MP_COOP_m01.Stratis");
  for (const line of lines) evidence.observe("12:34:56  " + line);
  return evidence.result();
}

test("Arma 3 distinguishes a stock startup warning from missing mission content", () => {
  const result = replay([loaded, startupWarning, ...missionLog]);
  assert.ok(result.started && result.charactersLoaded && result.earlyCharacterWarning);
  assert.equal(result.missingDependency, false);
  assert.equal(replay([startupWarning, ...missionLog]).missingDependency, true);
  assert.equal(replay([loaded, ...missionLog, startupWarning]).missingDependency, true);
  assert.equal(replay([loaded, startupWarning + ", extra", ...missionLog]).missingDependency, true);
  assert.equal(replay([loaded, missionLog[0], startupWarning, ...missionLog.slice(1)]).missingDependency, true);
});

test("Arma 3 requires the exact file and world, a successful read and a start", () => {
  for (const missing of [0,2,3,4,5]) {
    assert.equal(replay(missionLog.filter((_, i) => i !== missing)).started, false);
  }
  assert.equal(replay(missionLog.map(line => line.replace("Stratis","Altis"))).started, false);
  assert.equal(replay(missionLog.map(line => line.replace("m01","m02"))).started, false);
  assert.equal(replay([...missionLog, "Reading mission ..."]).started, false);
});
