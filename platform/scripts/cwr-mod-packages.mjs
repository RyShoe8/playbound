/** Prepare the approved CWR workshop packages without a database connection.
 * Node 24+: upstream distributes zstd-wrapped, store-only PBO containers.
 * Keep the original assets/readmes; repack only the outer container as ZIP for
 * existing launcher installers. Never run scripts/executables from a package.
 * Format reference: BohemiaInteractive/CWR mserver/Archive/src/pbo.rs.
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createZstdDecompress } from 'node:zlib';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import { pathToFileURL } from 'node:url';

export const PACKAGES = Object.freeze({
  fdfmod: { id: 'fdf-mod-1.3', folder: 'finmod', version: '1.35', bytes: 770822764, sha256: '70482bc272ef5f8c0e01eb976a906f1bd3cf4170f3e2cf1111d87491b19be0c1' },
  'csla-ii': { id: 'csla-2.2', folder: '@CSLA', version: '2.2', bytes: 445028423, sha256: 'dacba9a839086186481bf970d9bc843b6336d587c12151fa2eaec12d7136fb9e' },
  mfcti: { id: 'mfcti-1.16', folder: '@MFCTI', version: '1.16', bytes: 5437608, sha256: '31d379a7844305cf3d76e704d20d7b01db2c1f67028804649d78edda9b6fa035' },
  ffur: { id: 'ffur-85-2008', folder: '@ffsx85', version: '2008', bytes: 731928777, sha256: '6cfa7bfa2eccc165c45521722bcdb267b8d79d23e6a42b383bc4bf24396f328f' },
});

export async function digest(file) {
  const hash = createHash('sha256');
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

/** Validate the entire directory before creating any output files. Reject
 * compressed entries: the reviewed outer workshop containers store files raw;
 * inner mission/addon PBOs are opaque assets and must not be unpacked.
 */
export async function inspectPbo(file) {
  const handle = await fsp.open(file, 'r');
  try {
    const size = (await handle.stat()).size;
    const header = Buffer.alloc(Math.min(size, 16 * 1024 ** 2));
    await handle.read(header, 0, header.length, 0);
    let cursor = 0;
    const str = () => {
      const end = header.indexOf(0, cursor);
      if (end < cursor || end - cursor > 4096) throw new Error('Invalid PBO string');
      const value = header.toString('utf8', cursor, end); cursor = end + 1; return value;
    };
    const entries = [], names = new Set();
    let bytes = 0;
    while (true) {
      const name = str().replaceAll('\\', '/');
      if (cursor + 20 > header.length) throw new Error('Truncated PBO header');
      const mime = header.readUInt32LE(cursor), length = header.readUInt32LE(cursor + 16);
      cursor += 20;
      if (!name && mime === 0x56657273 && entries.length === 0) {
        for (let key = str(); key; key = str()) {
          if (key.toLowerCase() === 'encryption') throw new Error('Encrypted PBO is not supported');
          str();
        }
        continue;
      }
      if (!name) {
        if (mime || length) throw new Error('Invalid PBO terminator');
        break;
      }
      if (mime !== 0) throw new Error(`Unreviewed PBO compression: ${name}`);
      if (name.startsWith('/') || name.split('/').some(p => !p || p === '.' || p === '..' || /[:\x00-\x1f<>"|?*]/.test(p) || /[. ]$/.test(p) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(p))) throw new Error(`Unsafe archive path: ${name}`);
      const key = name.toLowerCase();
      if (names.has(key)) throw new Error(`Duplicate archive path: ${name}`);
      names.add(key);
      entries.push({ name, length, offset: bytes }); bytes += length;
      if (entries.length > 50000 || bytes > 8 * 1024 ** 3) throw new Error('Package exceeds extraction limits');
    }
    if (!entries.length || cursor + bytes > size) throw new Error('Empty or truncated PBO');
    for (const entry of entries) {
      entry.offset += cursor;
      const parts = entry.name.toLowerCase().split('/');
      for (let i = 1; i < parts.length; i++) if (names.has(parts.slice(0, i).join('/'))) throw new Error('File/directory collision');
    }
    return entries;
  } finally { await handle.close(); }
}

export async function unpackPbo(file, destination) {
  const entries = await inspectPbo(file);
  // mkdtemp gives a new private tree; never extract into user-owned files.
  const root = await fsp.mkdtemp(path.join(destination, 'unpacked-'));
  for (const entry of entries) {
    const output = path.join(root, ...entry.name.split('/'));
    await fsp.mkdir(path.dirname(output), { recursive: true });
    if (!entry.length) await fsp.writeFile(output, '', { flag: 'wx' });
    else await pipeline(fs.createReadStream(file, { start: entry.offset, end: entry.offset + entry.length - 1 }), fs.createWriteStream(output, { flags: 'wx' }));
  }
  return { root, entries };
}

export async function prepare(key, destination) {
  const pkg = PACKAGES[key];
  if (!pkg) throw new Error('Unapproved package');
  const root = path.resolve(destination);
  await fsp.mkdir(root, { recursive: true });
  const file = path.join(root, `${key}.pbo.zst`);
  const url = `https://papa-bear.cz/v1/mods/${pkg.id}/revisions/2/download`;
  if (!fs.existsSync(file)) {
    const response = await fetch(url, { signal: AbortSignal.timeout(10 * 60 * 1000) });
    if (!response.ok || !response.body) throw new Error(`Download HTTP ${response.status}`);
    let size = 0;
    const limit = new Transform({ transform(chunk, _, done) { size += chunk.length; done(size > pkg.bytes ? new Error('Download exceeds pinned size') : null, chunk); } });
    const partial = `${file}.partial`;
    try { await pipeline(response.body, limit, fs.createWriteStream(partial, { flags: 'wx' })); await fsp.rename(partial, file); }
    catch (error) { await fsp.rm(partial, { force: true }); throw error; }
  }
  if ((await fsp.stat(file)).size !== pkg.bytes || await digest(file) !== pkg.sha256) throw new Error('Package checksum/size mismatch');
  const pbo = path.join(root, `${key}.pbo`);
  let expanded = 0;
  const limit = new Transform({ transform(chunk, _, done) { expanded += chunk.length; done(expanded > 8 * 1024 ** 3 ? new Error('Decompressed package exceeds limit') : null, chunk); } });
  await pipeline(fs.createReadStream(file), createZstdDecompress(), limit, fs.createWriteStream(pbo));
  const { root: unpacked, entries } = await unpackPbo(pbo, root);
  await fsp.writeFile(path.join(unpacked, 'mod.json'), JSON.stringify({ modId: pkg.id, name: key, version: pkg.version, folderName: pkg.folder, packageRevision: 2, sha256: pkg.sha256, downloadUrl: url }, null, 2));
  await fsp.writeFile(path.join(root, `${key}.audit.json`), JSON.stringify({ ...pkg, url, unpacked, extractedBytes: expanded, files: entries.map(e => ({name:e.name,bytes:e.length})) }, null, 2));
  console.log(JSON.stringify({ key, unpacked, files: entries.length, expanded }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  await prepare(process.argv[2], process.argv[3]);
}
