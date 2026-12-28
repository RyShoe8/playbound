import test from "node:test";
import assert from "node:assert/strict";
import { mountPlayTogether } from "./playTogether.js";

test("Play opens server management immediately after the party action", async t => {
  const events = {};
  const calls = [];
  const host = {
    addEventListener: (name, callback) => { events[name] = callback; },
    contains: () => true,
    closest: () => null,
    querySelector: () => null,
  };
  globalThis.document = { addEventListener() {} };
  globalThis.window = { playbound: {
    getPlayAvailability: async () => ({ friends: [] }),
    getCatalog: async () => [],
    getParties: async () => ({}),
    hideOverlay: async () => calls.push("hide"),
    showMainWindow: async data => calls.push(data.navigate.view),
  } };
  t.after(() => { delete globalThis.window; delete globalThis.document; });
  t.mock.method(globalThis, "setInterval", () => 0);
  mountPlayTogether(host);
  await new Promise(resolve => setImmediate(resolve));
  assert.match(host.innerHTML, /Start a Party<\/button>\s*<button[^>]+>Launch Server<\/button>/);
  events.click({ target: { closest: () => ({ dataset: { action: "launch-server" } }) } });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(calls, ["hide", "myServers"]);
});

import {assertPartyChoice, planKey} from "./library-owned/partyChoice.mjs";
test("invites and plans preserve the title, import and edition",()=>{
  const party={gameSlug:"first",editionSlug:"one"};
  assert.throws(()=>assertPartyChoice(party,"second","one"));
  assert.throws(()=>assertPartyChoice(party,"first","two"));
  assert.throws(()=>assertPartyChoice(party,undefined,undefined,"custom-first"));
  assert.doesNotThrow(()=>assertPartyChoice(party,"first","one"));
  assert.doesNotThrow(()=>assertPartyChoice({gameSlug:"game",editionSlug:"official"},"game"));
  assert.notEqual(planKey(20,"first"),planKey(20));
  assert.notEqual(planKey(20,"first","one"),planKey(20,"first","two"));
  assert.notEqual(planKey(20,undefined,undefined,"import"),planKey(20));
});
