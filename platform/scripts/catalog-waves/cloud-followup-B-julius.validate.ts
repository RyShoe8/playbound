/** Offline validation only: no database connection or wave application. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseWave, validateWaveValues } from '../insert-catalog-wave';
import { launchFixesSchema } from '../../src/lib/launchFixes';
async function main() {
  const wave = parseWave(JSON.parse(readFileSync(new URL('./cloud-followup-B-julius.json', import.meta.url), 'utf8')));
  assert.equal(wave.operations.length, 1);
  const op = wave.operations[0], field = 'installConfig.playbound_installer.fixes';
  assert.equal(op.key, 'caesar-3/julius');
  assert.deepEqual(op.expected, { [field]: { saves: false } });
  assert.deepEqual(Object.keys(op.set), [field]);
  assert.deepEqual(Object.keys(op.set[field] as object), ['saves']);
  launchFixesSchema.parse(op.set[field]);
  await validateWaveValues(wave);
  console.log('Follow-up B Julius: one guarded save-only operation; strict schema passed; no DB access');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
