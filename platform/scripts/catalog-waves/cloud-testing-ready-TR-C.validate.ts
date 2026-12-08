/** Offline schema validation only. Does not invoke CLI or connect to a database. */
import { readFileSync } from 'node:fs';
import { parseWave, validateWaveValues } from '../insert-catalog-wave';
async function main() {
  const wave = parseWave(JSON.parse(readFileSync(new URL('./cloud-testing-ready-TR-C.json', import.meta.url), 'utf8')));
  await validateWaveValues(wave);
  console.log(`TR-C strict nested schema validated: ${wave.operations.length} guarded save-only operations`);
}
main().catch(error => { console.error(error); process.exitCode = 1; });
