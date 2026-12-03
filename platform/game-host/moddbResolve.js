import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export function validateModdbResolution(page, result, expectedFilename) {
  const source = new URL(page);
  if (source.protocol !== 'https:' || !/^(www\.)?moddb\.com$/i.test(source.hostname) ||
      !/^\/(mods|games|addons|engines)\/[^/]+\/downloads\/[^/]+\/?$/.test(source.pathname)) throw new Error('Invalid ModDB file page');
  if (!result) return;
  const url = new URL(result.url);
  if (url.protocol !== 'https:' || !/(^|\.)(dbolical|moddb)\.com$/i.test(url.hostname) ||
      !result.filename || /[\\/\x00-\x1f]/.test(result.filename) ||
      decodeURIComponent(url.pathname.split('/').pop()) !== result.filename ||
      !Number.isSafeInteger(result.sizeBytes) || result.sizeBytes <= 0 || !/^[a-f0-9]{32}$/i.test(result.md5)) throw new Error('Invalid ModDB package metadata');
  if (expectedFilename && result.filename !== expectedFilename) throw new Error('ModDB replaced this package; archive the new release separately');
}

let pending = Promise.resolve();
/** Resolve immediately before download, serially and in a disposable profile. */
export function resolveModdbPackage(page, expectedFilename) {
  validateModdbResolution(page);
  const run = async () => {
    const profile = await mkdtemp(path.join(tmpdir(), 'playbound-moddb-'));
    try {
      const { stdout } = await promisify(execFile)('/usr/bin/xvfb-run', ['-a',
        '/opt/playbound-host/tools/moddb-resolver/node_modules/electron/dist/electron',
        fileURLToPath(new URL('./moddbResolveWorker.cjs', import.meta.url)), page, profile], {
        timeout: 70000, maxBuffer: 256 * 1024,
        env: { PATH: '/usr/bin:/bin', HOME: '/var/lib/playbound-host', LANG: 'en_US.UTF-8', USER: 'playbound', LOGNAME: 'playbound' },
      });
      const line = stdout.split(/\r?\n/).find(value => value.startsWith('PLAYBOUND_MODDB_RESULT='));
      if (!line) throw new Error('ModDB resolver returned no package');
      const result = JSON.parse(line.slice('PLAYBOUND_MODDB_RESULT='.length));
      validateModdbResolution(page, result, expectedFilename);
      return result;
    } finally { await rm(profile, { recursive: true, force: true }); }
  };
  const result = pending.then(run);
  pending = result.catch(() => {});
  return result;
}
