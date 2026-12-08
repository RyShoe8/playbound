/** Offline only: no DB connection, runtime mutation or catalog apply. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseWave,validateWaveValues} from '../insert-catalog-wave';
import {launchFixesSchema} from '../../src/lib/launchFixes';
async function main(){
 const wave=parseWave(JSON.parse(readFileSync(new URL('./cloud-followup-A.json',import.meta.url),'utf8')));
 for(const op of wave.operations){
  const field='installConfig.playbound_installer.fixes';
  assert.deepEqual(Object.keys(op.set),[field]); assert.deepEqual(Object.keys(op.expected),[field]);
  const before={...op.expected[field] as object} as Record<string,unknown>, after={...op.set[field] as object} as Record<string,unknown>;
  delete before.saves;delete after.saves;assert.deepEqual(before,after);
  launchFixesSchema.parse(op.set[field]);
 }
 await validateWaveValues(wave);console.log(`${wave.operations.length} operations passed strict schema/catalog validation; no database access`);
}
main().catch(e=>{console.error(e);process.exitCode=1});
