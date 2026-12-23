const test = require("node:test");
const assert = require("node:assert/strict");
const { valid, linkedHost } = require("./forge");
test("Forge suggests only the exact installed edition and always honors the folder picker", async t => {
  const fs = require("node:fs/promises");
  const path = require("node:path");
  const { selectOwnerFolders } = require("./ownerFolders");
  const dir = await fs.mkdtemp(path.join(require("node:os").tmpdir(), "forge-owner-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  await fs.mkdir(path.join(dir, "mods/finmod"), { recursive: true });
  await fs.writeFile(path.join(dir, "PoseidonServer.exe"), "");
  const suggested = [];
  const game = { id: "arma-cold-war-assault-remastered:fdfmod", folder: "FDF" };
  const dialog = { async showOpenDialog(options) {
    suggested.push(options.defaultPath);
    return { canceled: suggested.length === 2, filePaths: ["alternate"] };
  }};
  const resolveEdition = (...parts) => parts.join(":") === game.id ? dir : undefined;
  assert.deepEqual(await selectOwnerFolders(game, dialog, resolveEdition), ["alternate"]);
  await fs.writeFile(path.join(dir, "mods/finmod/mod.json"), "{}");
  assert.equal(await selectOwnerFolders(game, dialog, resolveEdition), null);
  assert.deepEqual(await selectOwnerFolders({ ...game, id: game.id.replace("fdfmod","csla-ii") }, dialog, () => dir), ["alternate"]);
  assert.deepEqual(suggested, [undefined, dir, undefined]);
});
test("Open Fortress requires all three local folders and cancels before staging", async () => {
  const { selectOwnerFolders } = require("./ownerFolders");
  for (const cancel of [1, 2, 3, 4]) {
    const selected = [];
    const paths = await selectOwnerFolders({ id: "team-fortress-2:open-fortress", folder: "SDK" }, {
      async showOpenDialog({title}) {
        selected.push(title);
        return { canceled: selected.length === cancel, filePaths: ["folder"+selected.length] };
      },
    });
    assert.equal(selected.length, Math.min(cancel, 3));
    assert.match(selected[0], /1 of 3.*SDK/);
    if (cancel > 1) assert.match(selected[1], /2 of 3.*232250/);
    if (cancel > 2) assert.match(selected[2], /3 of 3.*open_fortress/);
    assert.deepEqual(paths, cancel === 4 ? ["folder1","folder2","folder3"] : null);
  }
});
test("local dependencies require both folder selections before any import", async () => {
  const { selectOwnerFolders } = require("./ownerFolders");
  for (const [id, label] of [["team-fortress-2:tf2-classified", "232250"], ["triplea", "Temurin"], ["team-fortress-2", null]]) {
    for (const cancelAt of [0, 1, 2]) {
      const titles = [];
      const paths = await selectOwnerFolders({ id, folder: "Server" }, {
        async showOpenDialog({ title }) {
          titles.push(title);
          return { canceled: cancelAt === titles.length, filePaths: ["path" + titles.length] };
        },
      });
      if (cancelAt === 1) assert.equal(titles.length, 1);
      else if (label) assert.ok(titles[1].includes(label));
      else assert.equal(titles.length, 1);
      assert.deepEqual(paths, cancelAt === 1 || (label && cancelAt === 2) ? null : label ? ["path1","path2"] : ["path1"]);
    }
  }
});
test("local imports require the paired Forge account and do not accept renderer file paths", async () => {
  const { createLocalHost } = require("./control");
  let connected = false;
  let imported;
  const machine = {
    forge: true,
    installed: async () => connected,
    importGame: async (game, progress) => {
      progress("Checking local files");
      imported = game;
      return { imported: true };
    },
  };
  const host = createLocalHost(async () => machine);
  const request = { op: "importGame", game: "star-wars-jedi-knight-ii", path: "untrusted" };
  await assert.rejects(host.call(request), /Connect/);
  assert.equal(imported, undefined);
  connected = true;
  assert.deepEqual(await host.call(request), { imported: true });
  assert.equal(imported, request.game);
  assert.deepEqual(await host.call({op:"progress"}), {progress:""});
});
test("Valheim clipboard requires the local paired Forge machine", async () => {
  const { createLocalHost } = require("./control");
  let copies = 0;
  const machine = {
    forge: true, installed: async () => false,
    copyValheimPassword: async () => { copies++; return { copied: true }; },
  };
  const host = createLocalHost(async () => machine);
  const op = "copyValheimPassword";
  await assert.rejects(host.call({op}), /Connect/);
  machine.installed = async () => true;
  machine.remote = true;
  await assert.rejects(host.call({op}), /Connect/);
  assert.equal(copies, 0);
  machine.remote = false;
  assert.deepEqual(await host.call({op}), { copied: true });
  assert.equal(copies, 1);
  const request = { op: "copyJoinPassword", game: "project-zomboid" };
  machine.remote = true;
  await assert.rejects(host.call(request), /Connect/);
  machine.remote = false;
  await assert.rejects(host.call({ ...request, game: "../admin-password" }), /Select a game/);
  machine.copyValheimPassword = async game => { assert.equal(game,request.game); return {copied:true}; };
  assert.deepEqual(await host.call(request), { copied:true });
});
test("the Windows importer restricts clipboard access to private world profiles", async () => {
  const { createLocalHost } = require("./control");
  const seen = [];
  const machine = {
    forge: true, installed: async () => true,
    copyValheimPassword: async game => { seen.push(game); return { copied:true }; },
  };
  const host = createLocalHost(async () => machine);
  const games = ["deus-ex-goty-edition:hx-coop","ark-survival-evolved","project-zomboid","enshrouded","palworld","satisfactory","unreal-tournament","7-days-to-die","valheim"];
  for (const game of games) {
    assert.deepEqual(await host.call({op:"copyJoinPassword",game}), {copied:true});
  }
  for (const game of ["rust","team-fortress-2","goldeneye-source","dont-starve-together","sat","",null,"../pz"]) {
    await assert.rejects(host.call({op:"copyJoinPassword",game}), /Select a game/);
  }
  assert.deepEqual(seen,games);
  await assert.rejects(host.call({op:"copyAdminPassword",game:"palworld"}), /administrator/);
  machine.copyValheimPassword = async (game, admin) => ({ game, admin });
  for (const game of ["project-zomboid","satisfactory"]) {
    assert.deepEqual(await host.call({op:"copyAdminPassword",game}), {game,admin:true});
  }
});
test("owner-only profiles are never part of default Windows downloads", () => {
  const games = require("./gamePorts").catalog;
  const owners = Object.entries(games).filter(([, spec]) => spec.ownerFolder);
  assert.equal(owners.length, 39);
  for (const [id, limit] of Object.entries({
    "team-fortress-2:open-fortress": 16, "firestorm": 8, "soldier-of-fortune-platinum-edition:openmerc": 16,
    "arma-cold-war-assault-remastered:csla-ii": 16, "arma-cold-war-assault-remastered:fdfmod": 16,
    "team-fortress-2:tf2-classified": 16, triplea: 16, "ark-survival-evolved": 8, "renegade-x": 8, "team-fortress-2": 16, "goldeneye-source": 16, "unreal-tournament": 16, rust: 12, "7-days-to-die": 8,
    "project-zomboid": 8, "dont-starve-together": 6, palworld: 8, satisfactory: 8, enshrouded: 8,
    "counter-strike-source": 16, "vintage-story": 16, unturned: 16, "fistful-of-frags": 16, "no-more-room-in-hell": 8,
    "quake-ii-enhanced:original": 16, "core-keeper": 8, "deus-ex-goty-edition:hx-coop":8, trackmania:16, "battlefield-1942-anthology":16, "re-volt-rvgl:rvgl-online":16, "medal-of-honor-allied-assault":16, barotrauma: 16, necesse: 8, valheim: 10,
  })) {
    assert.ok(games[id].ownerFolder);
    assert.equal(games[id].windowsMax ?? games[id].max, limit);
  }
  const downloads = require("./windowsServers").packages;
  for (const [, spec] of owners) {
    assert.ok(["openfortress","fdfmod","csla","openmerc","firestorm","renx","triplea","gog","steam","vintage","steam-lan","ges","oldunreal","hx","rvgl","mohaa","trackmania","bf42"].includes(spec.ownerSource));
    assert.ok(spec.windowsPrepared && !spec.windows && (spec.managed || spec.steam));
    assert.ok(!downloads.some(row => row[5] === spec.title));
  }
});
test("signed release metadata is restricted to the host mirror", () => {
  const pin = {
    digest: "d".repeat(64),
    signer: "c".repeat(40),
    url: "https://mirror.playbound.club/forge/v1/PlayBoundPilot.exe",
  };
  assert.ok(valid(pin));
  for (const altered of [
    { url: "https://example.org/forge/PlayBoundPilot.exe" },
    { signer: "" },
    { digest: "" },
  ])
    assert.ok(!valid({ ...pin, ...altered }));
});
test("Forge checks the seat before installation and reuses pairing across restarts", async () => {
  let state,
    installs = 0,
    issued = 0;
  const machines = [{ id: "other" }];
  const native = {
    status: async () => state,
    install: async () => {
      installs++;
      state = { forge: true };
    },
    pair: async () => {
      state.paired = "machine";
      machines.push({ id: "machine" });
    },
    unlink: async () => {
      state.paired = null;
    },
  };
  const send = async ({ op, id }) => {
    if (op === "list") return { limit: 1, machines };
    if (op === "issue") {
      issued++;
      return { token: "a".repeat(64) };
    }
    if (op === "disconnect") {
      assert.equal(id, "machine");
      machines.pop();
      return;
    }
    throw Error(op);
  };
  const first = linkedHost(native, send);
  await assert.rejects(first.install(() => {}));
  assert.equal(installs, 0);
  machines.pop();
  await first.install(() => {});
  const next = linkedHost(native, send);
  await next.install(() => {});
  assert.equal(installs, 1);
  assert.equal(issued, 1);
  await next.disconnect();
  assert.equal(machines.length, 0);
  assert.equal(await first.installed(), false);
});

test("Windows setup shows staging space and supported configurations", () => {
  const { setupDetails } = require("./nativePackage");
  const setup = setupDetails("C:/Temp", "c:/Program Files");
  assert.equal(setup.space, "42 GiB on C:");
  assert.equal(setupDetails("D:/Temp", "C:/Program Files").space, "14 GiB on D: and 29 GiB on C:");
  const entries = Object.entries({...require("./games.json"),...require("./forgeGames.json")}).filter(([, g]) => g.windows);
  assert.equal(setup.gameCount, new Set(entries.map(([k]) => k.split(":")[0])).size);
  assert.deepEqual(setup.titles.slice().sort(), entries.map(([, g]) => g.title).sort());
});

test("Windows test service upgrade is explicit, idle, entitled and verified before pairing", async () => {
  const account = { machines: [], limit: 1, forgeEnrollment: true };
  const state = { service: true, forge: false, rooms: [{ state: "stopped" }] };
  let repairs = 0, tickets = 0;
  const native = {
    native: true, upgradeAvailable: false, status: async () => state,
    install: async () => assert.fail("must not reinstall"),
    async repair(progress, upgrade) {
      assert.equal(upgrade, true);
      progress("Updating");
      repairs++;
      if (repairs === 1) throw Error("Cancelled");
      if (repairs === 3) state.forge = true;
    },
    async pair() {
      state.paired = "pc";
      account.machines.push({ id: "pc" });
    },
  };
  const machine = linkedHost(native, async ({ op }) => {
    if (op === "list") return account;
    assert.equal(op, "issue");
    tickets++;
    return { token: "a".repeat(64) };
  });
  const { call } = require("./control").createLocalHost(async () => machine);
  const upgrade = () => call({ op: "upgradeForge" });
  assert.equal((await call({ op: "overview" })).pilot.upgradeAvailable, false);
  await assert.rejects(upgrade, /unavailable/);
  native.upgradeAvailable = true;
  await assert.rejects(call({ op: "connect" }), /upgrade/);
  state.rooms[0].state = "online";
  assert.equal((await call({ op: "overview" })).pilot.idle, false);
  await assert.rejects(upgrade, /Stop all/);
  state.rooms[0].state = "stopped";
  account.limit = 0;
  await assert.rejects(upgrade, /allowance/);
  account.limit = 1;
  account.forgeEnrollment = false;
  await assert.rejects(upgrade, /closed/);
  delete account.forgeEnrollment;
  await assert.rejects(upgrade, /verify/);
  account.forgeEnrollment = true;
  assert.equal(repairs, 0);
  await assert.rejects(upgrade, /Cancelled/);
  assert.deepEqual(await call({ op: "progress" }), { progress: "" });
  await assert.rejects(upgrade, /could not be verified/);
  assert.equal(tickets, 0);
  assert.deepEqual(await upgrade(), { connected: true });
  assert.equal(state.paired, "pc");
  await assert.rejects(upgrade, /unavailable/);
  assert.equal(tickets, 1);
});

test("a changed Windows manifest or missing room invalidates a previously signed release", () => {
  const { catalog, matchesCatalog } = require("./forgeCatalog");
  const pin = { upgradeForge: true, ...catalog() };
  assert.ok(matchesCatalog(pin));
  assert.ok(!matchesCatalog({ ...pin, profiles: pin.profiles.slice(1) }));
  assert.ok(!matchesCatalog({ ...pin, upgradeForge: false }));
  for (const name of Object.keys(pin.manifests)) {
    assert.ok(!matchesCatalog({ ...pin, manifests: { ...pin.manifests, [name]: "stale" } }));
  }
});

test("a new Forge release requires exactly the supported Windows imports", () => {
  const { checkRelease, catalog, matchesCatalog } = require("./forgeCatalog");
  const old = { ...catalog(), upgradeForge: true };
  const ids = Object.entries(require("./gamePorts").catalog).filter(([, spec]) => spec.ownerFolder).map(([id]) => id);
  assert.ok(matchesCatalog(old));
  assert.throws(() => checkRelease(old), /import list/);
  for (const ownerProfiles of [[], ids.slice(1), [...ids,ids[0]], [...ids,"unknown"], [false]])
    assert.throws(() => checkRelease({ ...old, ownerProfiles }), /import/);
  const next = checkRelease({ ...old, ownerProfiles: [...ids].reverse() });
  assert.deepEqual(next.ownerProfiles, [...ids].sort());
  assert.ok(matchesCatalog(next));
});
test("an interrupted pairing can link the installed service without starting a game", async () => {
  const state = { service: true, forge: true, native: true, rooms: [], maps: [] };
  const commands = [];
  const machine = linkedHost({
    native: true,
    status: async () => state,
    install: async () => assert.fail("do not reinstall"),
    pair: async () => { state.paired = "host"; },
    command: async ({action}) => { commands.push(action); return state; },
  }, async ({op}) => op === "issue" ? {token: "a".repeat(64)} :
    {machines: state.paired ? [{id:"host"}] : [], forgeEnrollment:true, limit:1});
  const {call} = require("./control").createLocalHost(async () => machine);
  assert.deepEqual(await call({op:"overview"}), {connected:false, relink:true});
  assert.equal((await call({op:"reconnect"})).connected, true);
  assert.deepEqual(commands, ["status"]);
});
