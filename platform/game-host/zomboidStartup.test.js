import { test } from "node:test";
import assert from "node:assert/strict";
import { zomboidStartupProbe } from "./projectZomboidStaging.js";

test("a missing required mod takes precedence over world startup", async () => {
  const probe = zomboidStartupProbe();
  probe.observe("stderr", 'required mod "SkillRecovery');
  probe.observe("stdout", "*** SERVER STARTED ****");
  probe.observe("stderr", 'Journal" not found');
  assert.match(await probe.verify({}, Date.now()), /required mod SkillRecoveryJournal/);
});

test("each process needs its own engine startup message", async () => {
  const probe = zomboidStartupProbe();
  probe.observe("stdout", "*** SERVER STA");
  probe.observe("stdout", "RTED ****");
  assert.equal(await probe.verify({}, Date.now()), "");
  assert.match(await zomboidStartupProbe().verify({}, Date.now()), /did not finish/);
});
