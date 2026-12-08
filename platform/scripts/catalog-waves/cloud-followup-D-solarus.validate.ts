// Offline schema and exact-field validation. No database connection or writes.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseWave, validateWaveValues } from "../insert-catalog-wave";
import { launchFixesSchema } from "../../src/lib/launchFixes";
async function main() {
  const wave = parseWave(JSON.parse(readFileSync(new URL("cloud-followup-D-solarus.requires-launcher.json", import.meta.url), "utf8")));
  assert.equal(wave.operations.length, 1);
  const op = wave.operations[0];
  assert.equal(op.key, "the-legend-of-zelda-mystery-of-solarus-dx");
  assert.deepEqual(op.expected, { "launcherInstall.fixes": { saves: false } });
  assert.deepEqual(Object.keys(op.set), ["launcherInstall.fixes"]);
  launchFixesSchema.parse(op.set["launcherInstall.fixes"]);
  await validateWaveValues(wave);
  console.log("Solarus: one guarded operation and strict launchFixes schema validated; no database access");
}
main().catch(error => { console.error(error); process.exitCode = 1; });
