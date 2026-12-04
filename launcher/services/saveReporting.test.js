const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { createSaveReporter } = require("./saveReporting");
const { newestMtime, createCloudSaves } = require("./CloudSaves");

test("failure reports identify recipe and stage without personal paths or tokens", async () => {
  const events = [];
  const wrap = createSaveReporter({ report: (...args) => events.push(args), context: () => ({ fixes: { saves: { path: "C:/Users/private/save" } } }) });
  const error = Object.assign(new Error("C:/Users/private https://storage/?token=secret"), { code: "ENOSPC", saveStage: "archive" });
  await assert.rejects(wrap("upload", async () => { throw error; })(null, "game", "edition"), /not enough disk space.*Reference:/);
  assert.equal(events[0][0], "error");
  assert.equal(events[0][1].stage, "archive");
  assert.equal(events[0][1].errorCode, "ENOSPC");
  assert.equal(events[0][1].editionSlug, "edition");
  assert.match(events[0][1].recipeHash, /^[a-f0-9]{16}$/);
  assert.doesNotMatch(JSON.stringify(events), /private|secret|storage/);
});

test("reporting failures do not change successful saves or mask original failures", async () => {
  const wrap = createSaveReporter({ report: async () => { throw new Error("offline"); } });
  const result = { status: "uploaded" };
  assert.equal(await wrap("upload", async () => result)(null, "game"), result);
  await assert.rejects(wrap("restore", async () => { throw new Error("bad archive"); })(null, "game"), /Save restore failed/);
});

test("status errors and size refusals report failure; empty saves remain normal", async () => {
  const events = [];
  const wrap = createSaveReporter({ report: (...args) => events.push(args) });
  for (const result of [{ error: "private upstream message" }, { status: "too-large" }, { status: "no-saves" }]) {
    await wrap("upload", async () => result)(null, "game");
  }
  assert.deepEqual(events.map(e => e[0]), ["error", "error", "save_operation"]);
  assert.doesNotMatch(JSON.stringify(events), /private upstream/);
});

test("unreadable directories cannot be interpreted as absent local progress", async () => {
  const fail = code => ({ readdir: async () => { throw Object.assign(new Error("private"), { code }); } });
  assert.equal(await newestMtime(fail("ENOENT"), path, "missing"), null);
  await assert.rejects(newestMtime(fail("EACCES"), path, "blocked"), { code: "EACCES" });
  await assert.rejects(newestMtime({ readdir: async () => [{ name: "save", isDirectory: () => false, isFile: () => true }], stat: async () => { throw Object.assign(new Error("gone"), { code: "ENOENT" }); } }, path, "root"), { code: "ENOENT" });
});

test("invalid remote responses do not masquerade as an empty cloud", async () => {
  const client = createCloudSaves({ apiBase: () => "https://example.test", authedFetch: async () => ({ ok: true, json: async () => ({ error: "bad" }) }) });
  await assert.rejects(client.listRemote("game"), /Invalid cloud save list/);
});

test("failed archiving cleans temporary files and reports the failing stage", async () => {
  let cleaned = false;
  const client = createCloudSaves({ path, tempDir: () => "temp", saveData: { snapshot: async () => ({ status: "captured", dir: "snapshot", id: "id" }) }, zipDir: async () => { throw Object.assign(new Error("full"), { code: "ENOSPC" }); }, fsp: { rm: async () => { cleaned = true; } } });
  await assert.rejects(client.upload("game"), { code: "ENOSPC", saveStage: "archive" });
  assert.equal(cleaned, true);
});
