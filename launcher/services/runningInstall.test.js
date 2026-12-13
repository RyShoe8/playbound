const test = require("node:test");
const assert = require("node:assert/strict");
const { matchRunningInstall } = require("./runningInstall");

test("overlay finds an external launch only by its installed path", () => {
  const game = { editions: { official: { exe: "C:/Games/Arma/arma3_x64.exe" } } };
  const paths = ["c:\\games\\arma\\ARMA3_x64.exe"];
  assert.deepEqual(matchRunningInstall({ arma: game }, paths), { slug: "arma", editionSlug: "official" });
  assert.equal(matchRunningInstall({ arma: game }, ["D:/arma3_x64.exe"]), null);
  assert.equal(matchRunningInstall({ arma: game, another: game }, paths), null);
  assert.equal(matchRunningInstall({ arma: { exe: "C:/Steam/steam.exe" } }, ["C:/Steam/steam.exe"]), null);
});
