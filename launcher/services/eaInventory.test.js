"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { readEaInstall, eaLibraryRoots, installedEaLaunchUrl } = require("./eaInventory");
const { readStoreInventory } = require("./storeInventory");
const xml = '<DiPManifest><contentIDs><contentID>OFB-EAST:123</contentID></contentIDs><gameTitles><gameTitle locale="fr_FR">Autre</gameTitle><gameTitle locale="en_US">Example &amp; Friends</gameTitle></gameTitles></DiPManifest>';
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-ea-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const write = (relative, data) => { const file = path.join(root, relative); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, data); return file; };
  return { root, write };
}
test("EA manifests discover installs from registry and libraries without duplicates", t => {
  const { root, write } = fixture(t);
  write("Example/__Installer/installerdata.xml", xml);
  const exe = write("Example/game.exe", "fixture");
  const dir = path.dirname(exe);
  const found = readStoreInventory({ gameRoots: [root], uninstallRows: [{ InstallLocation: dir }], findExecutable: () => exe });
  assert.equal(found.length, 1);
  assert.equal(found[0].title, "Example & Friends");
  assert.equal(found[0].store, "ea");
  assert.equal(installedEaLaunchUrl(found[0]), "origin2://game/launch?offerIds=OFB-EAST%3A123");
  assert.equal(readEaInstall(dir).slug, found[0].slug);
  assert.equal(installedEaLaunchUrl({ ...found[0], exe: path.join(root, "outside.exe") }), null);
  assert.equal(installedEaLaunchUrl({ ...found[0], storeId: "123&autoDownload=1" }), null);
  fs.unlinkSync(exe);
  assert.equal(installedEaLaunchUrl(found[0]), null);
});
test("EA rejects malformed, external-entity, and invalid-ID manifests", t => {
  const { root, write } = fixture(t);
  for (const invalid of [xml.replace("OFB-EAST:123", "id&amp;evil=1"), '<DiPManifest><unclosed>', '<!DOCTYPE test [<!ENTITY x SYSTEM "file:///secret">]>' + xml, xml.replaceAll("DiPManifest", "Other")]) {
    write("__Installer/installerdata.xml", invalid);
    assert.equal(readEaInstall(root), null);
  }
});
test("EA reads custom libraries from every user INI and ignores relative roots", t => {
  const { root, write } = fixture(t);
  const prefix = "Electronic Arts/EA Desktop/";
  write(prefix + "user_one.ini", `session=private\nuser.downloadinplacedir=${root}\n`);
  write(prefix + "user_two.ini", `user.downloadinplacedir="${root}"\n`);
  write(prefix + "user_three.ini", "user.downloadinplacedir=../outside\n");
  assert.deepEqual(eaLibraryRoots({ LOCALAPPDATA: root }), [root]);
});
