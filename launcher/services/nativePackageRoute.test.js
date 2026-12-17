"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { nativePackageRoute, selectDownloadUrl } = require("./downloadSelection");
for (const [slug, { app, mac, linux }] of Object.entries({
  "cataclysm-dda": {
    "app": "Cataclysm.app",
    "linux": "org.cataclysmdda.CataclysmDDA",
    "mac": "CleverRaven/Cataclysm-DDA/releases/download/0.I-1/cdda-osx-with-graphics-universal-2026-09-19-2324.dmg"
  },
  "srb2": {
    "app": "Sonic Robo Blast 2.app",
    "linux": "org.srb2.SRB2",
    "mac": "STJr/SRB2/releases/download/SRB2_release_2.2.15/SRB2-2.2.15-macOS-Installer.dmg"
  }
})) {
  test(slug + " leaves Windows alone and uses native packages elsewhere", () => {
    const entry = { slug, kind:"external", url:"https://example.com", fileName:"setup.exe", urlMac:"https://github.com/"+mac, urlLinux:"https://dl.flathub.org/repo/appstream/"+linux+".flatpakref" };
    assert.equal(nativePackageRoute(entry, "win32"), entry);
    for (const arch of ["arm64", "x64"]) {
      const selected = nativePackageRoute(entry, "darwin", arch);
      assert.equal(selected.kind, "direct-zip");
      assert.equal(selected.exeHint, app);
      assert.equal(selectDownloadUrl(selected, "darwin", arch), entry.urlMac);
    }
    assert.equal(nativePackageRoute(entry, "linux", "x64").kind, "direct-zip");
    for (const bad of [{ ...entry, urlMac: "https://example.com/client.dmg" }, { ...entry, steamAppId:"222" }, { ...entry, slug:"other" }]) {
      assert.equal(nativePackageRoute(bad, "darwin"), bad);
    }
  });
}
