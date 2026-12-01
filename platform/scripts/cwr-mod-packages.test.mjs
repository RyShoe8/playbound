import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { inspectPbo, unpackPbo } from './cwr-mod-packages.mjs';
function pbo(names) {
  return Buffer.concat([...names.map(name=>Buffer.concat([Buffer.from(name+'\0'),Buffer.alloc(20)])),Buffer.alloc(21)]);
}
test('archive preparation rejects traversal, Windows devices, collisions and truncated data before extraction', async () => {
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'pb-cwr-pbo-'));
  const file=path.join(root,'test.pbo');
  try {
    for (const names of [['../outside'],['C:\\outside'],['/outside'],['NUL.txt'],['ok','OK'],['dir','dir/file'],['dir/../file']]) {
      await fs.writeFile(file,pbo(names)); await assert.rejects(inspectPbo(file));
    }
    await fs.writeFile(file,Buffer.from('unfinished')); await assert.rejects(inspectPbo(file));
    await fs.writeFile(file,pbo(['AddOns/example.pbo','readme.txt']));
    const result=await unpackPbo(file,root);
    assert.equal(result.entries.length,2);
    assert.equal((await fs.stat(path.join(result.root,'AddOns/example.pbo'))).size,0);
  } finally { await fs.rm(root,{recursive:true,force:true}); }
});
