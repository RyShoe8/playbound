"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { platformSteamRoute } = require("./downloadSelection");
const { selectedAddons, assertRequiredArchitecture } = require("./installAddons");

test("Steam override is platform-scoped and restricted to the real store", () => {
  const entry = { url: "https://publisher.example/setup.msi", urlLinux: "https://store.steampowered.com/app/230410/Warframe/" };
  assert.equal(platformSteamRoute(entry, "win32"), null);
  assert.equal(platformSteamRoute(entry, "darwin"), null);
  assert.equal(platformSteamRoute(entry, "linux").appId, "230410");
  for (const url of ["https://store.steampowered.com.evil.test/app/230410", "https://user@store.steampowered.com/app/230410", "https://store.steampowered.com:444/app/230410", "http://store.steampowered.com/app/230410", "steam://run/230410"]) {
    assert.equal(platformSteamRoute({ urlLinux: url }, "linux"), null);
  }
});

test("required Linux content never downloads on Windows or another architecture", () => {
  const addon = { id: "linux-engine", fileName: "engine.zip", required: true, platforms: ["linux"], architectures: ["x64"], sha256: "a".repeat(64) };
  assert.equal(selectedAddons({ addons: [addon] }, [], "linux", "x64").length, 1);
  assert.equal(selectedAddons({ addons: [addon] }, [addon.id], "win32", "x64").length, 0);
  assert.equal(selectedAddons({ addons: [addon] }, [addon.id], "linux", "arm64").length, 0);
  assert.throws(() => assertRequiredArchitecture({ addons: [addon] }, "linux", "arm64"));
  assert.doesNotThrow(() => assertRequiredArchitecture({ addons: [addon] }, "linux", "x64"));
  assert.doesNotThrow(() => assertRequiredArchitecture({ addons: [addon] }, "win32", "arm64"));
});

test("optional add-ons remain optional and unsafe paths/checksums fail before downloads", () => {
  const addon = { id: "extra", fileName: "extra.zip" };
  assert.equal(selectedAddons({ addons: [addon] }).length, 0);
  assert.equal(selectedAddons({ addons: [addon] }, ["extra"]).length, 1);
  for (const invalid of [{ fileName: "../game.exe" }, { fileName: "C:\\game.exe" }, { dest: "../other" }, { sha256: "bad" }]) {
    assert.throws(() => selectedAddons({ addons: [{ ...addon, ...invalid, required: true }] }));
  }
});
