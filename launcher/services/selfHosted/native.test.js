const test = require("node:test");
const assert = require("node:assert/strict");
const { createLocalHost } = require("./control");
const { stagedMachine } = require("./gateway");
const { verify } = require("./nativePackage");

test("native and Ubuntu pilots bind test parties to their own responsive room", async () => {
  for (const native of [false, true]) {
    const port = native ? 27969 : 27960;
    const ip = native ? "127.0.0.1" : "172.20.1.2";
    let endpoint;
    let online = true;
    const machine = stagedMachine(
      {
        native,
        installed: async () => true,
        identity: async () => "test",
        command: async () => ({
          native,
          ip,
          maps: ["oa_dm1"],
          rooms: [
            { port, state: online ? "online" : "stopped", map: "oa_dm1" },
            { port: native ? 27960 : 27969, state: "online" },
          ],
        }),
      },
      {
        rpc: async (message) => {
          if (message.op === "request")
            return { key: "job", lease: "lease", payload: message.action };
          if (message.op === "ack") endpoint = message.host;
          if (message.op === "party") return { host: endpoint };
        },
      },
    );
    const { call } = createLocalHost(async () => machine);
    assert.equal((await call({ op: "overview" })).server.port, port);
    assert.equal((await call({ op: "overlay" })).status.port, port);
    assert.deepEqual(await call({ op: "party" }), { host: ip });
    await assert.rejects(
      call({ op: "change", map: "oa_dm1;quit" }),
      /installed map/,
    );
    online = false;
    await assert.rejects(call({ op: "party" }), /Start OpenArena/);
    assert.equal(endpoint, undefined);
  }
});

test("pilot rejects modified packages before extraction", async () => {
  await assert.rejects(
    verify(__filename, "0".repeat(64)),
    /failed verification/,
  );
});

test(
  "idle native Windows service confirms all maps and restores the initial room",
  {
    skip:
      process.platform !== "win32" || process.env.PLAYBOUND_NATIVE_LIVE !== "1",
  },
  async () => {
    const { command } = require("./native");
    const first = await command({ action: "status" });
    assert.equal(first.service, true);
    assert.equal(first.rooms[0].players, 0);
    assert.equal(first.rooms[0].state, "online");
    const room = async (action, map) =>
      (await command({ action, map })).rooms[0];
    try {
      await assert.rejects(room("map", "oa_dm2;quit"), /Invalid map/);
      for (const map of first.maps)
        assert.equal((await room("map", map)).map, map);
      assert.equal((await room("stop")).state, "stopped");
      await assert.rejects(room("map", "oa_dm2"), /Start the room first/);
    } finally {
      assert.equal(
        (await room("restart", first.rooms[0].map)).map,
        first.rooms[0].map,
      );
    }
  },
);

test("a damaged cache is replaced only after a successful verified transfer", async (t) => {
  const { ensurePackage } = require("./nativePackage");
  const fs = require("node:fs/promises"),
    path = require("node:path");
  const dir = await fs.mkdtemp(
    path.join(require("node:os").tmpdir(), "pb-test-"),
  );
  const file = path.join(dir, "package.zip");
  t.after(async () => {
    await fs.rm(file, { force: true });
    await fs.rmdir(dir);
  });
  const hash = require("node:crypto")
    .createHash("sha256")
    .update("good")
    .digest("hex");
  await fs.writeFile(file, "stale");
  await assert.rejects(
    ensurePackage(file, hash, async (tmp) => {
      await fs.writeFile(tmp, "partial");
      throw Error("network interrupted");
    }),
    /interrupted/,
  );
  await assert.rejects(
    ensurePackage(file, hash, (tmp) => fs.writeFile(tmp, "invalid")),
    /verification/,
  );
  assert.deepEqual(await fs.readdir(dir), ["package.zip"]);
  assert.equal(await fs.readFile(file, "utf8"), "stale");
  await ensurePackage(file, hash, (tmp) => fs.writeFile(tmp, "good"));
  await ensurePackage(file, hash, () =>
    assert.fail("downloaded a valid file twice"),
  );
  assert.equal(await fs.readFile(file, "utf8"), "good");
});

test("installer checks staging space before writes", async () => {
  const { ensureSpace } = require("./nativePackage");
  await assert.rejects(
    ensureSpace("D:/pilot", "C:/Program Files", async () => ({
      bavail: 1,
      bsize: 4096,
    })),
    /Free at least/,
  );
  await ensureSpace("D:/pilot", "C:/Program Files", async (folder) => ({
    bavail: folder.startsWith("C:") ? 29500 : 13500,
    bsize: 1048576,
  }));
  await assert.rejects(ensureSpace("C:/pilot", "c:/Program Files", async () => ({
    bavail: 42999, bsize: 1048576,
  })), /Free at least 1 more GiB on C:.*42 GiB required/);
});

test("canceled Windows approval resets progress and allows a repair retry without starting a stopped room", async () => {
  let attempts = 0;
  const machine = {
    native: true,
    installed: async () => true,
    repair: async (update) => {
      update("Awaiting approval");
      if (!attempts++) throw Error("Setup was cancelled");
    },
    install: async () => assert.fail("reinstall"),
    command: async ({ action }) => {
      assert.equal(action, "status");
      return { native: true, rooms: [], maps: [], ip: "127.0.0.1" };
    },
  };
  const { call } = createLocalHost(async () => machine);
  await assert.rejects(call({ op: "repair" }), /cancelled/);
  assert.equal((await call({ op: "progress" })).progress, "");
  assert.equal((await call({ op: "repair" })).server.online, false);
  assert.equal(attempts, 2);
});

test("DDNet staging includes every map and matches the Windows installer manifest", () => {
  const { readFileSync } = require("node:fs");
  const path = require("node:path");
  const pkg = require("./nativePackage").packages.find(
    ([name]) => name === "ddnet.zip",
  );
  const manifest = readFileSync(
    path.resolve(__dirname, "../../../self-hosted/windows/Setup.cs"),
    "utf8",
  );
  const checks = Array.from(
    manifest.matchAll(/\[@"ddnet\\([^"]+)"\] = "[0-9A-F]{64}"/g),
    (match) => match[1].replaceAll("\\", "/"),
  );
  const members = pkg[3]
    .slice(2)
    .map((name) => name.slice(name.indexOf("/") + 1));
  assert.equal(pkg[4], "ddnet");
  assert.ok(members.includes("DDNet-Server.exe"));
  for (const level of require("./games.json")["teeworlds:ddnet"].maps)
    assert.ok(members.includes("data/maps/" + level + ".map"));
  assert.deepEqual(members.sort(), checks.sort());
});

test("Windows strategy downloads match every advertised strategy lobby", () => {
  const games = require("./games.json");
  const profiles = require("./windowsStrategy.json");
  assert.deepEqual(
    profiles.map((p) => p.slug).sort(),
    Object.keys(games)
      .filter((id) => games[id].mod && games[id].windows)
      .sort(),
  );
  for (const p of profiles) {
    assert.equal(p.mod, games[p.slug].mod);
    assert.equal(p.port, games[p.slug].port);
    assert.ok(games[p.slug].tcp && games[p.slug].lobby);
    assert.match(p.sha256, /^[a-f0-9]{64}$/i);
    assert.match(
      p.url,
      /^https:\/\/github\.com\/[^/]+\/[^/]+\/releases\/download\/.+\.zip$/,
    );
  }
  for (const key of ["mod", "port"])
    assert.equal(new Set(profiles.map((p) => p[key])).size, profiles.length);
});

test("Windows Java servers pin the same games as Ubuntu and require both transports", () => {
  const {games,runtime} = require("./windowsJava.json");
  const catalog = require("./games.json");
  const {packages,rules} = require("./windowsServers");
  const ubuntu = require("node:fs").readFileSync(require.resolve("./extra-games.sh"),"utf8");
  assert.match(runtime.url,/^https:\/\/github.com\/adoptium\/temurin21-binaries\/releases\/download\/.+windows.+zip$/);
  assert.equal(packages.length,games.length+37);
  for (const [name,,,,,label] of packages.filter(([name])=>name.endsWith("-data.zip"))) {
    assert.ok(label && (name.startsWith("hurry-curry") || !label.includes("Hurry Curry")),name);
  }
  const bomb = rules.filter(rule=>rule.slug==="bombsquad");
  assert.equal(bomb.length,1);
  assert.equal(bomb[0].protocol,"udp");
  assert.equal(bomb[0].port,43210);
  assert.ok(bomb[0].program.endsWith("BombSquadHeadless.exe"));
  for(const [name,,digest] of packages){
    assert.match(digest,/^[a-f0-9]{64}$/);
    assert.match(name,/^(jre\.zip|mindustry\.jar|ysoccer\.jar|rimworld-together\.zip|openrct2\.zip|luanti\.zip|minetest-game\.zip|supertuxkart\.zip|warzone-2100\.zip|unvanquished\.zip|red-eclipse\.zip|morrowind\.zip|openspades\.zip|space-station-14(-dotnet)?\.zip|veloren\.zip|hurry-curry\.exe|(etlegacy(-data)?|freedoom(-data)?|bombsquad|battlefield-1943-reborn|xonotic|flightgear|hypersomnia|openttd|openttd-data|hurry-curry-data)\.zip|terraria-xna\.msi|(freeciv|terraria|0ad|bzflag|hedgewars|battle-for-wesnoth|srb2kart|assaultcube)\.archive|reader-[0-9A-F]{12}\.msi)$/);
  }
  for(const {slug,port,url,sha256} of games){
    assert.ok(catalog[slug].windows && catalog[slug].both);
    assert.equal(catalog[slug].port,port);
    assert.ok(ubuntu.includes(slug+".jar "+url+" "+sha256));
    assert.deepEqual(rules.filter(r=>r.slug===slug).map(r=>[r.port,r.protocol]),[[port,"udp"],[port,"tcp"]]);
  }
});

test("Windows match packages use the catalog maps, listener and firewall protocol", () => {
  const matches = require("./windowsNative.json").filter(p => p.maps && (!p.candidate || p.bundled));
  assert.ok(matches.length);
  const {rules} = require("./windowsServers");
  for(const p of matches) {
    const spec = require("./gamePorts").catalog[p.slug];
    assert.ok((spec.windows || (spec.windowsPrepared && spec.requiresData && p.requiresData)) && !spec.world);
    assert.deepEqual(p.maps,spec.windowsMaps ?? spec.maps);
    assert.equal(p.port,spec.port);
    assert.deepEqual(rules.filter(r => r.slug === p.mod).map(r => [r.port,r.protocol]),spec.access?.length===2 ? [[p.port,"udp"],[p.port+1,"udp"]] : [[p.port,spec.tcp ? "tcp" : "udp"]]);
  }
});

test("Windows OpenSpades stages only pinned x64 or portable Python wheels", () => {
  const {components} = require("./windowsServers");
  const profile = require("./windowsNative.json").find(p => p.slug === "openspades");
  assert.equal(components.length,24);
  assert.equal(new Set(components.map(([file])=>file)).size,components.length);
  for(const {name,url,sha256,size} of profile.wheels) {
    assert.match(name,/^[a-z0-9_]+$/);
    assert.match(url,/^https:\/\/files\.pythonhosted\.org\/packages\/.+-(?:cp312-cp312-win_amd64|[^/]+-none-any)\.whl$/);
    assert.match(sha256,/^[0-9a-f]{64}$/);
    assert.ok(size > 0 && size < 16*1024*1024);
    assert.deepEqual(components.find(c=>c[0]==="pique-"+name+".whl").slice(1,3),[url,sha256]);
  }
});

test("local Forge replies must match the selected Windows profile's assigned port",()=>{
  const {localPort}=require("./native");
  const catalog=require("./games.json");
  assert.equal(localPort(),27969);
  for(const [key,spec] of Object.entries(catalog)) {
    if(spec.windows || spec.windowsPrepared)assert.equal(localPort(key),key==="openarena"?27969:(spec.windowsPort ?? spec.port));
    else assert.throws(()=>localPort(key),/Unsupported Windows/);
  }
  for(const key of ["constructor","__proto__","unknown",null,{}])
    assert.throws(()=>localPort(key),/Unsupported Windows/);
});
