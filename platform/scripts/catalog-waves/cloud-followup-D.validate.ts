// Offline only: no database, authentication or catalog writes.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseWave, validateWaveValues } from "../insert-catalog-wave";
import { launchFixesSchema } from "../../src/lib/launchFixes";
async function main() {
  const wave = parseWave(JSON.parse(readFileSync(new URL("cloud-followup-D.json", import.meta.url), "utf8")));
  for (const operation of wave.operations) {
    const field = "launcherInstall.fixes";
    assert.deepEqual(Object.keys(operation.expected), [field]);
    assert.deepEqual(Object.keys(operation.set), [field]);
    launchFixesSchema.parse(operation.expected[field]);
    launchFixesSchema.parse(operation.set[field]);
  }
  await validateWaveValues(wave);
  console.log(`${wave.operations.length} guarded follow-up operation validated; no database access`);
}
main().catch(error => { console.error(error); process.exitCode = 1; });
