const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const net = require("net");
const os = require("os");
const path = require("path");
const { activityFor, createDiscordProfile, decode, encode, socketPaths } = require("./discordProfile");

const game = { slug: "openra", title: "OpenRA", status: "published", coverImage: "https://img.example/openra.webp" };
const options = { siteUrl: "https://playbound.club", startedAt: 1000, party: null };

/** A stand-in for the Discord app that records what it is told. */
async function fakeDiscord(t, reply = { cmd: "DISPATCH", evt: "READY" }) {
  const socketPath = process.platform === "win32"
    ? `\\\\?\\pipe\\pb-test-${process.pid}-${Math.random().toString(36).slice(2)}`
    : path.join(fs.mkdtempSync(path.join(os.tmpdir(), "pb-discord-")), "s");
  const got = [];
  const clients = [];
  const server = net.createServer((client) => {
    clients.push(client);
    client.on("error", () => {});
    client.on("close", () => got.push("closed"));
    client.on("data", (chunk) => {
      for (const { op, data } of decode(chunk).frames) {
        got.push(data);
        if (op === 0) {
          // Split across two writes, as a real socket may do.
          const frame = encode(1, reply);
          client.write(frame.subarray(0, 5));
          setTimeout(() => client.write(frame.subarray(5)), 5);
        }
      }
    });
  });
  await new Promise((resolve) => server.listen(socketPath, resolve));
  t.after(() => { clients.forEach((client) => client.destroy()); server.close(); });
  const until = async (count) => { while (got.length < count) await new Promise((resolve) => setTimeout(resolve, 5)); return got; };
  return { socketPath, got, clients, until };
}

test("shows a game once, updates it, and clears by closing", async (t) => {
  const discord = await fakeDiscord(t);
  const profile = createDiscordProfile({ paths: ["/nowhere/discord-ipc-0", discord.socketPath], pid: 7 });
  t.after(() => profile.clear());
  const activity = activityFor(game, options);
  assert.equal(await profile.show(activity, "123"), true);
  assert.equal(await profile.show(activity, "123"), true);
  assert.equal(await profile.show(activityFor(game, { ...options, party: { id: "p", size: 2, max: 4 } }), "123"), true);
  const got = await discord.until(3);
  assert.deepEqual(got[0], { v: 1, client_id: "123" });
  assert.equal(got.length, 3);
  assert.equal(got[1].args.pid, 7);
  assert.equal(got[1].args.activity.details, "OpenRA");
  assert.deepEqual(got[2].args.activity.party.size, [2, 4]);
  assert.equal(await profile.show(null, "123"), false);
  assert.equal((await discord.until(4))[3], "closed");
});

test("does nothing when Discord is closed or refuses, and comes back after a restart", async (t) => {
  const absent = createDiscordProfile({ paths: ["/nowhere/discord-ipc-0"] });
  assert.equal(await absent.show(activityFor(game, options), "123"), false);
  const refusing = await fakeDiscord(t, { cmd: "DISPATCH", evt: "ERROR" });
  assert.equal(await createDiscordProfile({ paths: [refusing.socketPath], timeoutMs: 50 }).show(activityFor(game, options), "123"), false);

  const discord = await fakeDiscord(t);
  const profile = createDiscordProfile({ paths: [discord.socketPath] });
  t.after(() => profile.clear());
  await profile.show(activityFor(game, options), "123");
  await discord.until(2);
  discord.clients[0].destroy();
  await discord.until(3);
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(await profile.show(activityFor(game, options), "123"), true);
  assert.equal(discord.clients.length, 2);
});

test("never shows imported, testing or unpublished games", () => {
  assert.equal(activityFor(null, options), null);
  assert.equal(activityFor({ ...game, testing: true }, options), null);
  assert.equal(activityFor({ ...game, status: "draft" }, options), null);
  assert.equal(activityFor({ slug: "custom-steam-1", title: "Private" }, options), null);
});

test("looks where each system keeps Discord's socket", () => {
  assert.equal(socketPaths("win32", {})[0], "\\\\?\\pipe\\discord-ipc-0");
  const linux = socketPaths("linux", { XDG_RUNTIME_DIR: "/run/user/1000" }).map((entry) => entry.replaceAll("\\", "/"));
  assert.ok(linux.includes("/run/user/1000/app/com.discordapp.Discord/discord-ipc-0"));
});

test("rejects data that is not Discord's", () => {
  const huge = Buffer.alloc(8);
  huge.writeInt32LE(1 << 30, 4);
  assert.throws(() => decode(huge));
});
