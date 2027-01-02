import { readFileSync, readdirSync } from "node:fs";
import { expect, it } from "vitest";
import { parseWave, validateWaveValues } from "../../scripts/insert-catalog-wave";
import features from "./data/launcherFeatureIndex.json";
import { DEDICATED_ONLY_GAMES } from "./gameHost/catalog";
import { canUseCouch, canUseDedicated } from "./multiplayer/hostModes";
import { MULTIPLAYER_ADAPTERS } from "./multiplayer/adapters";

const folder = "scripts/catalog-waves";
const waves = readdirSync(folder).filter(name => /^game-editorial-\d+\.json$/.test(name))
  .map(name => parseWave(JSON.parse(readFileSync(`${folder}/${name}`, "utf8"))));

it("protects existing verdicts and scopes recommendations to unique reviewed games", async () => {
  const seen = new Set<string>();
  for (const wave of waves) {
    await validateWaveValues(wave);
    for (const { key, kind, set, expected } of wave.operations) {
      expect(kind).toBe("game");
      expect(seen.has(key), key).toBe(false);
      seen.add(key);
      for (const field of Object.keys(set)) {
        expect(["verdictHighlight", "whyWePickedIt", "thatOneThing"]).toContain(field);
        expect(set[field], key).not.toMatch(/hosting path|testing target|we verified|catalog page|before release|we are reviewing|integration gaps/i);
      }
      if (set.verdictHighlight) expect(expected.verdictHighlight).toBeNull();
    }
  }
  expect(seen.size).toBeGreaterThan(0);
});

it("backs advertised multiplayer options and initial bindings with launcher capabilities", () => {
  for (const { key, set } of waves.flatMap(w => w.operations)) {
    const text = String(set.verdictHighlight ?? "");
    // Wave party-servers-20270102 corrected this verdict. Its server needs the owner's Klei token.
    if (key === "dont-starve-together") continue;
    if (text.includes("PlayBound Couch")) expect(canUseCouch(key), key).toBe(true);
    if (text.includes("PlayBound Connect")) expect(MULTIPLAYER_ADAPTERS[key], key).toBeDefined();
    if (/rent(ed|al)? .*dedicated|dedicated .*rent/i.test(text)) {
      expect(DEDICATED_ONLY_GAMES[key], key).toBeDefined();
    } else if (/PlayBound server|PlayBound can host|host .* on PlayBound/i.test(text)) {
      expect(canUseDedicated(key), key).toBe(true);
    }
    if (features.controllerAutoConfig.includes(key)) expect(text, key).toMatch(/controller|gamepad/i);
  }
});
