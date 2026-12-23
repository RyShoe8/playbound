import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { installationRevision } from "./recipes.js";
import { coldLayout, restoreMasterFile } from "./coldMasterCache.js";

test("Rogly status resolves the same game folders as on-demand restore", t => {
  const root = "/opt/playbound-host/games";
  const receipts = new Map(["deus-ex", "openmohaa"].map(key =>
    [path.join(root, key, ".pb-rogly-layout.json"), JSON.stringify({build: key})]));
  t.mock.method(fs, "readlinkSync", () => { throw Error("not linked"); });
  t.mock.method(fs, "readFileSync", file => receipts.get(file));
  for (const [slug,key] of [["deus-ex-goty-edition","deus-ex"],["medal-of-honor-allied-assault","openmohaa"]]) {
    assert.deepEqual(coldLayout(root, slug), {build:key});
    assert.deepEqual(coldLayout(root, key), {build:key});
    assert.equal(coldLayout("/other", slug), null);
    receipts.delete(path.join(root, key, ".pb-rogly-layout.json"));
    assert.equal(coldLayout(root, slug), null);
  }
});

test("archive rotation tracks the game's JAR or ELF instead of its launcher", t => {
  const sha256 = "c".repeat(64);
  let record, saved, present = true;
  const current = {ino:4, size:200, mtimeMs:100, ctimeMs:101};
  t.mock.method(fs,"lstatSync", file => file.endsWith(".json")
    ? {isFile:()=>true,uid:0,mode:0o600,size:512} : present ? current : undefined);
  t.mock.method(fs,"realpathSync", file => file);
  t.mock.method(fs,"statSync", file => file.endsWith(path.normalize(record.relative))
    ? current : {ino:1, size:1, mtimeMs:1});
  t.mock.method(fs,"readFileSync", file => JSON.stringify(file.endsWith(".revision") ? saved : record));
  for (const [slug,relative] of [["ysoccer","ysoccer-server.jar"],["triplea","bin/game-headless.jar"],["morrowind","tes3mp-server.x86_64"]]) {
    present = true;
    record = {slug,relative,sha256,build:"A",verified:true,bytes:200,
      key:["artifacts/server-masters/v1",slug,sha256,relative].join("/")};
    const jar = relative.endsWith(".jar");
    const binary = jar ? "/usr/bin/java" : path.join(process.env.GAME_HOST_GAMES_DIR || "/opt/playbound-host/games",slug,relative);
    saved = {sha256,build:"A",original:"3-200-100",current:"4-200-100",ctime:101};
    assert.equal(installationRevision(binary,slug),saved.original);
    saved.ctime++;
    assert.equal(installationRevision(binary,slug),"4-200-100");
    present = false;
    saved.current = null;
    const fallback = jar ? null : "/wrapper/tes3mp-server";
    assert.equal(installationRevision(fallback,slug),saved.original);
    saved.build = "B";
    assert.equal(installationRevision(fallback,slug),null);
  }
});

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
