const assert = require("assert");
const {
  isDarkModSlug,
  isTdmInstallerBasename,
  tdmUnattendedArgs,
  tdmInstallerLaunchSpec,
  tdmInstallerPollMaxMs,
} = require("./tdmInstall");

assert.strictEqual(isDarkModSlug("the-dark-mod"), true);
assert.strictEqual(isDarkModSlug("other"), false);
assert.strictEqual(isTdmInstallerBasename("tdm_installer.exe"), true);
assert.strictEqual(isTdmInstallerBasename("tdm_installer.linux64"), true);
assert.strictEqual(isTdmInstallerBasename("TheDarkModx64.exe"), false);
assert.deepStrictEqual(tdmUnattendedArgs(), ["--unattended"]);
for (const [platform, file] of [["win32", "tdm_installer.exe"], ["linux", "tdm_installer.linux64"]]) {
  assert.deepStrictEqual(tdmInstallerLaunchSpec(file, { platform, buildRunner() { throw new Error("Native installer must not use Wine"); } }),
    { command: file, args: ["--unattended"], env: {} });
}
const wrapped = tdmInstallerLaunchSpec("tdm_installer.exe", {
  platform: "darwin", gameSlug: "the-dark-mod",
  buildRunner(file, args, options) {
    assert.strictEqual(options.gameSlug, "the-dark-mod");
    return { command: "wine", args: [file, ...args], env: { WINEPREFIX: "/isolated-prefix" } };
  },
});
assert.deepStrictEqual(wrapped, { command: "wine", args: ["tdm_installer.exe", "--unattended"], env: { WINEPREFIX: "/isolated-prefix" } });
assert.ok(tdmInstallerPollMaxMs() >= 60 * 60 * 1000);

console.log("tdmInstall.test.js: ok");
