/** Private, sequential runtime/query checks. Does not join gameplay or write
 * catalog state. Run with a licensed Remastered directory and assembled mods. */
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { queryArmaCwr } from '../armaCwrQuery.js';
const [baseArg, packagesArg, resultArg] = process.argv.slice(2);
if (!baseArg || !packagesArg || !resultArg) throw new Error('Usage: cwr-smoke.mjs LICENSED_BASE PACKAGES RESULTS_JSON');
const base = path.resolve(baseArg), packages = path.resolve(packagesArg);
const root = await fs.mkdtemp(path.join(path.dirname(path.resolve(resultArg)), 'runtime-'));
const rows = [
  ['base', '', ''], ['fdfmod', 'finmod', 'fdf-mod-1.3'], ['csla-ii', '@CSLA', 'csla-2.2'],
  ['mfcti', '@MFCTI', 'mfcti-1.16'], ['ffur', '@ffsx85', 'ffur-85-2008'],
  ['ww4', '@ww4mod25', 'playbound-ww4-2.5-cwr'], ['amazing-animation', '@AmazingAnimation', 'playbound-aa-1.25p2-ww4'],
];
const results = [];
for (const [key, folder, modId] of rows) {
  const home = path.join(root, key);
  await fs.mkdir(home, { recursive: true });
  const config = path.join(home, 'server.cfg');
  await fs.writeFile(config, `hostname="PlayBound private ${key} audit";\nmaxPlayers=12;\nequalModRequired=1;\n`);
  let log = '', status = null, error = null;
  const child = spawn(path.join(base, process.platform === 'win32' ? 'PoseidonServer.exe' : 'PoseidonServer'),
    ['--config', config, '--private', '--port', '42885', '--bind-address', '127.0.0.1', '--max-threads', '2',
      '--log-file', path.join(home, 'server.log'), '--mods-dir', path.join(packages, key, 'mods'),
      '--workshop-dir', path.join(home, 'workshop'), '--mod', folder],
    { cwd: base, windowsHide: true, stdio: ['ignore','pipe','pipe'], env: { ...process.env,
      HOME: home, XDG_CONFIG_HOME: path.join(home,'config'), XDG_CACHE_HOME: path.join(home,'cache'),
      POSEIDON_USER_DIR: path.join(home,'user'), POSEIDON_CACHE_DIR: path.join(home,'cache'), POSEIDON_TEMP_DIR: path.join(home,'temp') } });
  const exited = new Promise(resolve => {
    child.once('exit', (code, signal) => resolve({ code, signal }));
    child.once('error', e => { error = e.message; resolve({ error }); });
  });
  for (const stream of [child.stdout, child.stderr]) stream.on('data', b => { log = (log + b.toString()).slice(-12000); });
  try {
    for (let i = 0; i < 40; i++) {
      if (error || child.exitCode !== null) throw new Error(error || `Exited ${child.exitCode}`);
      status = await queryArmaCwr(42885, '127.0.0.1', 1500);
      if (status) break;
      await new Promise(r => setTimeout(r, 500));
    }
    if (!status || status.maxPlayers !== 12 || status.players !== 0 || status.mod !== modId) throw new Error(`Unexpected query: ${JSON.stringify(status)}`);
    // Remain alive beyond initialization rather than accepting the first packet.
    await new Promise(r => setTimeout(r, 1500));
    if (child.exitCode !== null) throw new Error(`Exited after readiness: ${child.exitCode}`);
  } catch (e) { error = e.message; }
  finally {
    if (child.exitCode === null) child.kill('SIGTERM');
    const timer = setTimeout(() => child.kill('SIGKILL'), 5000);
    const stopped = await exited;
    clearTimeout(timer);
    results.push({ key, ok: !error, status, error, stopped, log: error ? log : undefined });
    await fs.writeFile(path.resolve(resultArg), JSON.stringify(results, null, 2));
    console.log(JSON.stringify({ key, ok: !error, status, error }));
  }
}
if (results.some(row => !row.ok)) process.exitCode = 1;
