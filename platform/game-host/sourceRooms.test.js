import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { sourceRecipes, parseSourcePlayers } from "./sourceRooms.js";

for (const [slug, game, map, cap] of [
  ["fistful-of-frags", "fof", "fof_depot", 20],
  ["no-more-room-in-hell", "nmrih", "nmo_broadway", 8],
]) test(slug + " private Source room", t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-source-"));
  t.after(() => fs.rmSync(root, {recursive:true, force:true}));
  const recipe = sourceRecipes(root)[slug];
  const port = recipe.portStart;
  const dir = path.join(root, slug, game);
  for (const name of ["cfg", "maps"]) fs.mkdirSync(path.join(dir, name), { recursive:true });
  fs.writeFileSync(path.join(dir, "maps", map + ".bsp"), "");
  const ctx = { testSpawn:true, rconPassword:"a".repeat(32), name:'test";\nquit' };
  for (const overrides of [{testSpawn:false},{customerOwned:true},{settings:{map:"../bad"}},{settings:{maxPlayers:cap+1}}])
    assert.throws(() => recipe.prepareSpawn(port, {...ctx,...overrides}));
  assert.throws(() => recipe.args(port + 1, ctx));
  recipe.prepareSpawn(port, ctx);
  const args = recipe.args(port, ctx);
  assert.ok(args.includes("127.0.0.1") && args.includes(map) && args.includes(String(cap)));
  assert.ok(!args.join(" ").includes(ctx.rconPassword));
  const cfg = path.join(dir, "cfg", "playbound-private.cfg");
  assert.doesNotMatch(fs.readFileSync(cfg,"utf8"), /;|^quit/m);
  assert.deepEqual(recipe.afterStartCommands({...ctx,settings:{mp_timelimit:22}}), ["mp_timelimit 22"]);
  recipe.cleanupTestConfig();
  assert.ok(!fs.existsSync(cfg));
});

test("Source counts exclude bots and preserve unknown occupancy", () => {
  assert.deepEqual(parseSourcePlayers("players : 3 humans, 2 bots (6 max)"), { players:3, bots:2, maxPlayers:6 });
  assert.equal(parseSourcePlayers("players : 8 humans, 2 bots (6 max)"), null);
  assert.equal(parseSourcePlayers("loading"), null);
});
