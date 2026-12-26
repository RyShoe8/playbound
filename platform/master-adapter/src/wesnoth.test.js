import test from "node:test";
import assert from "node:assert/strict";
import { gamesFromWml } from "./wesnoth.js";

test("two matches on one lobby keep their identity across reordering", () => {
  const game = id => '[game]\nid="' + id + '"\nname="Same title"\nslots="2/4"\n[/game]\n';
  const ids = wml => gamesFromWml(wml, "example.org").map(row => row.id);
  assert.deepEqual(ids(game(1) + game(2)), ["wesnoth:1", "wesnoth:2"]);
  assert.deepEqual(ids(game(2) + game(1) + game(1)), ["wesnoth:2", "wesnoth:1"]);
});
