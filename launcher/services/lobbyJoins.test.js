const test = require("node:test");
const assert = require("node:assert/strict");
const {joinsFromInGameMenu,clientConnectArgs} = require("./connectArgs");

for (const slug of ["beyond-all-reason","zero-k","marathon-2"]) {
  test(slug+" joins in the game instead of passing a guessed connection flag",()=>{
    assert.equal(joinsFromInGameMenu(slug),true);
    assert.equal(clientConnectArgs(slug,"official"),null);
  });
}
