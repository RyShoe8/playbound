const {test}=require("node:test");
const assert=require("node:assert/strict");
const {eclipseSeat,seatScript}=require("./eclipseSeat");
const ticket="d".repeat(32);

test("the launcher and the campaign room make the same account",async()=>{
  const host=await import("../../platform/game-host/campaignEclipse.js");
  for(const code of [ticket,"0123456789abcdef".repeat(2)])assert.deepEqual(eclipseSeat(code),host.eclipseSeat(code));
});
test("signing in puts the player's own account and settings back",()=>{
  const script=seatScript(ticket),{name,key}=eclipseSeat(ticket);
  assert.ok(script.includes("authkey "+name+" "+key+";"));
  assert.match(script,/authkey; exec auth\.cfg; noauthconfig \$pbnoauth; authconnect \$pbauth/);
  // The ticket itself stays out of the command, and nothing needs quoting.
  assert.ok(!script.includes(ticket));
  assert.doesNotMatch(script,/["'%\\\r\n]/);
});
