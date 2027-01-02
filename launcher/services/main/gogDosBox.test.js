"use strict";
const assert = require("node:assert/strict");
const test = require("node:test");
const path = require("node:path");
const os = require("node:os");
const fs = require("node:fs/promises");
const { verifiedGogLaunch, gogDosBoxArgs } = require("./gogPresence");
const { refreshEditionFixes } = require("../launchFixes/refresh");

async function fixture(t, product, stem) {
  // Windows runners can supply an 8.3 alias for TEMP. The launcher resolves
  // the executable before building absolute config paths, so do the same here.
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "PlayBound GOG ")));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const exe = path.join(root, "DOSBOX", "DOSBox.exe");
  const base = path.join(root, stem + ".conf");
  const single = path.join(root, stem + "_single.conf");
  await fs.mkdir(path.dirname(exe));
  for (const file of [exe, base, single]) await fs.writeFile(file, "original");
  const primary = { path: "DOSBOX\\DOSBox.exe", isPrimary: true, type: "FileTask",
    arguments: '-conf "..\\' + path.basename(base) + '" -conf "..\\' + path.basename(single) + '" -noconsole -c "exit"' };
  const write = (task = {}, game = {}) => fs.writeFile(path.join(root, "goggame-" + product + ".info"),
    "\uFEFF" + JSON.stringify({ name: "Classic", gameId: product, rootGameId: product, playTasks: [{ ...primary, ...task }], ...game }));
  await write();
  const read = (options = {}) => gogDosBoxArgs(product, exe, { platform: "win32", edition: "official",
    fixes: { gogDosBox: true }, args: [], ...options });
  return { root, exe, base, single, write, primary, read };
}

for (const [product, stem] of [
  ["1207658969", "dosboxSC2000"],
  ["1445250340", "dosboxXCOMUD"],
  ["1207659193", "dosboxSWARS"],
  ["1207659195", "dosboxSC"],
  ["1207658953", "dosboxSlip5k"],
  ["1207661233", "dosboxMM4-5"],
]) {
  test("selects only installed primary GOG configs and verifies their order for " + product, async t => {
    const { base, single, exe, write, read } = await fixture(t, product, stem);
    const args = await read();
    assert.deepEqual(args, ["-conf", base, "-conf", single, "-noconsole", "-c", "exit"]);
    assert.equal(await verifiedGogLaunch(product, exe, args), true);
    assert.equal(await verifiedGogLaunch(product, exe, []), false);
    assert.equal(await verifiedGogLaunch(product, exe, ["-conf", single, "-conf", base]), false);
    await write({ arguments: '-conf "' + base + '" -conf "' + single + '"' });
    assert.deepEqual(await read(), ["-conf", base, "-conf", single]);
    assert.equal(await fs.readFile(single, "utf8"), "original");
    await fs.unlink(single);
    assert.equal(await read(), null);
    assert.equal(await verifiedGogLaunch(product, exe, args), false);
    const relative = ["-conf", "..\\" + path.basename(base), "-conf", "..\\" + path.basename(single)];
    await write({ arguments: relative.join(" ") });
    assert.equal(await verifiedGogLaunch(product, exe, relative), false);
  });
}

test("registered and offline installs select the same GOG task over a utility icon", async t => {
  const { readStoreInventory } = require("../storeInventory");
  const product = "1207658969";
  const { root, exe, write, base, single } = await fixture(t, product, "dosboxSC2000");
  const utility = path.join(root, "settings.exe");
  await fs.writeFile(utility, "");
  const registry = [{ PSChildName: "GOG " + product + "_is1", DisplayName: "Classic",
    InstallLocation: root, DisplayIcon: utility }];
  const scan = (rows, ids = [product]) => readStoreInventory({ uninstallRows: rows, gogProducts: new Set(ids),
    findExecutable: () => null, accept: r => r.dir === root });
  // Keep the root scan isolated from unrelated temporary directories.
  const library = await fs.mkdtemp(path.join(os.tmpdir(), "PB Library "));
  t.after(() => fs.rm(library, { recursive: true, force: true }));
  const copy = path.join(library, "Classic");
  await fs.cp(root, copy, { recursive: true });
  const offline = readStoreInventory({ gameRoots: [library], findExecutable: () => null });
  assert.equal(offline[0].exe, path.join(copy, "DOSBOX", "DOSBox.exe"));
  const [game] = scan(registry);
  assert.equal(scan(registry, ["1234567890"])[0].exe, utility);
  assert.equal(game.exe, exe);
  assert.equal(game.gogPrimary, true);
  const args = await gogDosBoxArgs(game.storeId, game.exe, { platform: "win32", store: game.store,
    fixes: { gogDosBox: true }, args: [] });
  assert.deepEqual(args.slice(0, 4), ["-conf", base, "-conf", single]);
  assert.equal(await verifiedGogLaunch(product, game.exe, args), true);
  await write({}, { rootGameId: "1234567890" });
  assert.equal(scan(registry)[0].exe, utility);
  await write({ path: "../Classic/DOSBOX/DOSBox.exe" });
  assert.equal(scan(registry)[0].exe, utility);
});

test("keeps nonstandard tasks, other products, custom settings and editions untouched", async t => {
  const { write, primary, read } = await fixture(t, "1207658969", "dosboxSC2000");
  for (const override of [{ args: ["-conf", "custom.conf"] }, { platform: "linux" }, { edition: "opensc2k" },
    { store: "steam" }, { mod: true }, { custom: true }, { join: {} }, { fixes: {} }, { fixes: null }]) {
    assert.equal(await read(override), null);
  }
  for (const task of [{ path: "../DOSBOX/DOSBox.exe" }, { isPrimary: false }, { arguments: primary.arguments + " -c extra" },
    { arguments: primary.arguments.replace("_single", "_settings") }, { arguments: primary.arguments.replace("..", "../..") },
    { arguments: null }, { arguments: "-c exit" }]) {
    await write(task);
    assert.equal(await read(), null);
  }
  for (const metadata of [{ gameId: "12345678" }, { rootGameId: "12345678" }, { playTasks: [primary, primary] }]) {
    await write({}, metadata);
    assert.equal(await read(), null);
  }
});

test("an edition opt-out survives offline startup, and cleared recipes stay cleared", async t => {
  const { read } = await fixture(t, "1207658969", "dosboxSC2000");
  const gameFixes = { gogDosBox: true };
  const online = await refreshEditionFixes({ gameFixes, editionSlug: "official",
    loadEdition: async () => ({ installConfig: { playbound_installer: { fixes: { gogDosBox: false } } } }) });
  const offline = async (gameFixes, cachedEditionFixes) => refreshEditionFixes({ gameFixes, cachedEditionFixes,
    editionSlug: "official", loadEdition: async () => { throw Error("offline"); } });
  assert.equal(await read(online), null);
  assert.equal(await read(await offline(gameFixes, online.editionFixes)), null);
  assert.equal(await read(await offline(null, null)), null);
  assert.equal((await read(await offline(gameFixes, null)))[0], "-conf");
});
