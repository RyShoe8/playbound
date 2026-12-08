"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { probeWindowsImages } = require("./probeWindowsImages");
const names = ["luanti.exe", "minetest.exe", "luantiserver.exe", "minetestserver.exe"];
const row = image => `"${image}","123","Console","1","12,345 K"`;
test("one bounded capture matches all exact images case-insensitively without caching", () => {
  let count = 0;
  const exec = (file, args, options) => {
    count++; assert.equal(file, "tasklist.exe"); assert.deepEqual(args, ["/FO", "CSV", "/NH"]);
    assert.equal(options.timeout, 1000); assert.equal(options.maxBuffer, 4 * 1024 * 1024); assert.equal(options.windowsHide, true);
    return row(count === 1 ? "MINETESTSERVER.EXE" : "explorer.exe");
  };
  assert.deepEqual(probeWindowsImages(names, { platform: "win32", exec }), { running: true, certain: true });
  assert.deepEqual(probeWindowsImages(names, { platform: "win32", exec }), { running: false, certain: true });
  assert.equal(count, 2);
  for (const name of names) assert.equal(probeWindowsImages(names, { platform: "win32", exec: () => row(name) }).running, true);
});
test("substrings, prefixes, CSV field values and escaped quotes do not match", () => {
  const output = [row("not-luanti.exe"), row("luanti.exe.old"), row('quoted""luanti.exe'), row("explorer.exe").replace("Console", "luanti.exe")].join("\r\n");
  assert.deepEqual(probeWindowsImages(names, { platform: "win32", exec: () => output }), { running: false, certain: true });
});
test("timeouts, failed capture, malformed or partial CSV and unsupported platforms fail closed", () => {
  for (const output of ["", "INFO: No tasks are running", "ERROR: Access denied", row("explorer.exe") + "\npartial", '"luanti.exe","NaN","Console","1","1 K"', row("luanti.exe").slice(0, -1)]) {
    assert.deepEqual(probeWindowsImages(names, { platform: "win32", exec: () => output }), { running: false, certain: false });
  }
  for (const code of ["ETIMEDOUT", "ENOENT", "ENOBUFS", "EACCES"]) {
    assert.equal(probeWindowsImages(names, { platform: "win32", exec: () => { throw Object.assign(new Error(code), { code }); } }).certain, false);
  }
  assert.equal(probeWindowsImages(names, { platform: "linux", exec: () => assert.fail("must not spawn") }).certain, false);
});
