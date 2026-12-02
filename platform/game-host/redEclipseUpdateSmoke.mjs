// Read-only acceptance of Red Eclipse's actual pinned archive in the staged
// component updater. The active installation is never renamed or stopped.
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { stageReviewedComponent, verifyReviewedComponent } from './reviewedComponentUpdates.js';

const run = promisify(execFile);
const games = '/opt/playbound-host/games';
const active = path.join(games, 'red-eclipse');
const stage = path.join(games, `.pb-update-red-eclipse-${randomUUID()}`);
if (process.getuid?.() !== 0 || process.argv.length !== 2 || fs.realpathSync(games) !== games) {
  throw new Error('Direct root operator required; no arguments accepted');
}
verifyReviewedComponent(active, 'red-eclipse');
fs.mkdirSync(stage, { mode: 0o700 });
try {
  fs.copyFileSync(path.join(active, 'redeclipse_server_linux'), path.join(stage, 'redeclipse_server_linux'));
  fs.chmodSync(path.join(stage, 'redeclipse_server_linux'), 0o755);
  const result = await stageReviewedComponent(stage, 'red-eclipse', {
    run: (binary, args) => run(binary, args, { timeout: 8 * 60_000, maxBuffer: 4096 }),
    diskCheck: () => {
      const disk = fs.statfsSync(games);
      if (disk.bavail * disk.bsize < 17 * 1024 ** 3) throw new Error('Reserve for staged Red Eclipse update is too low');
    },
  });
  if (result.buildId !== 'v2.0.0') throw new Error('Staged Red Eclipse version drifted');
  console.log(JSON.stringify({ verified: true, buildId: result.buildId, activeUnchanged: true }));
} finally {
  if (path.dirname(stage) !== games || !/^\.pb-update-red-eclipse-[a-f0-9-]{36}$/.test(path.basename(stage))) {
    throw new Error('Unsafe Red Eclipse staging cleanup path');
  }
  fs.rmSync(stage, { recursive: true, force: true });
}
