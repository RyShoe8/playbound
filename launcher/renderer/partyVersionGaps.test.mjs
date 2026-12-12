import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { buildPartyVersionGapsHtml, updatePartyMods } from "./partyVersionGaps.js";

test("launcher never shows a matching-version card beside a known mismatch", () => {
  const source = fs.readFileSync(new URL("./views/friends.js", import.meta.url), "utf8");
  const start = source.indexOf("function buildPartyConfigSyncCardHtml(");
  const context = vm.createContext({});
  vm.runInContext(source.slice(start, source.indexOf("\n}", start) + 2), context);
  const party = { gameSlug: "game", configSync: { allInSync: true, members: [{ userId: "guest", versionGaps: [{ kind: "edition", theirs: "1", host: "2" }] }] } };
  assert.equal(context.buildPartyConfigSyncCardHtml(party, "guest"), "");
});

test("party refresh waits for library publication and clears the stale version warning", async () => {
  let release;
  const published = new Promise(resolve => { release = resolve; });
  const calls = [];
  let version = "1.0";
  let html;
  const task = updatePartyMods(["mod", "mod"], {
    installMod: async () => { calls.push("install"); return { status: "installed" }; },
    syncLibraryNow: async opts => { assert.deepEqual(opts, { quiet: true, force: true }); calls.push("sync"); await published; version = "2.0"; return { connected: true }; },
  }, async () => { calls.push("refresh"); html = buildPartyVersionGapsHtml({ members: [{ userId: "a", versionGaps: version === "2.0" ? [] : [{ kind: "mod", slug: "mod", theirs: version, host: "2.0", behind: true }] }] }, "a"); });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(calls, ["install", "sync"]);
  release();
  await task;
  assert.deepEqual(calls, ["install", "sync", "refresh"]);
  assert.equal(html, "");
});

test("incomplete installs and failed syncs never claim party versions were refreshed", async () => {
  for (const status of ["external", "waiting-base", "cancelled"]) {
    await assert.rejects(updatePartyMods(["mod"], { installMod: async () => ({ status }), syncLibraryNow: () => assert.fail("must not sync incomplete install") }, () => assert.fail("must not refresh")), /Finish the mod/);
  }
  for (const sync of [{ connected: false }, { connected: true, error: "offline" }, { connected: true, skipped: ["mod"] }]) {
    await assert.rejects(updatePartyMods(["mod"], { installMod: async () => ({ status: "installed" }), syncLibraryNow: async () => sync }, () => assert.fail("must not refresh")), /sync is incomplete/);
  }
});

const sync = (members) => ({ hostUsername: "Ryan", members: [{ userId: "h", isHost: true, versionGaps: [] }, ...members] });

test("nothing to say when versions match, or from an older server", () => {
  assert.equal(buildPartyVersionGapsHtml(sync([{ userId: "a", username: "A" }]), "a"), "");
  assert.equal(buildPartyVersionGapsHtml(null, "a"), "");
});

test("offers to update a mod you are behind on", () => {
  const html = buildPartyVersionGapsHtml(
    sync([{ userId: "a", username: "A", versionGaps: [{ kind: "mod", slug: "big-mod", theirs: "1.0", host: "1.1", behind: true }] }]),
    "a",
    { mod: () => "Big Mod" }
  );
  assert.match(html, /You/);
  assert.match(html, /Big Mod 1\.0 \(host 1\.1\)/);
  assert.match(html, /data-mods="big-mod"/);
});

test("points at the game page for an older build, with no button", () => {
  const html = buildPartyVersionGapsHtml(
    sync([{ userId: "a", username: "A", versionGaps: [{ kind: "edition", slug: null, theirs: "1.18.3", host: "1.18.4", behind: true }] }]),
    "a"
  );
  assert.match(html, /Update the game from its page to match Ryan/);
  assert.doesNotMatch(html, /party-version-update/);
});

test("other members get a line but no button, and text is escaped", () => {
  const html = buildPartyVersionGapsHtml(
    sync([{ userId: "b", username: "<b>", versionGaps: [{ kind: "mod", slug: "m", theirs: "2", host: "1", behind: false }] }]),
    "a"
  );
  assert.match(html, /&lt;b&gt;/);
  assert.doesNotMatch(html, /party-version-update/);
});
