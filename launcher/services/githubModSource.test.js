"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const { resolveGithubModSource, normalizeGithubModSource } = require("./githubModSource");
const { mergeModFiles } = require("./autoUpdate");
const sha = "a".repeat(40);
const reply = value => ({ ok: true, json: async () => value });

test("source mods pin their exact commit and encode branch lookups", async () => {
  const requests = [];
  const result = await resolveGithubModSource("owner/Mod", {}, async url => {
    requests.push(url);
    return reply(requests.length === 1 ? { default_branch: "feature/demo" } : { sha });
  });
  assert.equal(requests[1], "https://api.github.com/repos/owner/Mod/commits/feature%2Fdemo");
  assert.equal(result.url, `https://github.com/owner/Mod/archive/${sha}.zip`);
  assert.equal(result.version, `git:${sha}`);
  assert.equal(result.sourceArchiveRoot, "Mod-feature-demo");
  assert.equal(result.name, `source-${sha}.zip`);
});

test("unavailable or malformed revisions never fall back to a mutable URL", async () => {
  for (const response of [{ ok: false, status: 403 }, reply({ sha: "main" }), reply({ sha: "../bad" })]) {
    let requests = 0;
    await assert.rejects(resolveGithubModSource("owner/Mod", {}, async () => ++requests === 1
      ? reply({ default_branch: "main" }) : response), /revision/);
  }
});

test("stable source roots preserve existing player edits when a commit changes", t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-github-mod-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const target = path.join(root, "target"), old = path.join(root, "old"), next = path.join(root, "next");
  fs.mkdirSync(path.join(old, "Mod-main"), { recursive: true });
  fs.mkdirSync(path.join(next, `Mod-${sha}`), { recursive: true });
  for (const [dir, version] of [[path.join(old, "Mod-main"), "old"], [path.join(next, `Mod-${sha}`), "new"]]) {
    fs.writeFileSync(path.join(dir, "mod.json"), version);
    fs.writeFileSync(path.join(dir, "settings.ini"), version);
  }
  const stamps = mergeModFiles(old, target, null);
  fs.writeFileSync(path.join(target, "Mod-main", "settings.ini"), "player settings");
  normalizeGithubModSource(next, "Mod-main");
  mergeModFiles(next, target, stamps);
  assert.deepEqual(fs.readdirSync(target), ["Mod-main"]);
  assert.equal(fs.readFileSync(path.join(target, "Mod-main", "mod.json"), "utf8"), "new");
  assert.equal(fs.readFileSync(path.join(target, "Mod-main", "settings.ini"), "utf8"), "player settings");
  for (const unsafe of ["../escape", "nested/root", "root.", "C:root"]) {
    assert.throws(() => normalizeGithubModSource(next, unsafe), /Unsafe/);
  }
  fs.writeFileSync(path.join(next, "unexpected.txt"), "extra root");
  assert.throws(() => normalizeGithubModSource(next, "Mod-main"), /one directory/);
});

test("actual download resolver keeps release assets and pins its source fallback", async () => {
  const source = fs.readFileSync(path.join(__dirname, "main/core.js"), "utf8");
  const begin = source.indexOf("async function resolveModDownload(");
  let asset = { browser_download_url: "https://example.test/mod.zip", name: "mod.zip", size: 10 };
  let sourceCalls = 0;
  const context = vm.createContext({ process, fetch: async () => reply({ assets: [asset], tag_name: "v2" }),
    pickGithubAsset: () => asset, require: name => {
      assert.equal(name, "../githubModSource");
      return { resolveGithubModSource: async () => { sourceCalls++; return { version: `git:${sha}` }; } };
    } });
  vm.runInContext(source.slice(begin, source.indexOf("\n}", begin) + 2), context);
  const install = { downloadKind: "github-zip", repo: "owner/Mod" };
  assert.equal((await context.resolveModDownload(install)).version, "v2");
  assert.equal(sourceCalls, 0);
  asset = null;
  assert.equal((await context.resolveModDownload(install)).version, `git:${sha}`);
  assert.equal(sourceCalls, 1);
});
