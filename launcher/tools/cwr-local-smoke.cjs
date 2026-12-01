// Opt-in integration check against an owned Remastered copy. All writes go
// into a new audit directory, never the retail installation or launcher state.
const fs = require('node:fs/promises');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { pathToFileURL } = require('node:url');
const { createHash } = require('node:crypto');
const { createReadStream } = require('node:fs');
const { createLocalServers } = require('../services/localServer');
const { installCwrEdition } = require('../services/armaCwrInstall');
const { waitForLocalCwr } = require('../services/armaCwrServer');
const run = promisify(execFile);

async function main() {
  const [retail, manifestFile, outputRoot] = process.argv.slice(2);
  if (!retail || !manifestFile || !outputRoot) throw new Error('Usage: cwr-local-smoke.cjs OWNED_REMASTERED MANIFEST AUDIT_ROOT');
  const root = await fs.mkdtemp(path.join(path.resolve(outputRoot), 'launcher-runtime-'));
  const manifest = JSON.parse(await fs.readFile(manifestFile, 'utf8'));
  const { queryArmaCwr } = await import(pathToFileURL(path.resolve(__dirname, '../../platform/game-host/armaCwrQuery.js')).href);
  const local = createLocalServers({ runtimeRoot: path.join(root, 'runtime') });
  const results = [];
  const hostLaunch = { binaryHint: 'PoseidonServer', argsTemplate: ['--private','--port','{port}'], protocol: 'udp' };
  const extractScript = path.join(root, 'extract.ps1');
  await fs.writeFile(extractScript, 'param([string]$Archive,[string]$Destination)\n$ErrorActionPreference="Stop"\nExpand-Archive -LiteralPath $Archive -DestinationPath $Destination -Force\n');
  const extract = async (archive, destination) => {
    if (process.platform === 'win32') await run('powershell.exe', ['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',extractScript,'-Archive',archive,'-Destination',destination], {windowsHide:true,timeout:180000});
    else await run('unzip', ['-q','-o',archive,'-d',destination], {timeout:180000});
  };
  const base = path.join(root, 'base');
  await fs.cp(path.resolve(retail), base, {recursive:true, filter:file => !['mods','workshop','.playbound-cwr'].includes(path.relative(path.resolve(retail),file).split(path.sep)[0].toLowerCase())});
  try {
    for (const item of [{key:'base'}, ...manifest]) {
      let gameDir = base, edition = 'official', modSlugs = [];
      if (item.file) {
        const hash = createHash('sha256');
        for await (const chunk of createReadStream(item.file)) hash.update(chunk);
        if (hash.digest('hex') !== item.sha256) throw new Error(`Checksum mismatch: ${item.key}`);
        if (['fdfmod','csla-ii'].includes(item.key)) {
          edition = item.key; gameDir = path.join(root, item.key);
          await installCwrEdition({sourceDir:retail,gameDir,edition,extractOverlay:dest=>extract(item.file,dest)});
        } else {
          modSlugs = [`arma-cwr-${item.key}`];
          await extract(item.file, base);
        }
      }
      for (const maxPlayers of [12,8]) {
        const launched = local.start('private-cwr-audit', {exe:path.join(gameDir,process.platform === 'win32'?'PoseidonServer.exe':'PoseidonServer'),cwd:gameDir,
          hostLaunch,port:42886,edition,modSlugs,settings:{maxPlayers,voiceOverNet:false,votePercent:75},revision:maxPlayers,serverName:'PlayBound private launcher audit'});
        if (launched.error) throw new Error(launched.error);
        const child = local.get('private-cwr-audit').child;
        try {
          if (!await waitForLocalCwr(42886,()=>child.exitCode === null && child.signalCode === null,30000)) throw new Error(`Readiness failed: ${item.key}: ${local.get('private-cwr-audit')?.logs?.join(' | ')}`);
          const query = await queryArmaCwr(42886);
          if (!query || query.maxPlayers !== maxPlayers || query.players !== 0) throw new Error(`Unexpected query: ${JSON.stringify(query)}`);
          results.push({key:item.key,slots:maxPlayers,query,ok:true});
          console.log(JSON.stringify(results.at(-1)));
        } finally {
          const exited = child.exitCode !== null || child.signalCode !== null ? Promise.resolve() : new Promise(resolve=>child.once('exit',resolve));
          local.stop('private-cwr-audit');
          const killer = setTimeout(()=>child.kill('SIGKILL'),5000);
          await exited; clearTimeout(killer);
        }
      }
    }
  } finally {
    local.stopAll();
    await fs.writeFile(path.join(root,'results.json'),JSON.stringify(results,null,2));
    console.log(`Audit retained at ${root}`);
  }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
