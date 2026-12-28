import test from "node:test";
import assert from "node:assert/strict";
import { mountPlayTogether } from "./playTogether.js";

test("Play opens server management immediately after the party action", async (t) => {
  const events = {};
  const calls = [];
  const host = {
    addEventListener: (name, callback) => {
      events[name] = callback;
    },
    contains: () => true,
    closest: () => null,
    querySelector: () => null,
  };
  globalThis.document = { addEventListener() {} };
  globalThis.window = {
    playbound: {
      getPlayAvailability: async () => ({ friends: [] }),
      getCatalog: async () => [],
      getParties: async () => ({}),
      hideOverlay: async () => calls.push("hide"),
      showMainWindow: async (data) => calls.push(data.navigate.view),
    },
  };
  t.after(() => {
    delete globalThis.window;
    delete globalThis.document;
  });
  t.mock.method(globalThis, "setInterval", () => 0);
  mountPlayTogether(host);
  await new Promise((resolve) => setImmediate(resolve));
  assert.match(host.innerHTML, /Start a Party<\/button>\s*<button[^>]+>Launch Server<\/button>/);
  events.click({ target: { closest: () => ({ dataset: { action: "launch-server" } }) } });
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(calls, ["hide", "myServers"]);
});

import { assertPartyChoice, planKey } from "./library-owned/partyChoice.mjs";
test("invites and plans preserve the title, import and edition", () => {
  const party = { gameSlug: "first", editionSlug: "one" };
  assert.throws(() => assertPartyChoice(party, "second", "one"));
  assert.throws(() => assertPartyChoice(party, "first", "two"));
  assert.throws(() => assertPartyChoice(party, undefined, undefined, "custom-first"));
  assert.doesNotThrow(() => assertPartyChoice(party, "first", "one"));
  assert.doesNotThrow(() => assertPartyChoice({ gameSlug: "game", editionSlug: "official" }, "game"));
  assert.notEqual(planKey(20, "first"), planKey(20));
  assert.notEqual(planKey(20, "first", "one"), planKey(20, "first", "two"));
  assert.notEqual(planKey(20, undefined, undefined, "import"), planKey(20));
});

import { partyPlanner } from "./library-owned/partyChoice.mjs";
test("a lost response reuses exactly one draft for the same group and edition", async () => {
  const starts = Date.now() + 3600000;
  const ids = [];
  const scheduler = partyPlanner(
    async (data) => {
      ids.push(data.planRequestId);
      if (ids.length === 1) throw Error("Offline");
      return { event: { ...data, id: "plan-" + ids.length } };
    },
    async () => {},
  );
  const options = { gameSlug: "first", editionSlug: "blue" };
  await assert.rejects(scheduler.plan(starts, options, ["a", "b"]), /Offline/);
  const result = await scheduler.plan(starts, options, ["b", "a"]);
  assert.equal(ids[0], ids[1]);
  assert.equal(result.id, (await scheduler.plan(starts, options, ["a", "b"])).id);
  await scheduler.plan(starts, { ...options, editionSlug: "green" }, ["a", "b"]);
  await scheduler.plan(starts, options, ["a", "c"]);
  assert.equal(new Set(ids).size, 3);
});
test("a mismatched response cannot become a planned invitation", async () => {
  const scheduler = partyPlanner(
    async (data) => ({ event: { ...data, id: "wrong", editionSlug: "green" } }),
    async () => assert.fail(),
  );
  await assert.rejects(
    scheduler.plan(Date.now() + 60000, { gameSlug: "game", editionSlug: "blue" }),
    /different details/,
  );
  await assert.rejects(scheduler.plan(Date.now() - 1000, {}), /future time/);
});

import { partyHighlight } from "./library-owned/partyChoice.mjs";
test("Home prioritizes actual party readiness, then a current or upcoming commitment", () => {
  const now = Date.now();
  const plan = {
    id: "next",
    title: "Team night",
    startsAt: new Date(now + 600000).toISOString(),
    endsAt: new Date(now + 3600000).toISOString(),
  };
  const active = {
    id: "live",
    gameTitle: "Demo",
    editionSlug: "blue",
    configSync: { editionName: "Blue Edition" },
    readiness: { headline: "Check one install" },
  };
  assert.equal(partyHighlight(active, plan, now).detail, "Blue Edition · Check one install");
  assert.equal(partyHighlight({ ...active, readiness: null }, plan, now).kind, "party");
  assert.equal(partyHighlight({ ...active, status: "ended" }, plan, now).label, "Starts in 10 min");
  assert.equal(partyHighlight(null, plan, now + 600000).label, "Happening now");
  assert.equal(partyHighlight(null, plan, now + 3600000), null);
  assert.equal(partyHighlight(null, plan, now - 7 * 3600000), null);
});

import { partyBlocker } from "./library-owned/partyChoice.mjs";
test("one actionable party blocker at a time, independent of player readiness", () => {
  const files={hasGame:false,hasEdition:false,missingMods:["one"],versionGaps:[{}]};
  assert.equal(partyBlocker(undefined),"Checking game…");
  assert.equal(partyBlocker(files,"blue"),"Needs game");
  files.hasGame=true;
  assert.equal(partyBlocker(files,"blue"),"Needs edition");
  assert.equal(partyBlocker(files,"__base__"),"Missing mods · 1");
  files.hasEdition=true;
  files.missingMods=[];
  assert.equal(partyBlocker(files,"blue"),"Check version");
  assert.equal(partyBlocker({hasGame:true}),"");
});
