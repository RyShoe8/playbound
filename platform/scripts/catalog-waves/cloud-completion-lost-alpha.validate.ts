/** Offline only; never invoke catalog application or open a database. */
import { readFileSync } from "node:fs";
import { parseWave, validateWaveValues } from "../insert-catalog-wave";
async function main() {
  const wave = parseWave(JSON.parse(readFileSync(new URL("cloud-completion-lost-alpha.json", import.meta.url), "utf8")));
  await validateWaveValues(wave);
  console.log(`Lost Alpha offline schema validation passed: ${wave.operations.length} guarded save-only operation`);
}
main().catch(error => { console.error(error); process.exitCode = 1; });
