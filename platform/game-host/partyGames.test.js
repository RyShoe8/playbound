import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  PARTY_GAMES, parseCube2, parseQ3Info, parseHarshDoorstop, parsePuck, parseSoldat, parseWarband, parseSourceConsole, parseUT2004, parseVril,
  partyGameRecipes, partySlots, parseCs2dInfo, readCs2d,
} from "./partyGames.js";

const ports = JSON.parse(fs.readFileSync(new URL("./network/room-ports.json", import.meta.url), "utf8"));
const slugs = Object.keys(PARTY_GAMES);

test("every party game has matching public ports that no other game uses", () => {
  const taken = new Map();
  for (const [slug, { first, last, stride = 1 }] of Object.entries(ports)) {
    for (let port = first; port <= last + (slugs.includes(slug) ? 0 : stride); port++) taken.set(port, [...(taken.get(port) ?? []), slug]);
  }
  for (const [slug, game] of Object.entries(PARTY_GAMES)) {
    assert.deepEqual({ first: ports[slug]?.first, last: ports[slug]?.last, stride: ports[slug]?.stride },
      { first: game.first, last: game.last, stride: game.stride ?? 1 }, slug);
    assert.ok(ports[slug].public.every(port => (port.startsWith("udp") || game.protocol === "both") && ports[slug].limits[port]), slug);
    for (let port = game.first; port <= game.last; port++) assert.deepEqual(taken.get(port), [slug]);
  }
});

test("rentals and other customer rooms are refused", t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "party-games-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const recipes = partyGameRecipes({ gamesRoot: root, home: root });
  assert.deepEqual(Object.keys(recipes).sort(), [...slugs].sort());
  for (const slug of slugs) for (const room of [{ customerOwned: true }, { identityProfile: "tenant" }]) {
    assert.throws(() => recipes[slug].args(PARTY_GAMES[slug].first, { rconPassword: "a".repeat(24), ...room }), /part/i, slug);
  }
});

test("seats stay inside each game's limit", () => {
  assert.equal(partySlots("nazi-zombies-portable", { settings: { maxPlayers: 16 } }), 4);
  assert.equal(partySlots("urban-terror", { settings: { maxPlayers: 1 } }), 2);
  assert.equal(partySlots("urban-terror", {}), 16);
});

test("player counts leave bots out and reject malformed replies", () => {
  assert.deepEqual(parseSourceConsole("players : 2 humans, 1 bots (16/0 max)"), { players: 2, bots: 1, maxPlayers: 16 });
  assert.deepEqual(parseSourceConsole("players :  3 active (12 max)"), { players: 3, maxPlayers: 12 });
  assert.equal(parseSourceConsole("unknown command"), null);

  const info = Buffer.concat([Buffer.alloc(4, 255), Buffer.from("infoResponse\n\\challenge\\abc\\clients\\5\\bots\\2\\sv_maxclients\\16")]);
  assert.deepEqual(parseQ3Info(info, "abc"), { players: 3, bots: 2, maxPlayers: 16 });
  assert.equal(parseQ3Info(info, "other"), null);

  assert.deepEqual(parseCube2(Buffer.from([7, 2, 5, 0x80, 4, 1, 0, 10, 16]), 7), { players: 2, maxPlayers: 16 });
  assert.equal(parseCube2(Buffer.from([8, 2, 5, 0x80, 4, 1, 0, 10, 16]), 7), null);

  const vril = Buffer.concat([Buffer.from([0x80, 0, 0, 18, 0x83]), Buffer.from("a\0PB\0ndu\0\0"), Buffer.from([1, 4, 3])]);
  assert.deepEqual(parseVril(vril), { players: 1, maxPlayers: 4 });
  assert.equal(parseVril(vril.subarray(1)), null);

  const ut = Buffer.concat([Buffer.alloc(18), Buffer.from([2, 65, 0, 2, 66, 0, 2, 67, 0]), Buffer.alloc(8)]);
  ut.writeUInt32LE(128, 0); ut.writeUInt32LE(29200, 10); ut.writeUInt32LE(3, 27); ut.writeUInt32LE(16, 31);
  assert.deepEqual(parseUT2004(ut, 29200), { players: 3, maxPlayers: 16 });
  assert.equal(parseUT2004(ut, 29204), null);

  const frame = Buffer.alloc(1992);
  frame[0] = frame[25] = 1; frame.writeUInt32LE(0x7f000001, 1536); frame[1972] = 8;
  assert.deepEqual(parseSoldat(frame), { players: 1, bots: 1, maxPlayers: 8 });
});

test("a Harsh Doorstop room never looks empty while someone is there", () => {
  const limit = "0) HDGameSession /Michael/Maps/Argonne/GameplayLayers/Argonne.Argonne:PersistentLevel.HDGameSession_0.MaxPlayers = 16";
  const status = (humans, bots, spectators) => `Map: Argonne [Argonne]\r\n${humans} Human Players, ${bots} Bots, ${spectators} Spectators\r\n`;
  assert.deepEqual(parseHarshDoorstop(status(3, 2, 0), limit), { players: 3, bots: 2, maxPlayers: 16 });
  assert.equal(parseHarshDoorstop(status(0, 0, 1), limit).players, 1);
  assert.equal(parseHarshDoorstop("", limit), null);
  assert.equal(parseHarshDoorstop(status(0, 0, 0), ""), null);
});

test("Puck and Warband replies count only when whole", () => {
  const puck = '{"name":"Friday","players":2,"maxPlayers":6,"isPasswordProtected":false,"clientRequiredModIds":[],"type":1}';
  assert.deepEqual(parsePuck(puck), { players: 2, maxPlayers: 6 });
  assert.equal(parsePuck(puck.slice(0, -1)), null);
  assert.equal(parsePuck('{"name":"Friday"}'), null);

  const warband = "<ServerStats>\n<Name>Friday</Name>\n<NumberOfActivePlayers>3</NumberOfActivePlayers>\n<MaxNumberOfPlayers>10</MaxNumberOfPlayers>\n</ServerStats>";
  assert.deepEqual(parseWarband(warband), { players: 3, maxPlayers: 10 });
  assert.equal(parseWarband(warband.slice(0, 90)), null);
  assert.equal(parseWarband(warband.replace(">3<", "><")), null);
});

test("a rented CS2D room is counted by its own reply", () => {
  const reply = (flags, ...end) => Buffer.concat([Buffer.from([1, 0, 251, 1, flags, 2]), Buffer.from("PB"), Buffer.from([3]), Buffer.from("fun"), Buffer.from(end)]);
  assert.deepEqual(parseCs2dInfo(reply(0, 3, 16, 0)), { players: 3, bots: 0, maxPlayers: 16 });
  assert.deepEqual(parseCs2dInfo(reply(32, 3, 16, 0, 0)), { players: 3, bots: 0, maxPlayers: 16 });
  assert.equal(parseCs2dInfo(reply(32, 3, 16, 0, 2)), null);
  assert.equal(parseCs2dInfo(Buffer.from([1, 0, 250, 1])), null);
  assert.throws(() => parseCs2dInfo(reply(0)));
});

test("a stale CS2D count is unknown, never empty", t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "party-cs2d-")), file = path.join(root, "pb-status.txt");
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  assert.equal(readCs2d(file), null);
  fs.writeFileSync(file, "1 2 16");
  assert.deepEqual(readCs2d(file), { players: 1, bots: 2, maxPlayers: 16 });
  assert.equal(readCs2d(file, Date.now() + 10_000), null);
});
