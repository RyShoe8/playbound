import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";
import { PARTY_GAMES } from "./partyGames.js";
import { PARTY_RENTALS, isPartyRental } from "./partyRentals.js";
import { managedConfig, managedTestOptions } from "./managedRooms.js";
import { privateSourceBinary } from "./customerIsolation.js";
import { CUSTOMER_IDENTITY_PORTS } from "./customerIdentityProfiles.js";
import { recipes } from "./recipes.js";

const id = "b".repeat(24);
const slugs = Object.keys(PARTY_RENTALS);

test("games whose licence bars paid hosting have no rental", () => {
  for (const slug of ["sven-co-op", "unreal-tournament-2004", "urban-terror", "zombie-panic-source"]) {
    assert.equal(isPartyRental(slug), false);
    assert.throws(() => recipes[slug].args(PARTY_GAMES[slug].first, { customerOwned: true, rconPassword: "a".repeat(24) }), /part/i);
  }
});

test("the root helpers agree with the agent about ports, seats, programs and maps", () => {
  const read = `
import json,runpy
at=lambda name:runpy.run_path("tools/"+name)
rooms,runtime,binds,stage,limits,pins=at("customer-managed-rooms.py"),at("customer-runtime.py"),at("customer-bind-policy.py"),at("stage-party-rentals.py"),at("customer-resources.py"),at("customer-xonotic-assets.py")
print(json.dumps({game:dict(limits=rooms["LIMITS"][game],native=runtime["NATIVE_GAMES"][game],managed=game in runtime["MANAGED_ROOMS"],
  bind=binds["AUXILIARY_PROFILES"][game][:3],engine=stage["GAMES"][game][0],source=rooms["SOURCE"].get(game),budget=game in limits["PROFILES"],pinned=game in pins["ROOM_PINS"]) for game in runtime["PARTY_RENTALS"]}))`;
  const helpers = JSON.parse(execFileSync("python3", ["-B", "-c", read], { cwd: import.meta.dirname }));
  assert.deepEqual(Object.keys(helpers).sort(), [...slugs].sort());
  for (const [slug, { port, end, stride, cap, engine, game, maps }] of Object.entries(PARTY_RENTALS)) {
    const helper = helpers[slug];
    assert.deepEqual(helper.limits, [port, end, stride, cap], slug);
    assert.deepEqual(helper.native, [slug + "-servers", port, end], slug);
    assert.deepEqual(helper.bind, [port, end, stride], slug);
    assert.deepEqual(CUSTOMER_IDENTITY_PORTS[slug], [port, end], slug);
    assert.equal(helper.engine, engine, slug);
    assert.ok(helper.managed && helper.budget && helper.pinned, slug);
    assert.deepEqual(helper.source, game ? [game, engine, maps] : null, slug);
  }
});

for (const slug of slugs) test(slug + " keeps party rooms and rented rooms apart", async () => {
  const recipe = recipes[slug], port = PARTY_RENTALS[slug].port;
  const rented = { managed: true, customerOwned: true, communityServerId: id, identityProfile: slug + "-unix-v1",
    name: "New Room", rconPassword: "a".repeat(24), settings: { maxPlayers: 4 } };
  const binary = privateSourceBinary(slug, rented);
  assert.match(binary, /^\/usr\/local\/libexec\/playbound-isolated-/);
  assert.equal(privateSourceBinary(slug, { ...rented, customerOwned: false }), null);
  // A rental without its private identity must never fall back to the shared copy.
  assert.equal(recipe.resolveBinary(recipe.binaries, { ...rented, identityProfile: undefined }), null);
  await recipe.prepareSpawn(port, rented);
  assert.deepEqual(recipe.args(port, rented), []);
  assert.equal(recipe.cwd(port, rented), "/");
  assert.deepEqual(recipe.spawnEnv(port, rented), {});
  assert.throws(() => recipe.args(port, { ...rented, identityProfile: undefined }));
  const config = managedConfig(slug, port, rented, binary, []);
  assert.equal(config.maxPlayers, 4);
  assert.equal(config.rconPassword, recipe.rcon ? rented.rconPassword : undefined);
  const party = recipe.args(port, { partyId: "p", name: "Party", rconPassword: "a".repeat(24), settings: { maxPlayers: 4 } });
  assert.ok(Array.isArray(party));
  // The usual startup check keeps testing the party room. The rental has its own.
  assert.deepEqual(managedTestOptions(slug, id), {});
  assert.equal(managedTestOptions(slug, id, undefined, null, true).identityProfile, slug + "-unix-v1");
});
