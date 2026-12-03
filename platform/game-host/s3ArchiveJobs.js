import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isSameProcess } from './managedRegistry.js';

export function writeArchiveJob(file, job) {
  const temp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(job), { mode: 0o600 });
  fs.renameSync(temp, file);
}

/** Detached workers survive agent restarts (the service uses KillMode=process).
 * Keep only private operational job data here; never expose source URLs via status. */
export function createS3ArchiveJobs({ stateDir = process.env.GAME_HOST_STATE_DIR || '/var/lib/playbound-host/state',
  spawnWorker = spawn, sameProcess = isSameProcess, now = Date.now } = {}) {
  const directory = path.join(stateDir, 's3-transfers');
  const jobPath = key => path.join(directory, `${createHash('sha256').update(key).digest('hex')}.json`);
  const read = key => {
    try { return JSON.parse(fs.readFileSync(jobPath(key), 'utf8')); }
    catch (error) { if (error.code === 'ENOENT') return null; throw error; }
  };
  function status(key) {
    const job = read(key);
    if (!job) return { status: 'missing' };
    if (job.status === 'uploading' && (job.pid ? !sameProcess(job.pid, job.identity) : now() - job.startedAt > 30000)) {
      job.status = 'failed';
      job.error = 'Archive worker stopped before verification; retry will request a fresh source link';
      writeArchiveJob(jobPath(key), job);
    }
    const { status, bytesReceived, sizeBytes, sha256, error } = job;
    return { status, bytesReceived, sizeBytes, sha256, error };
  }
  function queue(input) {
    const current = status(input.relativePath);
    if (['uploading', 'verified'].includes(current.status)) return current;
    fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
    const file = jobPath(input.relativePath);
    const job = { input, status: 'uploading', startedAt: now(), bytesReceived: 0, sizeBytes: input.sizeBytes };
    writeArchiveJob(`${file}.request`, { relativePath: input.relativePath, sizeBytes: input.sizeBytes, startedAt: job.startedAt });
    writeArchiveJob(file, job);
    const child = spawnWorker(process.execPath, [fileURLToPath(new URL('./s3ArchiveWorker.js', import.meta.url)), file], {
      detached: true, stdio: 'ignore', env: process.env,
    });
    child.on('error', () => writeArchiveJob(file, { ...job, status: 'failed', error: 'Could not start archive worker' }));
    child.unref();
    return { status: 'uploading', bytesReceived: 0, sizeBytes: input.sizeBytes };
  }
  function list(prefix) {
    if (typeof prefix !== 'string' || !/^launcher-packages\/(games|editions)\/[a-z0-9-]+\/(?:[a-z0-9-]+\/)?$/.test(prefix)) throw new Error('Invalid archive job prefix');
    if (!fs.existsSync(directory)) return [];
    return fs.readdirSync(directory).filter(name => name.endsWith('.json.request')).flatMap(name => {
      const meta = JSON.parse(fs.readFileSync(path.join(directory,name),'utf8'));
      if (!meta.relativePath?.startsWith(prefix)) return [];
      const value = status(meta.relativePath);
      return ['uploading','verified'].includes(value.status) ? [{...meta,...value}] : [];
    }).sort((a,b)=>b.startedAt-a.startedAt).slice(0,5);
  }
  return { status, queue, list };
}
