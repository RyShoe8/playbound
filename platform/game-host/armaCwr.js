import fs from 'node:fs';
import path from 'node:path';

export const CWR_SLUG = 'arma-cold-war-assault-remastered';
export const CWR_EDITIONS = Object.freeze({ official: '', base: '', fdfmod: 'finmod', 'csla-ii': '@CSLA' });

export function cwrEditionFolder(edition) {
  const key = edition || 'official';
  if (!Object.hasOwn(CWR_EDITIONS, key)) throw new Error('This ARMA edition has no reviewed Remastered server package');
  return CWR_EDITIONS[key];
}

export function cwrModFolders(edition, mod) {
  const editionFolder = cwrEditionFolder(edition);
  const known = { 'arma-cwr-ffur': '@ffsx85', 'arma-cwr-mfcti': '@MFCTI', 'arma-cwr-ww4': '@ww4mod25', 'arma-cwr-amazing-animation': '@AmazingAnimation' };
  if (mod != null && typeof mod !== 'string') throw new Error('Invalid ARMA mod selection');
  const selected = [...new Set((mod || '').split(';').filter(Boolean))];
  if (selected.some(key => !Object.hasOwn(known, key))) throw new Error('Unsupported ARMA mod selection');
  if (editionFolder && selected.length) throw new Error('FDF and CSLA must use their own configuration without extra mods');
  if (selected.length > 1 && !(selected.length === 2 && selected.includes('arma-cwr-ffur') && selected.includes('arma-cwr-mfcti'))) throw new Error('These ARMA mods replace the same configuration');
  return [...(editionFolder ? [editionFolder] : []), ...Object.keys(known).filter(key => selected.includes(key)).map(key => known[key])];
}

function configString(value, max = 120) {
  const str = String(value ?? '');
  if (str.length > max || /[\x00-\x1f\x7f"\\]/.test(str)) throw new Error('ARMA setting contains unsupported characters');
  return `"${str}"`;
}

export function buildCwrConfig(ctx, cap = 16) {
  const settings = ctx.settings || {};
  const requested = settings.maxPlayers ?? cap;
  if (!Number.isInteger(requested) || requested < 2 || requested > 64) throw new Error('ARMA player limit must be between 2 and 64');
  const lines = [
    `hostname=${configString(ctx.name || 'PlayBound ARMA Server')};`,
    `maxPlayers=${Math.min(requested, cap, 64)};`,
    'equalModRequired=1;',
    `password=${configString(settings.password || '', 64)};`,
  ];
  if (settings.voiceOverNet != null && typeof settings.voiceOverNet !== 'boolean') throw new Error('Invalid voice setting');
  if (settings.difficulty != null && !['cadet', 'veteran'].includes(settings.difficulty)) throw new Error('Invalid ARMA difficulty');
  const votePercent = settings.votePercent ?? 50;
  const votePlayers = settings.voteMissionPlayers ?? 1;
  if (!Number.isInteger(votePercent) || votePercent < 1 || votePercent > 100) throw new Error('Voting threshold must be 1–100 percent');
  if (!Number.isInteger(votePlayers) || votePlayers < 1 || votePlayers > 64) throw new Error('Mission voting needs 1–64 players');
  lines.push(`voiceOverNet=${settings.voiceOverNet === false ? 0 : 1};`, `voteThreshold=${votePercent / 100};`, `voteMissionPlayers=${votePlayers};`);
  if (settings.mission) {
    if (!/^[A-Za-z0-9_ .()-]{1,120}$/.test(settings.mission) || settings.mission.includes('..')) throw new Error('Choose an installed ARMA mission name without a path');
    lines.push(`class Missions { class PlayBound { template=${configString(settings.mission)}; cadetMode=${settings.difficulty === 'veteran' ? 0 : 1}; }; };`);
  }
  return lines.join('\n') + '\n';
}

export function createCwrRecipe({ gamesRoot, homeRoot, playerLimit }) {
  const base = path.join(gamesRoot, CWR_SLUG);
  const roomDir = (ctx) => {
    const id = String(ctx?.communityServerId || ctx?.partyId || '');
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id)) throw new Error('ARMA requires a stable room ID');
    return path.join(homeRoot, 'arma-cwr', id);
  };
  return {
    portStart: 1985, portEnd: 2005, protocol: 'udp',
    binaries: [path.join(base, 'PoseidonServer')],
    cwd: () => base,
    startupReadyTimeoutMs: 90000,
    spawnEnv: (_port, ctx) => ({ HOME: roomDir(ctx), XDG_DATA_HOME: path.join(roomDir(ctx), 'data'), XDG_CONFIG_HOME: path.join(roomDir(ctx), 'config'), XDG_CACHE_HOME: path.join(roomDir(ctx), 'cache'), POSEIDON_USER_DIR: path.join(roomDir(ctx), 'user'), POSEIDON_CACHE_DIR: path.join(roomDir(ctx), 'cache'), POSEIDON_TEMP_DIR: path.join(roomDir(ctx), 'temp') }),
    prepareSpawn: (_port, ctx) => {
      if (ctx.customerOwned) throw new Error('ARMA customer hosting requires a verified per-customer isolation profile');
      const folders = cwrModFolders(ctx.editionSlug, ctx.mod);
      for (const item of ['PoseidonServer', 'BIN', 'DTA', 'AddOns', 'Worlds']) {
        if (!fs.existsSync(path.join(base, item))) throw new Error(`ARMA Remastered installation is missing ${item}`);
      }
      for (const folder of folders) if (!fs.existsSync(path.join(base, 'mods', folder, 'mod.json'))) throw new Error(`ARMA content ${folder} is not installed on the VPS`);
      const dir = roomDir(ctx);
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      if (fs.realpathSync(dir) !== path.resolve(dir)) throw new Error('ARMA room directory must not be a link');
      const file = path.join(dir, 'server.cfg');
      if (fs.existsSync(file) && (fs.lstatSync(file).isSymbolicLink() || fs.statSync(file).nlink !== 1)) throw new Error('ARMA config must be a private file');
      fs.writeFileSync(file, buildCwrConfig(ctx, playerLimit(ctx)), { mode: 0o600 });
    },
    args: (port, ctx) => {
      const folders = cwrModFolders(ctx.editionSlug, ctx.mod);
      return ['--config', path.join(roomDir(ctx), 'server.cfg'), '--port', String(port), '--bind-address', '0.0.0.0',
        // Remastered's internal peer also needs the CLI password to connect.
        '--password', ctx.settings?.password || '',
        ctx.managed ? '--public' : '--private', '--max-threads', '2', '--log-file', path.join(roomDir(ctx), 'server.log'),
        '--mods-dir', path.join(base, 'mods'), '--workshop-dir', path.join(roomDir(ctx), 'workshop'),
        '--mod', folders.join(';')];
    },
  };
}
