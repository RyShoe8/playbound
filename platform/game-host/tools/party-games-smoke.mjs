// Start real party servers from their installed files, two rooms at once, and check
// the player count each reports. Opens no public port and never talks to the agent.
//   HOME=/tmp/x GAME_HOST_GAMES_DIR=/path/games node tools/party-games-smoke.mjs <slug>...
import { spawn } from "node:child_process";
import { generateRconPassword } from "../rcon.js";
import { partyGameRecipes, queryPartyGame, PARTY_GAMES } from "../partyGames.js";

const home = process.env.HOME, gamesRoot = process.env.GAME_HOST_GAMES_DIR;
if (!home?.startsWith("/tmp/") || !gamesRoot) throw Error("Set a HOME under /tmp and GAME_HOST_GAMES_DIR");
const recipes = partyGameRecipes({ gamesRoot, home });
const host = process.env.PB_SMOKE_HOST;
let failed = 0;

async function start(slug, port, maxPlayers) {
  const recipe = recipes[slug];
  const ctx = { name: "PlayBound smoke", partyId: "smoke" + port, settings: { maxPlayers }, rconPassword: recipe.rcon ? generateRconPassword() : null };
  await recipe.prepareSpawn(port, ctx);
  const child = spawn(recipe.resolveBinary(recipe.binaries, ctx), recipe.args(port, ctx), {
    cwd: recipe.cwd(port, ctx), env: { PATH: process.env.PATH, ...recipe.spawnEnv(port, ctx) }, stdio: ["pipe", "pipe", "pipe"], detached: true,
  });
  let log = "";
  for (const out of [child.stdout, child.stderr]) out.on("data", chunk => { log = (log + chunk).slice(-60000); });
  const room = { gameSlug: slug, port, host, settings: ctx.settings, rconPassword: ctx.rconPassword };
  const began = Date.now();
  const ready = await recipe.waitReady(room, child, recipe.startupReadyTimeoutMs, r => queryPartyGame(r, home));
  return { child, room, ready, seconds: Math.round((Date.now() - began) / 1000), log: () => log };
}

const slugs = process.argv.slice(2);
for (const slug of slugs.length ? slugs : Object.keys(PARTY_GAMES)) {
  const { first, stride = 1, cap } = PARTY_GAMES[slug];
  const sizes = cap < 6 ? [4, 2] : [16 > cap ? cap : 16, 6];
  let rooms = [];
  try {
    rooms = await Promise.all(sizes.map((size, i) => start(slug, first + i * stride, size)));
    const counts = await Promise.all(rooms.map(r => queryPartyGame(r.room, home)));
    const ok = rooms.every(r => r.ready) && counts.every((c, i) => c?.players === 0 && c.maxPlayers === sizes[i]);
    if (!ok) failed++;
    const steam = rooms.map(r => /logged on|Connection to Steam servers successful|VAC secure mode is activated/i.test(r.log()));
    console.log(JSON.stringify({ slug, ok, counts, seconds: rooms.map(r => r.seconds), steam }));
    if (!ok || process.env.PB_SMOKE_LOG) console.log(rooms[0].log().slice(-3000));
  } catch (error) {
    failed++;
    console.log(JSON.stringify({ slug, ok: false, error: error.message }));
  } finally {
    for (const { child } of rooms) { try { process.kill(-child.pid, "SIGKILL"); } catch { /* already gone */ } }
  }
}
process.exit(failed ? 1 : 0);
