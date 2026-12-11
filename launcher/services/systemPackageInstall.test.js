"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { install, packageForUrl } = require("./systemPackageInstall");
const url = "https://packages.debian.org/stable/unknown-horizons";

function fixture(initiallyInstalled = false) {
  const calls = [], writes = [];
  let installed = initiallyInstalled;
  const options = {
    platform: "linux",
    ask: async () => ({ response: 0 }),
    io: {
      access: async () => {}, mkdir: async () => {}, chmod: async () => {},
      lstat: async () => { throw Object.assign(new Error(), { code: "ENOENT" }); },
      writeFile: async (...args) => writes.push(args),
    },
    run: async (command, args) => {
      calls.push([command, args]);
      if (command.endsWith("dpkg-query")) return { stdout: installed ? "installed" : "not-installed" };
      if (command.endsWith("pkexec")) { installed = true; return { stdout: "" }; }
      assert.fail(command);
    },
  };
  return { options, calls, writes };
}

test("distribution package routes reject other platforms and untrusted URLs", () => {
  assert.equal(packageForUrl(url, "linux"), "unknown-horizons");
  assert.equal(packageForUrl(url, "win32"), null);
  for (const bad of [url + "?package=evil", url + "#x", url.replace("packages.debian.org", "packages.debian.org.evil.test"), url.replace("https:", "http:"), url.replace("stable/", "stable/../")]) {
    assert.equal(packageForUrl(bad, "linux"), null);
  }
});

test("existing package skips elevation and registers an executable wrapper", async () => {
  const f = fixture(true);
  f.options.ask = () => assert.fail("unnecessary setup");
  const result = await install(url, "/managed/game", f.options);
  assert.equal(f.calls.length, 1);
  assert.match(f.writes[0][1], /exec '\/usr\/games\/unknown-horizons' "\$@"/);
  assert.equal(result.installerManagedExternally, true);
});

test("new package is confirmed installed before registering it", async () => {
  const f = fixture();
  await install(url, "/managed/game", f.options);
  assert.deepEqual(f.calls.map(c => c[0]), ["/usr/bin/dpkg-query", "/usr/bin/pkexec", "/usr/bin/dpkg-query"]);
  assert.deepEqual(f.calls[1][1], ["/usr/bin/apt-get", "--assume-yes", "--no-remove", "install", "--", "unknown-horizons"]);
  assert.equal(f.writes.length, 1);
});

test("cancellation or failed package install never registers a playable game", async () => {
  const cancelled = fixture();
  cancelled.options.ask = async () => ({ response: 1 });
  await assert.rejects(install(url, "/managed/game", cancelled.options), { code: "INSTALL_CANCELLED" });
  assert.equal(cancelled.calls.length, 1);
  assert.equal(cancelled.writes.length, 0);
  const failed = fixture();
  failed.options.run = async command => {
    if (command.endsWith("pkexec")) throw new Error("repository unavailable");
    return { stdout: "not-installed" };
  };
  await assert.rejects(install(url, "/managed/game", failed.options), /could not install/);
  assert.equal(failed.writes.length, 0);
});

test("unsupported distribution never executes the package manager", async () => {
  const f = fixture();
  f.options.io.access = async () => { throw new Error("missing"); };
  await assert.rejects(install(url, "/managed/game", f.options), /other Linux distributions/);
  assert.equal(f.calls.length, 0);
});
