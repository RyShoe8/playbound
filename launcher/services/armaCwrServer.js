"use strict";
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { remasteredRoot, selectedFolders } = require('./armaCwr');

function buildLocalCwrConfig(settings = {}, name = 'PlayBound ARMA Server') {
  const allowed = ['voiceOverNet', 'votePercent', 'voteMissionPlayers', 'maxPlayers', 'mission', 'difficulty', 'password'];
  if (Object.keys(settings).some(key => !allowed.includes(key))) throw new Error('Unsupported ARMA server setting');
  const quote = value => {
    const text = String(value ?? '');
    if (text.length > 120 || /[\x00-\x1f\x7f"\\]/.test(text)) throw new Error('Invalid ARMA setting');
    return `"${text}"`;
  };
  const integer = (key, fallback, max) => {
    const value = settings[key] ?? fallback;
    if (!Number.isInteger(value) || value < (key === 'maxPlayers' ? 2 : 1) || value > max) throw new Error(`Invalid ARMA ${key}`);
    return value;
  };
  if (settings.voiceOverNet != null && typeof settings.voiceOverNet !== 'boolean') throw new Error('Invalid ARMA voice setting');
  if (String(settings.password || '').length > 64) throw new Error('ARMA password is too long');
  if (settings.difficulty != null && !['cadet','veteran'].includes(settings.difficulty)) throw new Error('Invalid ARMA difficulty');
  const lines = [`hostname=${quote(name)};`, `maxPlayers=${integer('maxPlayers', 16, 64)};`, 'equalModRequired=1;',
    `password=${quote(settings.password || '')};`, `voiceOverNet=${settings.voiceOverNet === false ? 0 : 1};`,
    `voteThreshold=${integer('votePercent', 50, 100) / 100};`, `voteMissionPlayers=${integer('voteMissionPlayers', 1, 64)};`];
  if (settings.mission) {
    if (!/^[A-Za-z0-9_ .()-]{1,120}$/.test(settings.mission) || settings.mission.includes('..')) throw new Error('Invalid ARMA mission');
    lines.push(`class Missions { class PlayBound { template=${quote(settings.mission)}; cadetMode=${settings.difficulty === 'veteran' ? 0 : 1}; }; };`);
  }
  return lines.join('\n') + '\n';
}

function prepareLocalCwr({ gameDir, runtimeRoot, partyId, port, settings, serverName, edition, modSlugs, platform = process.platform }) {
  const root = remasteredRoot({ dir: gameDir }, platform);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid ARMA server port');
  const folders = selectedFolders(edition, modSlugs);
  for (const folder of folders) if (!fs.existsSync(path.join(root, 'mods', folder, 'mod.json'))) throw new Error(`Install ${folder} before hosting this party.`);
  const identity = createHash('sha256').update(String(partyId)).digest('hex').slice(0, 24);
  const home = path.join(runtimeRoot, 'arma-cwr', identity);
  fs.mkdirSync(home, { recursive: true, mode: 0o700 });
  const config = path.join(home, 'server.cfg');
  if (fs.existsSync(config) && (fs.lstatSync(config).isSymbolicLink() || fs.statSync(config).nlink !== 1)) throw new Error('ARMA config must be a private file');
  fs.writeFileSync(config, buildLocalCwrConfig(settings, serverName), { mode: 0o600 });
  return {
    cwd: root,
    args: ['--config', config, '--port', String(port), '--bind-address', '0.0.0.0', '--private', '--max-threads', '2',
      '--password', settings?.password || '',
      '--log-file', path.join(home, 'server.log'), '--mods-dir', path.join(root, 'mods'), '--workshop-dir', path.join(home, 'workshop'), '--mod', folders.join(';')],
    env: { ...process.env, HOME: home, XDG_CONFIG_HOME: path.join(home,'config'), XDG_CACHE_HOME: path.join(home,'cache'),
      POSEIDON_USER_DIR: path.join(home,'user'), POSEIDON_CACHE_DIR: path.join(home,'cache'), POSEIDON_TEMP_DIR: path.join(home,'temp') },
  };
}
// Query the actual engine rather than treating a still-running process as ready.
async function waitForLocalCwr(port, isRunning, timeoutMs = 30000) {
  const crc32 = bytes => {
    let crc = 0xffffffff;
    for (const byte of bytes) { crc ^= byte; for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0); }
    return (~crc) >>> 0;
  };
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline && isRunning()) {
    const ready = await new Promise(resolve => {
      const socket = require('node:dgram').createSocket('udp4');
      const serial = require('node:crypto').randomBytes(4).readUInt32LE();
      let done = false;
      const finish = value => { if (done) return; done = true; clearTimeout(timer); try { socket.close(); } catch {} resolve(value); };
      const timer = setTimeout(() => finish(false), Math.min(750, Math.max(1, deadline - Date.now())));
      socket.on('error', () => finish(false));
      socket.on('message', packet => {
        if (![352,434,458].includes(packet.length) || packet.readUInt16LE(0) !== packet.length || !(packet.readUInt16LE(2) & 1)) return;
        const checksum = packet.readUInt32LE(4); packet.writeUInt32LE(0,4);
        if (crc32(packet) === checksum && packet.readUInt32LE(24) === 0xfff1e8ac && packet.readUInt32LE(348) === serial && packet.readUInt16LE(342) === port && packet.readInt32LE(284) >= 300) finish(true);
      });
      socket.connect(port, '127.0.0.1', () => {
        if (done) return;
        const packet = Buffer.alloc(32);
        packet.writeUInt16LE(32,0); packet.writeUInt16LE(0x801,2); packet.writeUInt32LE(serial,8); packet.writeUInt32LE(0xeee191ae,24); packet.writeUInt32LE(crc32(packet),4);
        socket.send(packet, error => { if (error) finish(false); });
      });
    });
    if (ready) return isRunning();
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  return false;
}
module.exports = { buildLocalCwrConfig, prepareLocalCwr, waitForLocalCwr };
