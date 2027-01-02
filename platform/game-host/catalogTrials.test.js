import { isPartyGame } from "./partyGames.js";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  catalogTrials, idTechTrials, managedTrialEnabled, managedTrialGames, managedTrialQuery, prepareConsoleHome,
  parseNwnTrialStatus, parseSoldatStatus, parseTrialConsole,
  parseUT2004Info, parseZombiePanicStatus, readCs2dStatus, readNovaTrial,
} from "./catalogTrials.js";
import { parseSauerbratenInfo, parseSrb2Info, parseRingRacersInfo, parseNzpTrialInfo, LOCAL_QUERY_GAMES, PRIVATE_QUERY_GAMES, queryRoomOccupancy } from "./playerQueries.js";
import { createPortReservations } from "./portReadiness.js";

function testRoot(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-catalog-check-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}

const ctx = { testSpawn: true, rconPassword: "a".repeat(24), settings: { maxPlayers: 6 } };

test("NZP accepts the private Vril map response, never a stray or truncated packet", t => {
  const recipe = catalogTrials(testRoot(t))["nazi-zombies-portable"];
  const port = recipe.portStart;
  const packet = Buffer.from("\x80\x00\x00\x23\x831.1.127.0:28622\0PBTest\0ndu\0\x00\x04\x03", "latin1");
  assert.equal(recipe.startupTestOptions().settings.maxPlayers, 4);
  assert.deepEqual(parseNzpTrialInfo(packet, port), { players: 0, maxPlayers: 4 });
  assert.equal(parseNzpTrialInfo(packet, port + 1), null);
  assert.equal(parseNzpTrialInfo(packet.subarray(0, -1), port), null);
  assert.equal(parseNzpTrialInfo(null, port), null);
  for (const index of [0, 3, 4, 21, 29, 31, 32, 33, 34]) {
    const bad = Buffer.from(packet);
    bad[index] ^= 128;
    assert.equal(parseNzpTrialInfo(bad, port), null);
  }
});

test("SDK 2013 mod requires the dedicated libraries and correct map", t => {
  const slug = "pre-fortress-2", r = catalogTrials(testRoot(t))[slug];
  assert.throws(() => r.prepareSpawn(r.portStart, ctx), /SDK 2013/);
  const status = "map : ctf_2fort at: 0 x\nplayers : 0 humans, 0 bots (6 max)\n";
  assert.deepEqual(parseTrialConsole(slug, status), {players:0, bots:0, maxPlayers:6});
  assert.equal(parseTrialConsole(slug, status.replace("ctf_2fort", "ctf_2fort2")), null);
});

test("id Tech 3 trials reject patch-only directories, empty files and redirected data", t => {
  const root = testRoot(t), trials = catalogTrials(root);
  for (const [slug, {folder, files}] of idTechTrials) {
    const recipe = trials[slug], dir = path.join(root, slug, folder);
    fs.mkdirSync(dir, {recursive:true});
    const missing = slug === "quake-iii-arena" ? "pak0.pk3" : "mp_pak0.pk3";
    for (const name of files) fs.writeFileSync(path.join(dir, name), name === missing ? "" : "patch");
    assert.ok(recipe.startupTestBlocker().endsWith(missing));
    const target = path.join(dir, missing);
    fs.unlinkSync(target);
    assert.throws(() => recipe.prepareSpawn(recipe.portStart, ctx), /licensed game data/);
    if (process.platform !== "win32") {
      fs.symlinkSync(path.join(dir, files.at(-1)), target);
      assert.ok(recipe.startupTestBlocker().endsWith(missing));
    }
  }
});

test("Nova-Life requires matching live slot limits and rejects stale or malformed counts", t => {
  const file = path.join(testRoot(t), "nova-slots.txt");
  assert.equal(readNovaTrial(file, 28690), null);
  for (const bad of ["0 6 8 28690", "7 6 6 28690", "0 6 6 28691", "0 6", "0 0 0 28690", "0 6 6 28690 extra"]) {
    fs.writeFileSync(file, bad);
    assert.equal(readNovaTrial(file, 28690), null, bad);
  }
  fs.writeFileSync(file, "0 10 10 28690");
  fs.utimesSync(file, new Date(), new Date(Date.now() - 200));
  assert.deepEqual(readNovaTrial(file, 28690), {players:0, maxPlayers:10});
  fs.utimesSync(file, 1, 1);
  assert.equal(readNovaTrial(file, 28690), null);
});

test("a missing Nova-Life probe leaves existing worlds untouched after cleanup", t => {
  const root = testRoot(t), slug = "nova-life-amboise";
  const servers = path.join(root, slug, "Servers");
  fs.mkdirSync(path.join(servers,"Existing"), {recursive:true});
  const recipe = catalogTrials(root)[slug];
  assert.throws(() => recipe.prepareSpawn(recipe.portStart, {...ctx}), /ENOENT/);
  recipe.cleanupTestConfig();
  assert.deepEqual(fs.readdirSync(servers), ["Existing"]);
});

test("UT2004 rejects incomplete or unrelated room replies", () => {
  const header = Buffer.alloc(18);
  header.writeUInt32LE(128);
  header.writeUInt32LE(28650, 10);
  const payload = Buffer.from("\x0eUT2004 Server\0\x0aDM-Rankin\0\x0cxDeathMatch\0", "latin1");
  const packet = Buffer.concat([header, payload, Buffer.from([0,0,0,0,10,0,0,0])]);
  assert.deepEqual(parseUT2004Info(packet, 28650), { players: 0, maxPlayers: 10 });
  assert.equal(parseUT2004Info(packet, 28651), null);
  for (let n = 0; n < packet.length; n++) assert.equal(parseUT2004Info(packet.subarray(0, n), 28650), null);
  for (const [index, value] of [[0, 0], [18, 255], [packet.indexOf("xDeathMatch"), 88],
    [packet.length - 8, 11], [packet.length - 4, 0], [packet.length - 4, 33]]) {
    const bad = Buffer.from(packet);
    bad[index] = value;
    assert.equal(parseUT2004Info(bad, 28650), null);
  }
});

test("NWN status is only evidence for the private, running, empty test module", () => {
  const status = [
    "Server Name: PlayBound", "Maximum Clients: 6", "Server Port: 28640",
    "Module Name: DockerDemo", "Module Status: Running", "AutoSave Interval: 0   Public Server: 0 ",
    "ID |         Player Name |        IP Address |      Character Name | CD Key(s)",
    "---+---------------------+-------------------+---------------------+------------", "",
  ].join("\n");
  assert.deepEqual(parseNwnTrialStatus(status, 28640), {players: 0, maxPlayers: 6});
  assert.equal(parseNwnTrialStatus(status, 28641), null);
  for (const bad of [status.slice(0,-2), status + "1 | occupied", status.replace("Running", "Loading"),
    status.replace("Public Server: 0", "Public Server: 1"), status.replace("DockerDemo", "Another"),
    status.replace("Clients: 6", "Clients: 0")]) assert.equal(parseNwnTrialStatus(bad, 28640), null);
});

test("NWN rejects changed fixtures before creating a test profile", t => {
  const root = testRoot(t), slug = "neverwinter-nights-enhanced-edition";
  const directory = path.join(root, slug, "fixtures");
  fs.mkdirSync(directory, {recursive: true});
  fs.writeFileSync(path.join(directory, "DockerDemo.mod"), "unknown");
  const recipe = catalogTrials(root)[slug];
  assert.throws(() => recipe.prepareSpawn(recipe.portStart, ctx), /Unexpected NWN test module/);
  recipe.cleanupTestConfig();
  assert.deepEqual(fs.readdirSync(root), [slug]);
});

test("trials reserve all ports, expose a query and refuse non-test starts", async t => {
  const recipes = catalogTrials(testRoot(t));
  const leases = createPortReservations(() => true);
  for (const [slug, recipe] of Object.entries(recipes)) {
    assert.ok(recipe.privateTrial && PRIVATE_QUERY_GAMES.has(slug), slug);
    assert.equal(LOCAL_QUERY_GAMES.has(slug), isPartyGame(slug), slug);
    if (!isPartyGame(slug)) assert.equal(await queryRoomOccupancy({gameSlug:slug, port:recipe.portStart}), null);
    assert.equal(await leases.allocate(recipe, slug), recipe.portStart);
    assert.equal(await leases.allocate(recipe, slug), null);
    for (const unsafe of [{testSpawn:false}, {managed:true}, {customerOwned:true}, {identityProfile:"tenant"}, {settings:{maxPlayers:2.5}}]) {
      assert.throws(() => recipe.args(recipe.portStart, {...ctx,...unsafe}), /Private catalog|Invalid trial/);
    }
    assert.throws(() => recipe.args(recipe.portStart + 1, ctx), /Private catalog/);
  }
});

test("managed trial games stay unavailable on a normal host even with a matching room ID", t => {
  const recipes = catalogTrials(testRoot(t));
  for (const gameSlug of managedTrialGames) {
    const recipe = recipes[gameSlug];
    assert.equal(managedTrialEnabled(gameSlug), false);
    const communityServerId = "b".repeat(24);
    assert.equal(managedTrialQuery({ gameSlug, communityServerId, port: recipe.portStart }), false);
    const request = { managed: true, partyId: communityServerId, settings: { maxPlayers: 10 } };
    assert.throws(() => recipe.args(recipe.portStart, request), /Private catalog/);
    assert.equal(recipe.portEnd - recipe.portStart + 1, recipe.portSpan);
  }
});

for (const game of ["zps", "dystopia", "pvkii", "pf2"]) test(game + " console trials keep secrets, logs and settings out of the shared installation", { skip: process.platform !== "linux" }, t => {
  const root = testRoot(t), a = testRoot(t), b = testRoot(t);
  for (const dir of ["Steam", "steamapps", `${game}/cfg`, `${game}/logs`, `${game}/maps`]) {
    fs.mkdirSync(path.join(root, dir), { recursive: true });
  }
  const cfg = path.join(root, `${game}/cfg`);
  for (const name of ["valve.rc", "config_default.cfg", "server.cfg"]) fs.writeFileSync(path.join(cfg, name), name);
  fs.writeFileSync(path.join(root, `${game}/logs/history.log`), "old room");
  assert.throws(() => prepareConsoleHome(root, a, game, "x".repeat(24) + "\nquit"), /private console/);
  assert.throws(() => prepareConsoleHome(root, a, "../zps", "a".repeat(24)), /Unexpected/);
  for (const [home, char] of [[a, "a"], [b, "b"]]) {
    prepareConsoleHome(root, home, game, char.repeat(24));
    assert.equal(fs.realpathSync(path.join(home, `${game}/maps`)), path.join(root, `${game}/maps`));
    for (const name of ["Steam", "steamapps", `${game}/cfg/server.cfg`, `${game}/logs/history.log`]) {
      assert.equal(fs.existsSync(path.join(home, name)), false);
    }
    const file = path.join(home, `${game}/cfg/pb-trial.cfg`);
    assert.equal(fs.statSync(file).mode & 0o777, 0o600);
    assert.ok(fs.readFileSync(file, "utf8").includes(char.repeat(24)));
    assert.throws(() => prepareConsoleHome(root, home, game, "c".repeat(24)), /EEXIST/);
    fs.writeFileSync(path.join(home, `${game}/cfg/config_default.cfg`), char);
  }
  assert.equal(fs.readFileSync(path.join(a, `${game}/cfg/config_default.cfg`), "utf8"), "a");
  assert.equal(fs.readFileSync(path.join(cfg, "config_default.cfg"), "utf8"), "config_default.cfg");
  assert.equal(fs.existsSync(path.join(cfg, "pb-trial.cfg")), false);
});

test("private readiness uses the requested capacity even when a different room answers first", async t => {
  const recipe = catalogTrials(testRoot(t)).srb2;
  const room = { settings: { maxPlayers: 10 } };
  const replies = [6, 10];
  const ready = await recipe.waitReady(room, { exitCode: null }, 5000, async () =>
    ({ players: 0, maxPlayers: replies.shift() }));
  assert.equal(ready, true);
  assert.deepEqual(replies, []);
});

test("Cube 2 respects existing config and only removes its own file", t => {
  const root = testRoot(t), r = catalogTrials(root)["cube-2-sauerbraten"];
  fs.mkdirSync(r.cwd());
  const file = path.join(r.cwd(), "server-init.cfg");
  fs.writeFileSync(file, "original");
  assert.throws(() => r.prepareSpawn(r.portStart, ctx), /EEXIST/);
  r.cleanupTestConfig();
  assert.equal(fs.readFileSync(file, "utf8"), "original");
  fs.unlinkSync(file);
  r.prepareSpawn(r.portStart, ctx);
  const cfg = fs.readFileSync(file,"utf8");
  assert.match(cfg, /maxclients 6\n/);
  assert.match(cfg, /updatemaster 0\nserverip 127\.0\.0\.1/);
  r.cleanupTestConfig();
  assert.ok(!fs.existsSync(file));
});

test("CS2D ignores stale or non-LAN reports and leaves the stock files intact", t => {
  const root = testRoot(t), r = catalogTrials(root).cs2d;
  const stock = path.join(root, "cs2d");
  const cfg = path.join(stock, "sys", "server.cfg");
  const lua = path.join(stock, "sys", "lua", "server.lua");
  fs.mkdirSync(path.dirname(lua), { recursive: true });
  fs.writeFileSync(r.binaries[0], "fixture");
  const original = "sv_lan 0\r\nsv_maptransfer 1\r\nbot_autofill 1\r\nbot_count 0\r\nbot_keepfreeslots 0\r\n";
  fs.writeFileSync(cfg, original);
  fs.writeFileSync(lua, "original");
  fs.writeFileSync(path.join(stock, "pb-status.txt"), "de_dust2 0 6 1");
  const room = {...ctx, settings:{maxPlayers:6,botTarget:3}};
  r.prepareSpawn(r.portStart, room);
  const file = room.cs2dReadout;
  assert.equal(fs.readFileSync(path.join(r.cwd(),"sys","server.cfg"),"utf8"),
    "sv_lan 1\r\nsv_maptransfer 0\r\nbot_autofill 0\r\nbot_count 3\r\nbot_keepfreeslots 1\r\n");
  assert.equal(readCs2dStatus(file), null);
  assert.notEqual(r.resolveBinary(r.binaries, room), r.binaries[0]);
  const hook = fs.readFileSync(path.join(r.cwd(), "sys", "lua", "server.lua"), "utf8");
  assert.match(hook, /player\(id,"bot"\)/);
  for (const bad of ["de_dust2 0 6 1", "de_dust2 0 0 6 0", "de_dust2 7 0 6 1", "de_dust2 2 5 6 1", "de_dust 0 0 6 1"]) {
    fs.writeFileSync(file, bad);
    assert.equal(readCs2dStatus(file), null);
  }
  for (const [players, bots] of [[0,0],[0,5],[2,3],[1,5],[6,0]]) {
    fs.writeFileSync(file, `de_dust2 ${players} ${bots} 6 1`);
    fs.utimesSync(file, new Date(), new Date(Date.now() - 250));
    assert.deepEqual(readCs2dStatus(file), {players, bots, maxPlayers:6});
  }
  fs.utimesSync(file, 1, 1);
  assert.equal(readCs2dStatus(file), null);
  r.cleanupTestConfig();
  assert.equal(fs.existsSync(file), false);
  assert.equal(fs.readFileSync(lua, "utf8"), "original");
  assert.equal(fs.readFileSync(cfg, "utf8"), original);
  fs.appendFileSync(cfg, "bot_count 6\r\n");
  assert.throws(() => r.prepareSpawn(r.portStart, room), /Unexpected CS2D/);
  r.cleanupTestConfig();
});

test("private bot trials reserve a human seat and check the requested bot count", async t => {
  const trials = catalogTrials(testRoot(t));
  for (const r of [trials.soldat, trials.cs2d]) {
    for (const botTarget of [-1, 6, 7, 1.5, "3"]) {
      assert.throws(() => r.prepareSpawn(r.portStart, {...ctx, settings:{maxPlayers:6,botTarget}}), /human/);
    }
  }
  const room = {...ctx, settings:{maxPlayers:6,botTarget:3}};
  let queries = 0;
  const ready = await trials.soldat.waitReady(room, {exitCode:null}, 5000, async () =>
    ({players:0, bots:++queries, maxPlayers:6}));
  assert.equal(ready, true);
  assert.equal(queries, 3);
});

test("Sauerbraten requires a complete reply with the echoed query and protocol 260", () => {
  const packet = Buffer.from([13,0,5,128,4,1,0,0,6,0,0,80,66,0]);
  assert.deepEqual(parseSauerbratenInfo(packet,13), {players:0,maxPlayers:6});
  assert.equal(parseSauerbratenInfo(packet,12), null);
  for (let n = 0; n < packet.length; n++) assert.equal(parseSauerbratenInfo(packet.subarray(0,n),13), null);
  packet[1] = 7;
  assert.equal(parseSauerbratenInfo(packet,13), null);
  packet[1] = 0;
  packet[4] = 5;
  assert.equal(parseSauerbratenInfo(packet,13), null);
});

test("SRB2 validates the map, release, timestamp and packet integrity", () => {
  const packet = Buffer.alloc(414);
  packet.set([13,0,255,5],6);
  packet.write("SRB2",10);
  packet.set([202,15,2,10],26);
  packet.writeUInt32LE(42,59);
  packet.write("MAP01",99);
  function update() {
    packet.writeUInt32LE(packet.subarray(4).reduce((n,b,i) => n + b*(i+1),0x1234567),0);
  }
  update();
  assert.deepEqual(parseSrb2Info(packet,42), { players:2,maxPlayers:10 });
  assert.equal(parseSrb2Info(packet,43),null);
  packet[28] = 3;
  assert.equal(parseSrb2Info(packet,42),null);
  packet[27] = 14;
  update();
  assert.equal(parseSrb2Info(packet,42),null);
  assert.equal(parseSrb2Info(packet.subarray(0,32),42),null);
});

test("Ring Racers reads capacity after the revision bytes and requires a loaded map", () => {
  const packet = Buffer.alloc(412);
  packet.set([13, 0, 255, 0], 6);
  packet.write("RingRacers", 10);
  packet.set([2, 4, 0, 0, 10, 12, 0, 6, 0], 26);
  packet.write("Race", 35);
  packet.writeUInt32LE(1234, 63);
  packet.write("Robotnik Coaster", 103);
  const update = () => packet.writeUInt32LE(packet.subarray(4).reduce((n, b, i) => n + b * (i + 1), 0x1234567), 0);
  update();
  assert.deepEqual(parseRingRacersInfo(packet, 1234), { players: 0, maxPlayers: 6 });
  assert.equal(parseSrb2Info(packet, 1234), null);
  assert.equal(parseRingRacersInfo(packet, 4321), null);
  packet[32] = 1;
  assert.equal(parseRingRacersInfo(packet, 1234), null);
  update();
  assert.deepEqual(parseRingRacersInfo(packet, 1234), { players: 1, maxPlayers: 6 });
  packet[103] = 0;
  update();
  assert.equal(parseRingRacersInfo(packet, 1234), null);
});

test("Source and Sven console responses must identify the selected map", () => {
  const source = "map     : dys_broadcast at: 0 x, 0 y, 0 z\nplayers : 1 humans, 2 bots (6 max)\n";
  assert.deepEqual(parseTrialConsole("dystopia",source),{players:1,bots:2,maxPlayers:6});
  assert.equal(parseTrialConsole("pirates-vikings-and-knights-ii",source),null);
  assert.deepEqual(parseTrialConsole("sven-co-op","map : svencoop1 at: 0 x\nplayers : 0 active (10 max)\n"),{players:0,maxPlayers:10});
  assert.equal(parseTrialConsole("sven-co-op","map : svencoop11\nplayers : 0 active (10 max)"),null);
  assert.equal(parseTrialConsole("sven-co-op","map : svencoop1\nplayers : 11 active (10 max)"),null);
});

test("Zombie Panic requires a map, users and capacity even when status is blank", () => {
  const map = '"host_map" = "zps_asylum" ( def. "" )', limit = '"maxplayers" is "6"';
  assert.deepEqual(parseZombiePanicStatus(map,"0 users\n",limit), {players:0,maxPlayers:6});
  assert.equal(parseZombiePanicStatus(map,"",limit),null);
  assert.equal(parseZombiePanicStatus(map,"7 users",limit),null);
  assert.equal(parseZombiePanicStatus("","0 users",limit),null);
});

test("Soldat never uses the master binary after a private config is created", t => {
  const root = testRoot(t), r = catalogTrials(root).soldat;
  const base = r.binaries[0], folder = path.dirname(base);
  fs.mkdirSync(folder,{recursive:true});
  fs.writeFileSync(base,"test");
  const original = "Port=1\nMax_Players=32\nAdmin_Password=\nConnection=Internet\nLobby_Register=1\nASE_Register=1\nServer_Name=Test\n" +
    "Random_Bots=2\nRandom_Bots_1=0\nRandom_Bots_2=0\nRandom_Bots_3=1\nRandom_Bots_4=1\n";
  fs.writeFileSync(path.join(folder,"soldat.ini"),original);
  r.prepareSpawn(r.portStart,{...ctx, settings:{maxPlayers:6,botTarget:5}});
  assert.match(fs.readFileSync(path.join(r.cwd(),"soldat.ini"),"utf8"),
    /Random_Bots=0\nRandom_Bots_1=3\nRandom_Bots_2=2\nRandom_Bots_3=0\nRandom_Bots_4=0/);
  const copy = r.resolveBinary(r.binaries,ctx);
  assert.notEqual(copy,base);
  assert.equal(path.dirname(copy),r.cwd());
  assert.match(fs.readFileSync(path.join(r.cwd(),"soldat.ini"),"utf8"),/Max_Players=6\nAdmin_Password=a+\nConnection=LAN\nLobby_Register=0/);
  r.cleanupTestConfig();
  assert.equal(fs.existsSync(copy),false);
  assert.equal(fs.readFileSync(path.join(folder,"soldat.ini"),"utf8"),original);
});

test("Soldat discards incomplete frames and omits player identities", () => {
  const frame = Buffer.alloc(1992);
  frame[1944]=7; frame[1972]=6;
  frame[0]=frame[25]=frame[50]=4;
  frame[1186]=5;
  frame[1504]=1; frame[1505]=2; frame[1506]=3;
  assert.deepEqual(parseSoldatStatus(frame),{players:0,bots:2,maxPlayers:6});
  frame[1536]=127;
  assert.deepEqual(parseSoldatStatus(frame),{players:1,bots:1,maxPlayers:6});
  frame[31*25]=4;
  frame[1536+31*4+3]=1;
  assert.deepEqual(parseSoldatStatus(frame),{players:2,bots:1,maxPlayers:6});
  assert.equal(parseSoldatStatus(frame.subarray(0,1991)),null);
  frame[1972]=1;
  assert.equal(parseSoldatStatus(frame),null);
});
