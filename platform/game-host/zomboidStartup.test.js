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

test("reads only the new boot from the managed file even when output exceeds one buffer", async t => {
  const fs = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const dir = await fs.mkdtemp(join(tmpdir(), "pz-boot-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const file = join(dir, "managed.log");
  await fs.writeFile(file, 'required mod "Old" not found\n*** SERVER STARTED ****\n');
  const { dev, ino, size } = await fs.stat(file);
  await fs.appendFile(file, "x".repeat(32765) + "*** SERVER STARTED ****\n");
  const check = () => zomboidStartupProbe({ file, dev, ino, size }).verify({exitCode:null}, Date.now()+2000);
  assert.equal(await check(), "");
  await fs.appendFile(file, 'required mod "New" not found');
  assert.match(await check(), /required mod New/);
});

test("managed Journal startup requires loading and Lua evidence from this launch", async () => {
  const probe = () => zomboidStartupProbe(null, {settings:{skillRecoveryJournal:true}});
  const missing = probe();
  missing.observe("stdout", "*** SERVER STARTED ***");
  assert.match(await missing.verify({}, Date.now()), /Journal did not finish/);
  const ready = probe();
  ready.observe("stdout", "LOG  : Mod  f:0 st:123> loading SkillRec");
  ready.observe("stdout", "overyJournal\nLOG : Lua  f:0 st:234> [SRJ] Initialized\n*** SERVER STARTED ***");
  assert.equal(await ready.verify({}, Date.now()), "");
});
