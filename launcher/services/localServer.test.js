/**
 * What we put on a game server's command line.
 *
 * Run: node services/localServer.test.js
 */

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { buildServerArgs, cvarArgs, writeServerConfig } = require("./localServer");

const ET_HOST = {
  argsTemplate: ["+set", "dedicated", "1", "+set", "net_port", "{port}"],
};

test("fills the port into the game's own host template", () => {
  const args = buildServerArgs({ hostLaunch: ET_HOST, port: 27960, settings: {} });
  assert.deepEqual(args, ["+set", "dedicated", "1", "+set", "net_port", "27960"]);
});

test("appends declared settings as cvars", () => {
  const args = buildServerArgs({
    hostLaunch: ET_HOST,
    port: 27960,
    settings: { g_gametype: 2, sv_maxclients: 32 },
  });
  assert.deepEqual(args.slice(6), ["+set", "g_gametype", "2", "+set", "sv_maxclients", "32"]);
});

test("writes booleans the way a cvar wants them", () => {
  // `+set g_friendlyFire false` is a non-empty string, which is to say it turns
  // friendly fire on.
  assert.deepEqual(cvarArgs({ g_friendlyFire: false }), ["+set", "g_friendlyFire", "0"]);
  assert.deepEqual(cvarArgs({ g_friendlyFire: true }), ["+set", "g_friendlyFire", "1"]);
});

test("refuses a value that would become a second console command", () => {
  /*
   * These land on a command line the game parses as console input. A value
   * carrying a quote or a semicolon stops being a value — the platform coerces
   * against the schema before this, and this is the second gate.
   */
  assert.deepEqual(cvarArgs({ map: 'oasis"; quit' }), []);
  assert.deepEqual(cvarArgs({ map: "oasis\nquit" }), []);
  assert.deepEqual(cvarArgs({ map: "goldrush" }), ["+set", "map", "goldrush"]);
});

test("says no rather than guessing when a game declares no host template", () => {
  // Eleven games declare one. Inventing argv for the rest would spawn a client
  // that sits on a title screen while the party waits for a server.
  assert.equal(buildServerArgs({ hostLaunch: {}, port: 1, settings: {} }), null);
  assert.equal(buildServerArgs({ hostLaunch: null, port: 1, settings: {} }), null);
});

test("substitutes into templates that carry the port inside a longer argument", () => {
  const args = buildServerArgs({
    hostLaunch: { argsTemplate: ["Server.ListenPort={port}"] },
    port: 1255,
    settings: {},
  });
  assert.deepEqual(args, ["Server.ListenPort=1255"]);
});

test("substitutes serverName into host templates with {name}", () => {
  const args = buildServerArgs({
    hostLaunch: { argsTemplate: ["+set", "sv_hostname", "{name}"] },
    port: 27960,
    serverName: "Alice's Server",
    settings: {},
  });
  assert.deepEqual(args, ["+set", "sv_hostname", "Alice's Server"]);
});

test("writes TES3MP config-file server settings", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "playbound-tes3mp-"));
  const file = path.join(dir, "tes3mp-server-default.cfg");
  const scriptsDir = path.join(dir, "server", "scripts");
  fs.mkdirSync(scriptsDir, { recursive: true });
  fs.writeFileSync(path.join(scriptsDir, "config.lua"), 'config.gameMode = "Default"\n');
  fs.writeFileSync(file, "[General]\nport = 25565\nmaximumPlayers = 64\nhostname = TES3MP server\npassword =\n");
  writeServerConfig(dir, {
    configFile: "tes3mp-server-default.cfg",
    configKeys: ["port", "hostname", "maximumPlayers", "password"],
    scriptConfigFile: "server/scripts/config.lua",
    scriptConfigKeys: ["gameMode"],
  }, 25570, { gameMode: "Roleplay", hostname: "Friends only", maximumPlayers: 6, password: "scrib" });
  const actual = fs.readFileSync(file, "utf8");
  assert.match(actual, /^port = 25570$/m);
  assert.match(actual, /^hostname = Friends only$/m);
  assert.match(actual, /^maximumPlayers = 6$/m);
  assert.match(actual, /^password = scrib$/m);
  assert.match(fs.readFileSync(path.join(scriptsDir, "config.lua"), "utf8"), /^config\.gameMode = "Roleplay"$/m);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("prepareTes3mpAdmin injects party-host allowlist into server/", () => {
  const { prepareTes3mpAdmin } = require("./localServer");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "playbound-tes3mp-admin-"));
  const scriptsDir = path.join(dir, "server", "scripts");
  fs.mkdirSync(scriptsDir, { recursive: true });
  fs.writeFileSync(path.join(scriptsDir, "customScripts.lua"), "-- custom\n", "utf8");
  prepareTes3mpAdmin(
    dir,
    { configFile: "tes3mp-server-default.cfg", binaryHint: "tes3mp-server" },
    ["PartyHost"]
  );
  const allowlist = JSON.parse(
    fs.readFileSync(path.join(dir, "server", "data", "playbound-admins.json"), "utf8")
  );
  assert.deepEqual(allowlist, ["PartyHost"]);
  assert.ok(fs.existsSync(path.join(dir, "server", "scripts", "custom", "playboundAdmin.lua")));
  assert.match(
    fs.readFileSync(path.join(scriptsDir, "customScripts.lua"), "utf8"),
    /require\("custom\/playboundAdmin"\)/
  );
  fs.rmSync(dir, { recursive: true, force: true });
});

test("Dark Forces Co-op: writes the shipped server config and keeps it reachable", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pb-dfcoop-"));
  const hostLaunch = {
    binaryHint: "DarkForcesCoop.exe",
    argsTemplate: ["-gDark", "--coop-dedicated", "DedicatedCampaign.cfg"],
    configFile: "DedicatedCampaign.cfg",
    configKeys: ["port", "bind", "mission", "difficulty", "lives", "friendly_fire"],
    configValues: { bind: "0.0.0.0" },
  };
  const file = path.join(dir, "DedicatedCampaign.cfg");
  fs.writeFileSync(file, "# Comment\nbind=127.0.0.1\nport=33101\nminimum_players=2\nmission=1\ndifficulty=1\nlives=unlimited\nfriendly_fire=0\n");
  const settings = { mission: "4", lives: "three" };
  writeServerConfig(dir, hostLaunch, 33101, { ...settings, bind: "10.0.0.1" }, "Party");
  assert.equal(
    fs.readFileSync(file, "utf8"),
    "# Comment\nbind = 0.0.0.0\nport = 33101\nminimum_players=2\nmission = 4\ndifficulty=1\nlives = three\nfriendly_fire=0\n"
  );
  // The parser rejects unknown arguments, so settings must not reach the command line.
  assert.deepEqual(buildServerArgs({ hostLaunch, port: 33101, settings }), hostLaunch.argsTemplate);
  assert.throws(() => buildServerArgs({ hostLaunch, port: 33101, settings: { nope: "1" } }));
  fs.rmSync(dir, { recursive: true, force: true });
});
