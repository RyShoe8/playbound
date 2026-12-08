'use strict';
const fs = require('node:fs'), crypto = require('node:crypto');
// Official GitHub 5.18.1 win64 ZIP digest:
// f83e985f3cad0ea69bc121086a15f2fdb726f282ff5e429fe998df91fa33d2fc
const EXECUTABLE_SHA256 = 'cdba4ab2ba76cb860de62f6be33c5ab017f22f9c78138b391f5eb32477605ba9';
function assertReviewedExecutable(file) {
 const fail = () => { throw new Error('Luanti reviewed portable build identity unavailable or changed'); };
 const before = fs.lstatSync(file);
 const same = s => s.isFile() && !s.isSymbolicLink() && s.nlink === 1 &&
  ['dev','ino','size','mtimeMs','ctimeMs'].every(k => s[k] === before[k]);
 if (!same(before) || before.size > 64 * 1024 * 1024) fail();
 const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
 try {
  if (!same(fs.fstatSync(fd))) fail();
  const hash = crypto.createHash('sha256'), chunk = Buffer.alloc(65536); let position = 0;
  while (position <= before.size) {
   const n = fs.readSync(fd, chunk, 0, Math.min(chunk.length, before.size - position + 1), position);
   if (!n) break; position += n; if (position > before.size) fail(); hash.update(chunk.subarray(0,n));
  }
  if (position !== before.size || !same(fs.fstatSync(fd)) || !same(fs.lstatSync(file)) || hash.digest('hex') !== EXECUTABLE_SHA256) fail();
 } finally { fs.closeSync(fd); }
}
module.exports = { assertReviewedExecutable, EXECUTABLE_SHA256 };
