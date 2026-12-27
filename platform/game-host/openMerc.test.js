import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

test("fresh openMERC rooms pass the host preflight and launch separate runtime copies", async t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "pb-openmerc-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  process.env.HOME = home;
  process.env.GAME_HOST_GAMES_DIR = path.join(home, "games");
  const { resolveRecipe } = await import("./recipes.js");
  const slug = "soldier-of-fortune-platinum-edition";
  const root = path.join(process.env.GAME_HOST_GAMES_DIR, slug);
  const master = path.join(root, "openMerc-ded");
  const room = { partyId: "fresh", managed: true, editionSlug: "openmerc" };
  const resolve = ctx => resolveRecipe(slug, ctx).binary;
  assert.equal(resolve(room), null);
  fs.mkdirSync(root, { recursive: true });
  fs.writeFileSync(master, "engine");
  assert.equal(resolve(room), master);
  assert.equal(resolve({ ...room, editionSlug: "base" }), null);
  assert.equal(resolve({ ...room, editionSlug: "unknown" }), null);
  const { recipe } = resolveRecipe(slug, room);
  await assert.rejects(recipe.prepareSpawn(28910, room), /incomplete/);
  for (const file of ["openmerc/gamex86.so", "openmerc/player.so", "openmerc/zz_openmerc.pak", "base/pak0.pak"]) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), "data");
  }
  const second = { ...room, partyId: "another" };
  await recipe.prepareSpawn(28910, room);
  assert.equal(resolve(room), path.join(recipe.cwd(28910, room), "openMerc-ded"));
  assert.equal(resolve(second), master);
  await recipe.prepareSpawn(28912, second);
  assert.equal(resolve(second), path.join(recipe.cwd(28912, second), "openMerc-ded"));
  assert.notEqual(resolve(room), resolve(second));
  assert.equal(resolve(), master);
  const invalid = { ...room, partyId: "invalid" };
  const runtime = recipe.cwd(28914, invalid);
  fs.mkdirSync(runtime, { recursive: true });
  fs.symlinkSync(master, path.join(runtime, "openMerc-ded"));
  await assert.rejects(recipe.prepareSpawn(28914, invalid), /private executable/);
});
