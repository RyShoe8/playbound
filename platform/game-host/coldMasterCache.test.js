import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { restoreMasterFile } from "./coldMasterCache.js";

function fixture(t) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(),"pb-master-test-"));
  t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));
  const file = path.join(folder,"server.jar"), bytes = Buffer.from("test server");
  const record = {key:"artifacts/server-masters/v1/test",bytes:bytes.length,sha256:createHash("sha256").update(bytes).digest("hex")};
  function fetcher(body=bytes,origin="https://s3.rogly.net") {
    return async (url,opts) => {
      if(opts.method==="POST") {
        assert.equal(opts.headers.authorization,"Bearer test");
        return Response.json({exists:true,sizeBytes:record.bytes,url:origin+"/object"});
      }
      assert.equal(opts.redirect,"error");
      return new Response(body);
    };
  }
  return {folder,file,bytes,record,fetcher};
}
test("a cold install restores the verified bytes and preserves a competing install",async t=>{
  const {folder,file,bytes,record,fetcher}=fixture(t);
  await restoreMasterFile(file,record,"test",fetcher());
  assert.deepEqual(fs.readFileSync(file),bytes);
  fs.writeFileSync(file,"newer build");
  await assert.rejects(restoreMasterFile(file,record,"test",fetcher()),{code:"EEXIST"});
  assert.equal(fs.readFileSync(file,"utf8"),"newer build");
  assert.deepEqual(fs.readdirSync(folder),["server.jar"]);
});
test("a truncated, changed, oversized or redirected master never becomes launchable",async t=>{
  const {folder,file,bytes,record,fetcher}=fixture(t);
  for(const body of [bytes.subarray(1),Buffer.alloc(bytes.length),Buffer.alloc(bytes.length+1)]) {
    await assert.rejects(restoreMasterFile(file,record,"test",fetcher(body)));
    assert.deepEqual(fs.readdirSync(folder),[]);
  }
  await assert.rejects(restoreMasterFile(file,record,"test",fetcher(bytes,"https://example.org")));
  assert.deepEqual(fs.readdirSync(folder),[]);
});

test("a restore writes streamed chunks in order before publishing the file", async t => {
  const { file, bytes, record, fetcher } = fixture(t);
  const chunks = new ReadableStream({
    start(controller) {
      for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));
      controller.close();
    },
  });
  await restoreMasterFile(file, record, "test", fetcher(chunks));
  assert.deepEqual(fs.readFileSync(file), bytes);
});

test("a dropped archive connection is retried with a new link, then reported by name", async t => {
  const { folder, file, bytes, record, fetcher } = fixture(t);
  const good = fetcher();
  let signed = 0, drops = 1;
  const flaky = async (url, opts) => {
    if (opts.method === "POST") { signed++; return good(url, opts); }
    if (drops-- <= 0) return good(url, opts);
    let sent = false;
    return new Response(new ReadableStream({ pull(controller) {
      if (sent) controller.error(new TypeError("terminated"));
      else { sent = true; controller.enqueue(bytes.subarray(0, 3)); }
    } }));
  };
  const waits = [];
  const wait = async ms => { waits.push(ms); };
  await restoreMasterFile(file, record, "test", flaky, wait);
  assert.deepEqual(fs.readFileSync(file), bytes);
  assert.equal(signed, 2);
  fs.unlinkSync(file);
  drops = Infinity; signed = 0;
  await assert.rejects(restoreMasterFile(file, record, "test", flaky, wait), /download was interrupted/);
  assert.equal(signed, 3);
  assert.deepEqual(waits, [2000, 2000, 4000]);
  assert.deepEqual(fs.readdirSync(folder), []);
});

import { statRevision, verifiedRevision, saveRevision } from "./coldMasterCache.js";
test("verified cold storage preserves the exact tested build through a restore", t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),"pb-revision-"));
  t.after(() => fs.rmSync(dir, {recursive:true,force:true}));
  const record = {slug:"sample", sha256:"a".repeat(64), build:"one"};
  const stat = {ino:1,size:200,mtimeMs:400,ctimeMs:500};
  const original = statRevision(stat);
  assert.equal(verifiedRevision(record, null, dir), null);
  saveRevision(record, original, null, dir);
  assert.equal(verifiedRevision(record, null, dir), original);
  assert.equal(verifiedRevision({...record,sha256:"b".repeat(64)}, null, dir), null);
  assert.equal(verifiedRevision({...record,build:"two"}, null, dir), null);
  const restored = {...stat,ino:3};
  saveRevision(record, original, restored, dir);
  assert.equal(verifiedRevision(record, restored, dir), original);
  assert.equal(verifiedRevision(record, null, dir), null);
  assert.equal(verifiedRevision(record, {...restored,ctimeMs:600}, dir), null);
  assert.equal(verifiedRevision(record, {...restored,ino:4}, dir), null);
});
