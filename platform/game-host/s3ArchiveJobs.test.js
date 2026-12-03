import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createS3ArchiveJobs, writeArchiveJob } from './s3ArchiveJobs.js';

test('agent recreation preserves live workers and never queues a duplicate', t => {
  const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-s3-job-test-'));
  t.after(() => fs.rmSync(stateDir,{recursive:true,force:true}));
  let starts = 0;
  const options = {stateDir, sameProcess:()=>true, now:()=>100,
    spawnWorker:(_exe,args,opts)=>{
      starts++;
      assert.equal(opts.detached,true);
      const job=JSON.parse(fs.readFileSync(args[1],'utf8'));
      writeArchiveJob(args[1], {...job,pid:123,identity:'test',bytesReceived:64});
      return {on(){},unref(){}};
    }};
  const input = {relativePath:'launcher-packages/games/test/123-file.zip',url:'https://example.test/file.zip?private-link',sizeBytes:128};
  createS3ArchiveJobs(options).queue(input);
  const reloaded=createS3ArchiveJobs(options);
  assert.equal(reloaded.status(input.relativePath).bytesReceived,64);
  assert.equal(reloaded.queue(input).status,'uploading');
  assert.equal(starts,1);
  assert.equal(JSON.stringify(reloaded.status(input.relativePath)).includes('private-link'),false);
  assert.equal(reloaded.list('launcher-packages/games/test/')[0].relativePath,input.relativePath);
  assert.equal(reloaded.list('launcher-packages/games/other/').length,0);
  assert.throws(()=>reloaded.list('../'));
  assert.equal(JSON.stringify(reloaded.list('launcher-packages/games/test/')).includes('private-link'),false);
  const file=path.join(stateDir,'s3-transfers',fs.readdirSync(path.join(stateDir,'s3-transfers')).find(name=>name.endsWith('.json')));
  writeArchiveJob(file,{status:'verified',sizeBytes:128,sha256:'a'.repeat(64)});
  assert.equal(createS3ArchiveJobs(options).queue(input).status,'verified');
  assert.equal(starts,1);
});
test('a dead worker becomes a retryable failure after a reboot', t => {
  const stateDir=fs.mkdtempSync(path.join(os.tmpdir(),'pb-s3-job-test-'));
  t.after(()=>fs.rmSync(stateDir,{recursive:true,force:true}));
  const base={stateDir,now:()=>0,spawnWorker:()=>({on(){},unref(){}})};
  const input={relativePath:'games/test/file.zip',url:'https://example.test/file.zip',sizeBytes:128};
  createS3ArchiveJobs(base).queue(input);
  const status=createS3ArchiveJobs({...base,now:()=>31000}).status(input.relativePath);
  assert.equal(status.status,'failed');
  assert.match(status.error,/worker stopped/);
});
