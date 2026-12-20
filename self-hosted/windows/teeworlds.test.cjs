// Offline only. Run against a temporary build with the pinned archive extracted into game/.
const test = require("node:test");
const assert = require("node:assert/strict");
const { spawn, execFileSync } = require("node:child_process");
const { setTimeout: delay } = require("node:timers/promises");
const { once } = require("node:events");
const net = require("node:net");
test(
  "Windows Teeworlds and DDNet verify all maps and recover independent rooms",
  {
    skip: process.platform !== "win32" || !process.env.PB_TEST_DLL,
    timeout: 90000,
  },
  async () => {
    const sid = execFileSync("whoami.exe", ["/user", "/fo", "csv", "/nh"], {
      encoding: "utf8",
    }).match(/S-1-5-[0-9-]+/)[0];
    const pipe = "\\\\.\\pipe\\PlayBound.RecoveryTest." + sid;
    const call = (action, options = {}) =>
      new Promise((resolve, reject) => {
        const client = net.connect(pipe, () =>
          client.write(
            JSON.stringify({ game: "teeworlds", action, ...options }) + "\n",
          ),
        );
        let result = "";
        client.setTimeout(12000, () => client.destroy(Error("No response")));
        client.on("error", reject);
        client.on("data", (chunk) => {
          result += chunk;
          if (result.endsWith("\n")) client.end();
        });
        client.on("end", () => {
          try {
            resolve(JSON.parse(result));
          } catch (e) {
            reject(e);
          }
        });
      });
    await assert.rejects(call("status"), { code: "ENOENT" });
    let child;
    async function start() {
      child = spawn(
        process.env.DOTNET_ROOT + "\\dotnet.exe",
        [process.env.PB_TEST_DLL, "--recovery-test"],
        { windowsHide: true, stdio: "inherit" },
      );
      for (let n = 0; n < 40; n++) {
        await delay(150);
        assert.equal(child.exitCode, null);
        try {
          if ((await call("status")).port === 18303) break;
        } catch (e) {
          if (e.code !== "ENOENT") throw e;
        }
      }
    }
    async function stop() {
      if (child.exitCode === null) {
        const done = once(child, "exit");
        child.kill();
        await done;
      }
    }
    try {
      await start();
      assert.equal((await call("configure", { limit: 6 })).limit, 6);
      const both = process.env.PB_TEST_BOTH === "1";
      if (both) {
        const arena = await call("start", { game: "openarena", map: "oa_dm3" });
        assert.equal(arena.rooms?.[0]?.state, "online", JSON.stringify(arena));
      }
      for (const map of require("../../launcher/services/selfHosted/games.json")
        .teeworlds.maps) {
        const result = await call(map === "dm1" ? "start" : "map", { map });
        assert.equal(
          result.rooms?.[0]?.state,
          "online",
          JSON.stringify(result),
        );
        assert.equal(result.rooms[0].map, map);
        assert.equal(result.port, 18303);
        assert.equal(result.rooms[0].players, 0);
      }
      assert.ok((await call("map", { map: "dm4" })).error);
      assert.equal((await call("backup")).backup, true);
      const ddnet = (action, options = {}) =>
        call(action, { game: "teeworlds:ddnet", ...options });
      assert.equal((await ddnet("configure", { limit: 5 })).limit, 5);
      for (const map of require("../../launcher/services/selfHosted/games.json")[
        "teeworlds:ddnet"
      ].maps) {
        const result = await ddnet(map === "Tutorial" ? "start" : "map", {
          map,
        });
        assert.equal(
          result.rooms?.[0]?.state,
          "online",
          JSON.stringify(result),
        );
        assert.equal(result.rooms[0].map, map);
        assert.equal(result.rooms[0].players, 0);
        assert.equal(result.port, 18460);
      }
      assert.ok((await ddnet("map", { map: "dm9" })).error);
      assert.equal((await ddnet("backup")).backup, true);
      assert.equal((await call("status")).rooms[0].map, "dm9");
      await stop();
      await start();
      const recovered = await call("status");
      assert.equal(recovered.rooms[0].state, "online");
      assert.equal(recovered.rooms[0].map, "dm9");
      assert.equal(recovered.limit, 6);
      assert.equal(recovered.backup, true);
      assert.equal((await call("stop")).rooms[0].state, "stopped");
      await call("configure", { limit: 3 });
      assert.equal((await call("restore")).limit, 6);
      const race = await ddnet("status");
      assert.equal(race.rooms[0].map, "coverage");
      assert.equal(race.limit, 5);
      await ddnet("stop");
      await ddnet("configure", { limit: 2 });
      assert.equal((await ddnet("restore")).limit, 5);
      const arena = await call("status", { game: "openarena" });
      assert.equal(arena.backup, false);
      if (both) {
        assert.equal(arena.rooms[0].map, "oa_dm3");
        assert.equal(arena.rooms[0].state, "online");
        assert.equal(
          (await call("stop", { game: "openarena" })).rooms[0].state,
          "stopped",
        );
      }
      await stop();
      await start();
      assert.equal((await call("status")).rooms[0].state, "stopped");
    } finally {
      await stop();
    }
  },
);
