"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { ensureFlatpak } = require("./flatpakSetup");
const { available } = require("./flatpakInstall");

test("existing Flatpak skips setup; only a missing executable means unavailable", async () => {
  await ensureFlatpak({ check: async () => true, ask: () => assert.fail("unneeded prompt") });
  assert.equal(await available({ run: async () => ({ stdout: "Flatpak 1.16" }) }), true);
  assert.equal(await available({ run: async () => { throw Object.assign(new Error(), { code: "ENOENT" }); } }), false);
  await assert.rejects(available({ run: async () => { throw new Error("permission denied"); } }), /permission denied/);
});

test("branded setup opens official guide, retries missing dependency and resumes", async () => {
  const prompts = [], links = [];
  const checks = [false, false, true];
  await ensureFlatpak({ title: "Hedgewars", check: async () => checks.shift(),
    ask: async spec => { prompts.push(spec); return { response: 0 }; },
    openExternal: async (...args) => links.push(args),
  });
  assert.equal(checks.length, 0);
  assert.equal(prompts.length, 3);
  assert.equal(prompts[0].component.id, "flatpak");
  assert.match(prompts[0].title, /PlayBound/);
  assert.match(prompts[0].message, /Hedgewars/);
  assert.equal(prompts[1].buttons[0], "Check and continue");
  assert.match(prompts[2].detail, /still can't find/);
  assert.deepEqual(links, [["https://flatpak.org/setup/", { skipUtm: true }]]);
});

test("cancelling either dialog never continues installation", async () => {
  for (const responses of [[1], [0, 2]]) {
    await assert.rejects(ensureFlatpak({ check: async () => false,
      ask: async () => ({ response: responses.shift() }), openExternal: async () => {},
    }), { code: "INSTALL_CANCELLED" });
  }
});

test("cancelled install cannot resume after user completes setup", async () => {
  const controller = new AbortController();
  await assert.rejects(ensureFlatpak({ signal: controller.signal,
    check: async () => false, openExternal: async () => assert.fail("cancelled"),
    ask: async () => { controller.abort(); return { response: 0 }; },
  }), { code: "INSTALL_CANCELLED" });
});

test("guide can be reopened and failed availability probes surface", async () => {
  const responses = [0, 1, 0];
  let links = 0, checks = 0;
  await assert.rejects(ensureFlatpak({
    check: async () => { if (++checks === 1) return false; throw new Error("broken Flatpak"); },
    ask: async () => ({ response: responses.shift() }), openExternal: async () => { links++; },
  }), /broken Flatpak/);
  assert.equal(links, 2);
});
