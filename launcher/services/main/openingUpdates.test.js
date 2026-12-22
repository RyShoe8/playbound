"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { openingUpdates } = require("./openingUpdates");

function harness() {
  const state = { time:0, tasks:[], installs:[], checks:0, errors:[], busy:false, allow:true };
  state.updater = openingUpdates({
    now:() => state.time,
    schedule:(fn,ms) => state.tasks.push({fn,ms}),
    check:async () => { state.checks++; if (state.offline) throw Error("offline"); },
    busy:() => state.busy,
    mayInstall:() => state.allow,
    install:(...args) => state.installs.push(args),
    onError:e => state.errors.push(e.message),
  });
  state.tick = async () => {
    const {fn,ms} = state.tasks.shift();
    state.time += ms;
    await fn();
    await Promise.resolve();
  };
  return state;
}
test("cold start checks once, coalesces multiple shows, and refreshes on later reopen",async () => {
  const h = harness();
  h.updater.start();
  assert.equal(h.checks,0);
  await h.tick();
  await h.updater.reopen();
  assert.equal(h.checks,1);
  h.time += 300000;
  await Promise.all([h.updater.reopen(),h.updater.reopen()]);
  assert.equal(h.checks,2);
  h.updater.offered("1","latest");
  assert.equal(h.updater.verified("1","latest"),false);
});
test("a failed startup check is retried only once",async () => {
  const h = harness();
  h.offline = true;
  h.updater.start();
  await h.tick();
  await h.tick();
  assert.deepEqual(h.errors,["offline","offline"]);
  assert.equal(h.tasks.length,0);
});
test("only a verified offer on the original channel can install, at most once",() => {
  const h = harness(), u = h.updater;
  assert.equal(u.verified("1","latest"),false);
  u.offered("1","latest");
  assert.equal(u.apply("1","latest",true),false);
  assert.equal(u.verified("2","latest"),false);
  assert.equal(u.verified("1","latest"),true);
  assert.equal(u.apply("1","admin",true),false);
  assert.equal(u.apply("2","latest",true),false);
  assert.equal(u.apply("1","latest",true),true);
  assert.equal(u.apply("1","latest",false),false);
  assert.deepEqual(h.installs,[["1",true]]);
});
test("never restart over an invite, an active game, a slow download or a previous failed install",() => {
  for (const switchState of [h=>h.updater.interrupt(),h=>h.busy=true,h=>h.time=120000,h=>h.allow=false]) {
    const h = harness(), u = h.updater;
    u.offered("1","latest");
    assert.equal(u.verified("1","latest"),true);
    switchState(h);
    assert.equal(u.apply("1","latest",true),false);
    assert.equal(u.apply("1","latest",false),true);
    assert.deepEqual(h.installs,[["1",false]]);
  }
});
test("an admin preview stays manual and a failed verification invalidates the pending offer",() => {
  const u = harness().updater;
  u.offered("2","admin");
  assert.equal(u.verified("2","admin"),false);
  assert.equal(u.apply("2","admin",true),false);
  u.reset();
  assert.equal(u.apply("2","admin",false),false);
});

test("a Mac DMG alone prompts for manual installation without starting a doomed download",()=>{
  const { macManualUpdate }=require("./openingUpdates");
  const feed={version:"2",files:[{url:"Setup.dmg"}]};
  assert.equal(macManualUpdate("linux",feed),null);
  assert.match(macManualUpdate("darwin",feed).downloadUrl,/os=macos/);
  feed.files.push({url:"https://playbound.club/Setup.zip"});
  assert.equal(macManualUpdate("darwin",feed),null);
});
