import fs from 'node:fs';
import { transferUrlToS3 } from './s3ArchiveTransfer.js';
import { processIdentity } from './managedRegistry.js';
import { writeArchiveJob } from './s3ArchiveJobs.js';

const file = process.argv[2];
const job = JSON.parse(fs.readFileSync(file, 'utf8'));
job.pid = process.pid;
job.identity = processIdentity(process.pid);
writeArchiveJob(file, job);
try {
  const input = job.input;
  const result = await transferUrlToS3({
    key: input.relativePath, url: input.url, sizeBytes: input.sizeBytes, sha256: input.sha256 || null,
    secret: process.env.GAME_HOST_SECRET, site: process.env.PLAYBOUND_SITE_URL || 'https://playbound.club',
    onProgress: bytes => { job.bytesReceived = bytes; writeArchiveJob(file, job); },
  });
  writeArchiveJob(file, { status: 'verified', sizeBytes: result.sizeBytes, bytesReceived: result.sizeBytes, sha256: result.sha256 });
} catch (error) {
  writeArchiveJob(file, { status: 'failed', sizeBytes: job.sizeBytes, bytesReceived: job.bytesReceived,
    error: error instanceof Error ? error.message : 'S3 archive transfer failed' });
}
