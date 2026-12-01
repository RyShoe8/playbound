// Private acceptance of the shipped recipe using licensed, staged assets.
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createCwrRecipe, CWR_SLUG } from '../armaCwr.js';
import { queryArmaCwr } from '../armaCwrQuery.js';
const [base, packages, output] = process.argv.slice(2).map(value => path.resolve(value));
if (!base || !packages || !output) throw new Error('Expected licensed base, extracted packages and output paths');
const root = await fs.mkdtemp(path.join(output, 'recipe-'));
const gamesRoot = path.join(root, 'games'), homeRoot = path.join(root, 'home');
const installed = path.join(gamesRoot, CWR_SLUG);
await fs.mkdir(path.join(installed, 'mods'), {recursive:true});
for (const item of ['PoseidonServer','BIN','DTA','AddOns','Worlds','fonts','MPMissions']) await fs.symlink(path.join(base,item),path.join(installed,item));
const variants = [
  ['base','official','','',''], ['fdfmod','fdfmod','','finmod','fdf-mod-1.3'], ['csla-ii','csla-ii','','@CSLA','csla-2.2'],
  ['mfcti','official','arma-cwr-mfcti','@MFCTI','mfcti-1.16'], ['ffur','official','arma-cwr-ffur','@ffsx85','ffur-85-2008'],
  ['ww4','official','arma-cwr-ww4','@ww4mod25','playbound-ww4-2.5-cwr'], ['amazing-animation','official','arma-cwr-amazing-animation','@AmazingAnimation','playbound-aa-1.25p2-ww4'],
];
for (const [key,,,folder] of variants) if (folder) await fs.symlink(path.join(packages,key,'mods',folder),path.join(installed,'mods',folder));
const recipe = createCwrRecipe({gamesRoot,homeRoot,playerLimit:()=>16});
const results=[];
for (const [key,editionSlug,mod,,modId] of variants) for (const slots of [12,8]) {
  const ctx={partyId:`private-audit-${key}`,name:'PlayBound private recipe audit',editionSlug,mod,settings:{maxPlayers:slots,voiceOverNet:false,votePercent:75}};
  await recipe.prepareSpawn(42887,ctx);
  const args=recipe.args(42887,ctx);
  args[args.indexOf('--bind-address')+1]='127.0.0.1';
  const child=spawn(recipe.binaries[0],args,{cwd:recipe.cwd(42887,ctx),env:{...process.env,...recipe.spawnEnv(42887,ctx)},stdio:['ignore','pipe','pipe']});
  let error=null,log='',query=null;
  for (const stream of [child.stdout,child.stderr]) stream.on('data',b=>{log=(log+b.toString()).slice(-8000);});
  const exited=new Promise(resolve=>{child.once('exit',resolve);child.once('error',e=>{error=e.message;resolve();});});
  try {
    for(let i=0;i<40 && !error && child.exitCode===null;i++) {
      query=await queryArmaCwr(42887,'127.0.0.1',1000);
      if(query)break;
      await new Promise(resolve=>setTimeout(resolve,250));
    }
    if(!query || query.maxPlayers!==slots || query.players!==0 || query.mod!==modId)throw new Error(`Unexpected query: ${JSON.stringify(query)}`);
  } catch(e) {error=e.message;}
  finally {
    if(child.exitCode===null)child.kill();
    const timer=setTimeout(()=>child.kill('SIGKILL'),5000);
    await exited;clearTimeout(timer);
    results.push({key,slots,ok:!error,query,error,...(error?{log}:{})});
    await fs.writeFile(path.join(root,'results.json'),JSON.stringify(results,null,2));
    console.log(JSON.stringify(results.at(-1)));
  }
}
console.log(`Audit retained at ${root}`);
if(results.some(row=>!row.ok))process.exitCode=1;
