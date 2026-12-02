// Operator-only read-only validation of the retained binary rollback contract.
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { verifyReviewedComponent } from './reviewedComponentUpdates.js';

const games = '/opt/playbound-host/games';
const active = path.join(games, 'red-eclipse');
const backup = path.join(games, `.pb-rollback-red-eclipse-${randomUUID()}`);
if (process.getuid?.() !== 0 || process.argv.length !== 2 || fs.realpathSync(games) !== games) {
  throw new Error('Direct root operator required; no arguments accepted');
}
const before = verifyReviewedComponent(active, 'red-eclipse');
fs.mkdirSync(backup, { mode: 0o700 });
try {
  fs.copyFileSync(path.join(active, 'redeclipse_server_linux'), path.join(backup, 'redeclipse_server_linux'));
  fs.chmodSync(path.join(backup, 'redeclipse_server_linux'), 0o755);
  const retained = verifyReviewedComponent(backup, 'red-eclipse');
  if (retained.buildId !== before.buildId || verifyReviewedComponent(active, 'red-eclipse').buildId !== before.buildId) {
    throw new Error('Red Eclipse rollback or active data changed');
  }
  console.log(JSON.stringify({ rollbackValidated: true, buildId: retained.buildId, activeUnchanged: true }));
} finally {
  if (path.dirname(backup) !== games || !/^\.pb-rollback-red-eclipse-[a-f0-9-]{36}$/.test(path.basename(backup))) {
    throw new Error('Unsafe Red Eclipse rollback cleanup path');
  }
  fs.rmSync(backup, { recursive: true, force: true });
}
