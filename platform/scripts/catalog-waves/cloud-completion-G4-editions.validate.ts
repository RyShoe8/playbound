/** Offline only: no database connection or apply. */
import {readFileSync} from 'node:fs';
import {parseWave,validateWaveValues} from '../insert-catalog-wave';
import {launchFixesSchema} from '../../src/lib/launchFixes';
async function main(){for(const name of ['cloud-completion-G4-editions.json','cloud-completion-G3-luanti.requires-launcher.json']){const w=parseWave(JSON.parse(readFileSync(new URL(name,import.meta.url),'utf8')));for(const op of w.operations){const fixes=((op.set as any)['installConfig.playbound_installer.fixes'] ?? (op.set as any)['launcherInstall.fixes']);launchFixesSchema.parse(fixes);}await validateWaveValues(w);console.log(name,w.operations.length,'guarded operations: strict launchFixesSchema passed');}}
main().catch(e=>{console.error(e);process.exitCode=1;});
