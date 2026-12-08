/** Offline only: never invokes the catalog CLI or opens a database connection. */
import { readFileSync } from "node:fs";
import { parseWave, validateWaveValues } from "../insert-catalog-wave";

async function main() {
  for (const name of ["cloud-completion-I.json", "cloud-completion-I2.json"]) {
    const wave = parseWave(JSON.parse(readFileSync(new URL(name, import.meta.url), "utf8")));
    await validateWaveValues(wave);
    console.log(`Offline schema validation passed: ${name}: ${wave.operations.length} guarded operations`);
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
