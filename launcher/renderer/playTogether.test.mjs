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
