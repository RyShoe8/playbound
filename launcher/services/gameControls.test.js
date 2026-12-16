"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  getGameControls,
  resolveQuitHint,
  resolveControlsForGame,
} = require("./gameControls");

test("offline HUD prompts stay scoped to the documented slots and player", () => {
  const [tools] = getGameControls("fountains").schemes;
  assert.deepEqual(tools.bindings.map(b => b.input), ["L1", "R1", "D-pad Left / Right"]);
  const [pilot] = getGameControls("2045-drone-aces").schemes;
  assert.match(pilot.notes, /Player two/);
  assert.deepEqual(pilot.bindings.map(b => [b.action, b.input]), [["Evade", "B"], ["Nova", "Y"]]);
  for (const entry of [tools, pilot]) {
    assert.equal(entry.scheme, "controller");
    assert.ok(entry.sourceUrl);
  }
});

test("offline controls keep the difference between a partial pad layout and keyboard-only documentation", () => {
  for (const slug of ["monday-night-combat", "verde-station", "double-dragon-trilogy", "umamusume-pretty-derby", "tribes-games"]) {
    assert.ok(getGameControls(slug).schemes.some(s => s.bindings.length && s.sourceUrl));
  }
  assert.match(getGameControls("meteorite").schemes.find(s => s.scheme === "controller").notes, /Partial/);
  assert.match(getGameControls("marble-blast").schemes.find(s => s.scheme === "controller").notes, /enableJoystick/);
});

test("resolves curated controls for known games", () => {
  const tmnt = getGameControls("tmnt-rescue-palooza");
  assert.ok(tmnt, "TMNT controls must exist");
  assert.ok(Array.isArray(tmnt.schemes), "TMNT must have schemes");
  assert.equal(tmnt.schemes.some((s) => s.scheme === "keyboard"), true);
  assert.equal(tmnt.schemes.some((s) => s.scheme === "controller"), true);

  const xmen = getGameControls("x-men-arcade-remake");
  assert.ok(xmen, "X-Men controls must exist");

  const morrowind = getGameControls("morrowind");
  assert.ok(morrowind, "Morrowind controls must exist");
});

test("Testing game controls preserve native mappings and live player overrides", () => {
  const hyperdisc = resolveControlsForGame("hyperdisc-arena");
  assert.ok(hyperdisc.schemes.find(s => s.scheme === "controller").bindings.some(b => b.input === "A / Cross"));
  const custom = { schemes: [], notes: "My custom layout" };
  assert.equal(resolveControlsForGame("hyperdisc-arena", { controls: custom }), custom);
  assert.ok(resolveControlsForGame("zeldamon").schemes.some(s => s.scheme === "touch"));
  assert.ok(resolveControlsForGame("pokemon-redstone").schemes.find(s => s.scheme === "controller").bindings.some(b => b.action === "Sneak" && b.input === "Right stick click"));
  assert.deepEqual(resolveControlsForGame("sephiria").schemes[0].bindings, []);
  assert.equal(resolveControlsForGame("opensc2k").schemes.some(s => s.scheme === "controller"), false);
  assert.ok(resolveControlsForGame("the-legend-of-zelda-return-of-the-hylian").schemes[0].bindings.some(b => b.input === "F1"));
});

test("resolveQuitHint provides 'leave the game' phrasing", () => {
  const tmntQuit = resolveQuitHint("tmnt-rescue-palooza");
  assert.match(tmntQuit, /leave the game/i);
  assert.doesNotMatch(tmntQuit, /leave the match/i);

  const genericQuit = resolveQuitHint("unknown-custom-game");
  assert.match(genericQuit, /leave the game/i);
  assert.doesNotMatch(genericQuit, /leave the match/i);
});

test("does not invent bindings or controller support for unknown titles", () => {
  const fallback = resolveControlsForGame("some-unlisted-game");
  assert.ok(fallback);
  assert.ok(Array.isArray(fallback.schemes));
  assert.deepEqual(fallback.schemes, []);
  assert.match(fallback.notes, /not documented/);
  assert.deepEqual(resolveControlsForGame("unknown", { hasControllerSupport: true }).schemes, []);
});

test("live controls take precedence over bundled Ready-game documentation", () => {
  const live = { schemes: [{ scheme: "controller", supported: true, bindings: [], notes: "Player-specific layout" }] };
  assert.equal(resolveControlsForGame("librecorsa", { controls: live }), live);
  assert.ok(getGameControls("librecorsa").schemes.some(s => s.scheme === "wheel"));
});

test("preserves notes-only guidance instead of replacing it with a generic map", () => {
  assert.match(resolveControlsForGame("resident-evil-containment").notes, /standalone/);
  const live = { schemes: [], notes: "This edition uses its own settings." };
  assert.equal(resolveControlsForGame("resident-evil", { controls: live }), live);
});

test("does not apply original Resident Evil controls to its rewritten editions", () => {
  const base = { controls: { schemes: [{ scheme: "controller", supported: true, bindings: [{ action: "Attack", input: "A" }] }] } };
  assert.equal(resolveControlsForGame("resident-evil", base, "official"), base.controls);
  for (const edition of ["shattered", "bio-crisis"]) {
    const controls = resolveControlsForGame("resident-evil", base, edition);
    assert.deepEqual(controls.schemes, []);
    assert.ok(controls.notes);
  }
});

test("Arma has offline defaults and SimCity uses the selected engine's controls", () => {
  const { schemes } = resolveControlsForGame("arma-cold-war-assault-remastered");
  for (const scheme of ["keyboard", "controller"]) {
    assert.ok(schemes.find(s => s.scheme === scheme).bindings.length);
  }
  const dos = resolveControlsForGame("simcity-2000");
  assert.equal(dos.schemes.find(s => s.scheme === "controller").supported, false);
  assert.equal(resolveControlsForGame("simcity-2000", { controls: dos }, "opensc2k"), getGameControls("opensc2k"));
});
