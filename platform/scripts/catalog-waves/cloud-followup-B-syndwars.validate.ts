/** Offline validation only; no database connection or apply. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseWave,validateWaveValues} from '../insert-catalog-wave';
import {launchFixesSchema} from '../../src/lib/launchFixes';
async function main(){
 const wave=parseWave(JSON.parse(readFileSync(new URL('./cloud-followup-B-syndwars.json',import.meta.url),'utf8')));
 const prior=JSON.parse(readFileSync(new URL('./cloud-testing-ready-TR-B.json',import.meta.url),'utf8')).operations.find((o:{key:string})=>o.key==='syndicate-wars/syndwarsfx');
 assert.equal(wave.operations.length,1);const op=wave.operations[0],field='installConfig.playbound_installer.fixes';
 assert.equal(op.key,prior.key);assert.deepEqual(Object.keys(op.set),[field]);assert.deepEqual(op.expected,{[field]:prior.set[field]});
 const after=structuredClone(op.set[field]) as {saves:{win32:unknown}},before=structuredClone(prior.set[field]);
 after.saves.win32=before.saves.win32;assert.deepEqual(after,before,'Only Windows save profile may change');
 launchFixesSchema.parse(op.set[field]);await validateWaveValues(wave);
 console.log('SyndWars follow-up: strict schema and prior TR-B.set guard passed; Linux/unrelated fields preserved; no DB access');
}
main().catch(error=>{console.error(error);process.exitCode=1;});
