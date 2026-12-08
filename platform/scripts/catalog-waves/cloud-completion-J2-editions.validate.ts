/** Offline schema validation only; no database connection or application. */
import { readFileSync } from "node:fs";
import { parseWave, validateWaveValues } from "../insert-catalog-wave";
async function main() {
 const wave=parseWave(JSON.parse(readFileSync(new URL("cloud-completion-J2-editions.json",import.meta.url),"utf8")));
 await validateWaveValues(wave);
 console.log(`J2 offline schema validation passed: ${wave.operations.length} guarded edition operations`);
}
main().catch(error=>{console.error(error);process.exitCode=1;});
