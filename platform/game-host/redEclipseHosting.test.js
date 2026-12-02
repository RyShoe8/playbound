import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createDedicatedRecipes } from "./dedicatedRecipes.js";
import { INSTALLATION_TARGETS } from "./installationTargets.js";
import { REVIEWED_COMPONENTS } from "./reviewedComponentUpdates.js";
import { automaticInstallationUpdate, latestInstallationBuild } from "./dailyInstallationUpdates.js";
import { redEclipseIdentityConfiguration } from "./customerIsolation.js";

test("Red Eclipse private runtime accepts only the pinned engine, port pair and typed settings", () => {
  const id = "0123456789abcdef01234567", home = "/var/lib/playbound-host", port = 28801;
  const base = { communityServerId: id, home, startupPort: port,
    binary: "/opt/playbound-host/games/red-eclipse/redeclipse_server_linux",
    args: [`-h${path.join(home, "red-eclipse-servers", `pb-${id}`)}`, `-sp${port}`],
    serverName: "Private Red Eclipse", settings: { maxPlayers: 4, map: "rift" } };
  assert.deepEqual(redEclipseIdentityConfiguration(base), { name: "Private Red Eclipse", maxPlayers: 4, map: "rift" });
  for (const change of [
    { binary: "/tmp/server" }, { startupPort: 28802 }, { home: "/tmp" },
    { args: [...base.args, "+exec", "payload"] }, { serverName: "bad;quit" },
    { settings: { maxPlayers: 17, map: "rift" } },
    { settings: { maxPlayers: 4, map: "rift", exec: "payload" } },
    { settings: { maxPlayers: 4, map: "../other" } },
  ]) assert.throws(() => redEclipseIdentityConfiguration({ ...base, ...change }));
});

test("Red Eclipse uses the reviewed client-matched server and a private two-port room", async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-red-eclipse-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const games = path.join(root, "games"), home = path.join(root, "home");
  const installed = path.join(games, "red-eclipse");
  fs.mkdirSync(installed, { recursive: true });
  fs.mkdirSync(home);
  const binary = path.join(installed, "redeclipse_server_linux");
  fs.writeFileSync(binary, "fixture");
  fs.writeFileSync(path.join(installed, "version.txt"), "dd7a22eade908bf4aef36969509b27512cb30fd3\n");
  const recipes = createDedicatedRecipes({ fs, path, GAMES_ROOT: games, HOST_HOME: home,
    gameBin: () => [],
    isolatedHomeEnv: () => () => ({}),
    firstExisting: files => files.find(file => fs.existsSync(file)) || null,
    managedPlayerLimit: () => 8,
    settingToken: (_slug, _ctx, _key, fallback) => fallback,
    customerHomeDir: () => { throw new Error("not a customer fixture"); },
  });
  const recipe = recipes["red-eclipse"], ctx = { partyId: "red-test", name: "Room; hacked" };
  assert.equal(recipe.portSpan, 2);
  assert.equal(recipe.portStride, 2);
  assert.equal(recipe.resolveBinary(recipe.binaries), binary);
  await recipe.prepareSpawn(28801, ctx);
  const config = fs.readFileSync(path.join(home, "red-eclipse-servers-rooms", "pb-red-test", "servinit.cfg"), "utf8");
  assert.match(config, /^serverport 28801$/m);
  assert.match(config, /^httpserver 0$/m);
  assert.match(config, /^sv_serverclients 8$/m);
  assert.match(config, /^sv_serverspectators 1$/m);
  assert.match(config, /^sv_defaultmap rift$/m);
  assert.doesNotMatch(config, /Room; hacked/);
  assert.deepEqual(recipe.args(28801, ctx), [`-h${path.join(home, "red-eclipse-servers-rooms", "pb-red-test")}`, "-sp28801"]);
  assert.equal(recipe.spawnEnv(28801, ctx).LD_LIBRARY_PATH, path.join(installed, "bin", "amd64"));
  fs.writeFileSync(path.join(installed, "version.txt"), "wrong release");
  assert.equal(recipe.resolveBinary(recipe.binaries), null);
});

test("Red Eclipse release discovery is advisory until matching client and assets are reviewed", async () => {
  assert.equal(INSTALLATION_TARGETS["red-eclipse"].strategy, "reviewed-component");
  assert.equal(REVIEWED_COMPONENTS["red-eclipse"].version, "v2.0.0");
  assert.equal(automaticInstallationUpdate("red-eclipse"), true);
  const latest = await latestInstallationBuild("red-eclipse", { request: async () => Response.json({ draft: false, prerelease: false, tag_name: "v2.1.0" }) });
  assert.equal(latest, "v2.1.0");
});
