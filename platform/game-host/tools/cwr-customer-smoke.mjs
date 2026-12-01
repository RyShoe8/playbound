// Runs the real agent against private staging state. Never uses live credentials,
// publishes a master-list entry, or reads/writes the production room registry.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import net from 'node:net';
import dgram from 'node:dgram';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { queryArmaCwr } from '../armaCwrQuery.js';

if (process.platform !== 'linux' || process.argv.length !== 5) throw new Error('Usage: node cwr-customer-smoke.mjs licensed-base extracted-packs audit-output (Linux staging only)');
const [base, packages, output] = process.argv.slice(2).map(value => path.resolve(value));
const code = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const root = await fs.mkdtemp(path.join(output, 'customer-'));
const state = path.join(root, 'state');
const installed = path.join(root, 'games', 'arma-cold-war-assault-remastered');
const gamePort = 2005;
const variants = [
  ['base', 'official', '', '', ''],
  ['fdfmod', 'fdfmod', '', 'finmod', 'fdf-mod-1.3'],
  ['csla-ii', 'csla-ii', '', '@CSLA', 'csla-2.2'],
  ['mfcti', 'official', 'arma-cwr-mfcti', '@MFCTI', 'mfcti-1.16'],
  ['ffur', 'official', 'arma-cwr-ffur', '@ffsx85', 'ffur-85-2008'],
  ['ww4', 'official', 'arma-cwr-ww4', '@ww4mod25', 'playbound-ww4-2.5-cwr'],
  ['amazing-animation', 'official', 'arma-cwr-amazing-animation', '@AmazingAnimation', 'playbound-aa-1.25p2-ww4'],
  ['ffur-mfcti', 'official', 'arma-cwr-ffur;arma-cwr-mfcti', '', 'ffur-85-2008;mfcti-1.16'],
];
const requestedVariant = process.env.CWR_AUDIT_VARIANT;
if (requestedVariant && !variants.some(([key]) => key === requestedVariant)) throw new Error('Unknown audit variant');
const memoryMiB = Number(process.env.CWR_AUDIT_MEMORY_MIB || 1024);
if (![1024, 2048].includes(memoryMiB)) throw new Error('Unsupported audit memory allocation');
await fs.mkdir(path.join(installed, 'mods'), { recursive: true });
await fs.mkdir(state, { recursive: true });
for (const item of ['PoseidonServer', 'BIN', 'DTA', 'AddOns', 'Worlds', 'fonts', 'MPMissions']) {
  await fs.symlink(path.join(base, item), path.join(installed, item));
}
for (const [key, , , folder] of variants) if (folder) await fs.symlink(path.join(packages, key, 'mods', folder), path.join(installed, 'mods', folder));
// The isolated agent must not run upstream update discovery during this check.
await fs.writeFile(path.join(state, 'daily-installation-updates.json'), JSON.stringify({ version: 1, enabled: true, nextCheckAt: Date.now() + 86_400_000, targets: {} }));
const wrapper = path.join(root, 'agent.mjs');
await fs.writeFile(wrapper, `
  const { recipes } = await import(${JSON.stringify(pathToFileURL(path.join(code, 'recipes.js')).href)});
  const recipe = recipes['arma-cold-war-assault-remastered'];
  recipe.portStart = recipe.portEnd = ${gamePort};
  recipe.binaries = [${JSON.stringify(path.join(base, 'PoseidonServer'))}];
  const originalArgs = recipe.args;
  recipe.args = (port, ctx) => {
    const args = originalArgs(port, ctx).map(value => value === '--public' ? '--private' : value);
    args[args.indexOf('--bind-address') + 1] = '127.0.0.1';
    return args;
  };
  await import(${JSON.stringify(pathToFileURL(path.join(code, 'index.js')).href)});
`);

const probe = dgram.createSocket('udp4');
await new Promise((resolve, reject) => { probe.once('error', reject); probe.bind(gamePort, '0.0.0.0', resolve); });
await new Promise(resolve => probe.close(resolve));
const portProbe = net.createServer();
await new Promise((resolve, reject) => { portProbe.once('error', reject); portProbe.listen(0, '127.0.0.1', resolve); });
const agentPort = portProbe.address().port;
await new Promise(resolve => portProbe.close(resolve));
const secret = randomBytes(32).toString('hex');
// No inherited production credentials or database URL.
const env = {
  PATH: '/usr/local/bin:/usr/bin:/bin:/usr/games', LANG: 'C.UTF-8',
  HOME: '/var/lib/playbound-host', GAME_HOST_SECRET: secret,
  GAME_HOST_PORT: String(agentPort), GAME_HOST_BIND_ADDRESS: '127.0.0.1',
  GAME_HOST_PUBLIC_IP: '127.0.0.1', GAME_HOST_GAMES_DIR: path.dirname(installed),
  GAME_HOST_STATE_DIR: state, GAME_HOST_MANAGED_LOG_DIR: path.join(root, 'logs'),
  GAME_HOST_ET_HOME: path.join(root, 'home', 'et'), MIRROR_ARCHIVE_DIR: path.join(root, 'archive'),
  PLAYBOUND_SITE_URL: `http://127.0.0.1:${agentPort}`,
};
let agent, agentExit, currentId, lastLog = '';
const results = [];
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function request(route, method = 'GET', data) {
  const response = await fetch(`http://127.0.0.1:${agentPort}${route}`, {
    method, headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/json' },
    ...(data ? { body: JSON.stringify(data) } : {}), signal: AbortSignal.timeout(15_000),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(`${method} ${route}: ${response.status} ${result.error || ''}`);
  return result;
}
async function startAgent() {
  agent = spawn(process.execPath, [wrapper], { env, cwd: code, stdio: ['ignore', 'pipe', 'pipe'] });
  agentExit = new Promise(resolve => { agent.once('exit', resolve); agent.once('error', resolve); });
  for (const stream of [agent.stdout, agent.stderr]) stream.on('data', chunk => { lastLog = (lastLog + chunk).slice(-12000); });
  for (let i = 0; i < 100; i++) {
    if (agent.exitCode !== null) throw new Error('Staging agent exited: ' + lastLog);
    try { await request('/managed'); return; } catch { await delay(200); }
  }
  throw new Error('Staging agent did not start: ' + lastLog);
}
async function stopAgent() {
  if (!agent || agent.exitCode !== null) return;
  agent.kill('SIGTERM');
  const timer = setTimeout(() => agent?.kill('SIGKILL'), 5000);
  await agentExit;
  clearTimeout(timer);
}
async function runningRoom(id) {
  for (let i = 0; i < 480; i++) {
    const snapshot = await request('/managed');
    if (snapshot.jobs[id]?.status === 'failed') throw new Error(snapshot.jobs[id].error);
    const room = snapshot.rooms.find(room => room.communityServerId === id);
    if (room && snapshot.jobs[id]?.status === 'running') return room;
    await delay(250);
  }
  throw new Error('Managed server did not become ready');
}
async function checkQuery(id, slots, modId) {
  for (let i = 0; i < 30; i++) {
    const occupancy = await request(`/managed/${id}/players`);
    const wire = await queryArmaCwr(gamePort);
    if (wire) {
      assert.deepEqual(occupancy, { players: 0, maxPlayers: slots, bots: null });
      assert.equal(wire.mod, modId);
      return;
    }
    await delay(250);
  }
  throw new Error('Managed server query did not answer');
}
async function stopRoom(id) {
  await request(`/managed/${id}`, 'DELETE');
  assert.equal((await request('/managed')).rooms.some(room => room.communityServerId === id), false);
  assert.equal(await queryArmaCwr(gamePort, '127.0.0.1', 200), null);
}

try {
  await startAgent();
  for (const [key, editionSlug, mod, , modId] of variants) {
    if (requestedVariant && key !== requestedVariant) continue;
    currentId = randomBytes(12).toString('hex');
    const start = slots => request('/managed', 'POST', {
      communityServerId: currentId, gameSlug: 'arma-cold-war-assault-remastered',
      customerOwned: true, identityProfile: 'arma-cold-war-assault-remastered-unix-v1',
      resourceLimits: { cpuMillis: 1000, memoryMiB },
      name: `Private CWR ${key} audit`, editionSlug, mod,
      settings: { maxPlayers: slots, voiceOverNet: false, votePercent: 75 },
    });
    await start(12);
    const before = await runningRoom(currentId);
    await checkQuery(currentId, 12, modId);
    await stopAgent();
    await startAgent();
    const recovered = await runningRoom(currentId);
    assert.equal(recovered.pid, before.pid);
    assert.equal(recovered.roomId, before.roomId);
    await checkQuery(currentId, 12, modId);
    await stopRoom(currentId);
    await start(8);
    const changed = await runningRoom(currentId);
    assert.notEqual(changed.pid, before.pid);
    await checkQuery(currentId, 8, modId);
    await stopRoom(currentId);
    results.push({ key, ok: true, recoveredPid: before.pid, settingsRestartPid: changed.pid, serverId: currentId, identityProfile: before.identityProfile, memoryMiB, mod: modId });
    await fs.writeFile(path.join(root, 'results.json'), JSON.stringify(results, null, 2));
    console.log(JSON.stringify(results.at(-1)));
    currentId = null;
  }
} catch (error) {
  await fs.writeFile(path.join(root, 'failure.txt'), `${error.stack}\n${lastLog}`);
  throw error;
} finally {
  if (currentId && agent?.exitCode === null) await request(`/managed/${currentId}`, 'DELETE').catch(() => {});
  await stopAgent();
  console.log(`Audit retained at ${root}`);
}
