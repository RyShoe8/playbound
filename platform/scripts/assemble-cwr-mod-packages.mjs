/** Assemble reviewed, already-downloaded CWR content. No retail assets, DB
 * connection, or third-party helper executable is used. Run after cwr-mod-packages. */
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { PACKAGES, digest } from './cwr-mod-packages.mjs';

const [auditArg, sevenZip] = process.argv.slice(2);
if (!auditArg || !sevenZip) throw new Error('Usage: node assemble-cwr-mod-packages.mjs AUDIT_DIR SEVEN_ZIP_EXE');
const audit = path.resolve(auditArg);
const output = await fs.mkdtemp(path.join(audit, 'packages-'));
const cp = (a, b) => fs.cp(a, b, { recursive: true, force: true });
const unzip = (source, dest) => {
  const r = spawnSync(sevenZip, ['x', '-y', `-o${dest}`, source], { windowsHide: true, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`Archive extraction failed: ${source}\n${r.stderr}`);
};
const jobs = [];
for (const [key, pkg] of Object.entries(PACKAGES)) {
  const manifest = JSON.parse(await fs.readFile(path.join(audit, `${key}.audit.json`), 'utf8'));
  const destination = path.join(output, key, 'mods', pkg.folder);
  await cp(manifest.unpacked, destination);
  jobs.push({ key, folder: pkg.folder, version: pkg.version, source: manifest.url });
}
const ww4 = path.join(output, 'ww4', 'mods', '@ww4mod25');
await cp(path.join(audit, 'verified-ww4mod25rel', '@ww4mod25'), ww4);
await cp(path.join(audit, 'verified-ww4mod25rel', 'Readme-WW4modpack25.txt'), path.join(ww4, 'Readme-WW4modpack25.txt'));
const patch = path.join(audit, 'verified-WW425patch1');
for (const name of await fs.readdir(patch)) {
  await cp(path.join(patch, name), path.join(ww4, name.endsWith('.pbo') ? 'addons' : 'patch-notes', name));
}
await cp(path.join(audit, 'verified-WW4-CWRcompatibility'), ww4);
await fs.writeFile(path.join(ww4, 'mod.json'), JSON.stringify({ modId: 'playbound-ww4-2.5-cwr', name: 'WW4 Modpack 2.5 + Patch 1 + CWR compatibility', version: '2.5-p1-cwr-20260924' }, null, 2));
jobs.push({ key: 'ww4', folder: '@ww4mod25', version: '2.5-p1-cwr-20260924', source: 'https://www.moddb.com/mods/sanctuary1/downloads/ww4-cwr-compatibility' });

const aa = path.join(output, 'amazing-animation', 'mods', '@AmazingAnimation');
const aaBase = path.join(audit, 'verified-Amazing_Animation_build_v1.24', 'Amazing Animation (build v1.24)');
const aaPatch = path.join(audit, 'verified-Amazing_Animation_patch_v1.25p2', 'Amazing Animation (patch v1.25p2)');
await cp(path.join(aaBase, '@AmazingAnimation'), aa);
await cp(path.join(aaPatch, '@AmazingAnimation'), aa);
for (const name of ['ReadMe AA En.txt', 'ReadMe AA Ru.txt']) await cp(path.join(aaPatch, name), path.join(aa, name));
const temp = await fs.mkdtemp(path.join(output, 'aa-config-'));
unzip(path.join(aa, 'BIN', 'CONFIG 1.96, 1.99, 2.01, Remastered.zip'), path.join(temp, 'config'));
unzip(path.join(aa, 'BIN', 'STRINGTABLE 1.96, 1.99, 2.01, Remastered.zip'), path.join(temp, 'strings'));
await cp(path.join(temp, 'config', '1.99, Remastered', 'CONFIG.cpp'), path.join(aa, 'BIN', 'CONFIG.cpp'));
await cp(path.join(temp, 'strings', 'Multi (Remastered)', 'STRINGTABLE.CSV'), path.join(aa, 'BIN', 'STRINGTABLE.CSV'));
let settings = await fs.readFile(path.join(aa, 'BIN', 'Presets settings', 'Zero_settings_ENG', 'Settings.hpp'), 'utf8');
const preset = await fs.readFile(path.join(aa, 'BIN', 'Presets settings', 'Presets', 'Only WW4.txt'), 'utf8');
for (const match of preset.matchAll(/^#define (\w+)/gm)) {
  settings = settings.replace(new RegExp(`^//#define ${match[1]}\\b`, 'm'), `#define ${match[1]}`);
}
// A documented optional animation preset, with the debug/cheat console disabled.
settings = settings.replace(/^#define ENABLE_ASPECT_RATIO_4_3\b/m, '//#define ENABLE_ASPECT_RATIO_4_3')
  .replace(/^\/\/#define ENABLE_ASPECT_RATIO_16_9\b/m, '#define ENABLE_ASPECT_RATIO_16_9');
if (/^#define ENABLE_CHEAT_CONSOLE\b/m.test(settings)) throw new Error('AA cheat console must remain disabled');
await fs.writeFile(path.join(aa, 'BIN', 'Settings.hpp'), settings);
unzip(path.join(aa, 'DTA', 'Anim WW4.zip'), path.join(aa, 'DTA'));
unzip(path.join(aa, 'DTA', 'dtaext.zip'), path.join(aa, 'DTA'));
await fs.writeFile(path.join(aa, 'mod.json'), JSON.stringify({ modId: 'playbound-aa-1.25p2-ww4', name: 'Amazing Animation — optional WW4 animation preset', version: '1.25p2-pb1' }, null, 2));
await fs.writeFile(path.join(aa, 'PLAYBOUND-PRESET.txt'), 'Remastered config and multilingual stringtable; upstream Only WW4 preset, 16:9 UI, cheat console disabled. Select explicitly; do not combine with FDF, CSLA, FFUR or WW4. Original readmes and alternatives retained. No supplied BAT/PS1/EXE helper is run by PlayBound.\n');
jobs.push({ key: 'amazing-animation', folder: '@AmazingAnimation', version: '1.25p2-pb1', source: 'https://www.moddb.com/mods/amazing-animation-mod/downloads/amazing-animation-patch' });

async function size(dir) {
  let total = 0;
  for (const e of await fs.readdir(dir, { withFileTypes: true })) {
    const name = path.join(dir, e.name);
    if (e.isSymbolicLink()) throw new Error('Packages may not contain symlinks');
    total += e.isDirectory() ? await size(name) : (await fs.stat(name)).size;
  }
  return total;
}
for (const job of jobs) {
  const root = path.join(output, job.key);
  const file = path.join(output, `${job.key}-${job.version}.zip`);
  const r = spawnSync(sevenZip, ['a', '-tzip', '-mx=5', file, 'mods'], { cwd: root, windowsHide: true, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`ZIP failed: ${job.key}: ${r.stderr}`);
  Object.assign(job, { file, sha256: await digest(file), bytes: (await fs.stat(file)).size, installedBytes: await size(root) });
  console.log(JSON.stringify(job));
}
await fs.writeFile(path.join(output, 'manifest.json'), JSON.stringify(jobs, null, 2));
console.log(`Packages: ${output}`);
