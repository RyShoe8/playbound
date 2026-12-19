const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { repairLegacyPin } = require("./taskbarIcon");
const exe = "C:/Programs/PlayBound/PlayBound.exe";
const icon = "C:/Programs/PlayBound/resources/icons/playbound-0.3.275.ico";

test("update only the legacy PlayBound pin's icon", () => {
  const writes = [];
  const shell = {readShortcutLink: () => ({target:exe, icon}), writeShortcutLink(...args){writes.push(args);return true;}};
  assert.ok(repairLegacyPin(shell, "C:/Profile", exe, () => true));
  assert.equal(writes.length,1);
  assert.deepEqual(writes[0].slice(1),["update",{icon:path.win32.join(path.win32.dirname(exe),"resources/icons/playbound.ico"),iconIndex:0}]);
  for (const link of [{target:exe,icon:icon.replace("-0.3.275","")},{target:exe,icon:"C:/custom.ico"},{target:"D:/Other.exe",icon}]) {
    shell.readShortcutLink=()=>link;
    assert.equal(repairLegacyPin(shell,"C:/Profile",exe,()=>true),false);
  }
  assert.equal(writes.length,1);
  assert.equal(repairLegacyPin(shell,"C:/Profile",exe,()=>false),false);
});
test("NSIS and packaging share a release-independent icon path", () => {
  const read = file => fs.readFileSync(path.join(__dirname,"..",file),"utf8");
  assert.ok(read("electron-builder.js").includes('to: "icons/playbound.ico"'));
  assert.equal(read("nsis/installer.nsh").split("resources\\icons\\playbound.ico").length - 1,3);
});
