import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { spawn } from "node:child_process";
import { once } from "node:events";
import os from "node:os";
import path from "node:path";
import { createManagedConsoleInput, consoleIdentity, writeManagedConsole, createManagedRegistry, createManagedJobs, isSameProcess, processIdentity, winePrefixMembers, endProcesses, rehydrateManagedRoom, recoveredManagedRoomExited, missingManagedRuntimeReason } from "./managedRegistry.js";

test("stop and failure evidence survives restart without saving room credentials", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "playbound-jobs-"));
  try {
    const jobs = createManagedJobs(dir);
    jobs.set("stopped", { status: "stopped", at: 1 });
    jobs.set("failed", { status: "failed", error: "Exited 1", at: 2, room: { rconPassword: "secret" } });
    jobs.set("pending", { status: "pending", startedAt: 3 });
    const recovered = createManagedJobs(dir);
    assert.equal(recovered.get("stopped").status, "stopped");
    assert.equal(recovered.get("failed").error, "Exited 1");
    assert.equal(recovered.get("pending").status, "failed");
    assert.equal(fs.readFileSync(path.join(dir, "managed-jobs.json"), "utf8").includes("secret"), false);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("managed manifest survives a new registry instance", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "playbound-managed-"));
  try {
    const first = createManagedRegistry(dir);
    assert.deepEqual(first.read(), []);
    first.write([{ communityServerId: "server-1", pid: process.pid }]);
    assert.deepEqual(createManagedRegistry(dir).read(), [{ communityServerId: "server-1", pid: process.pid }]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("UID enrollment survives stopped, failed and interrupted jobs without silently reverting to the agent user", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "playbound-uid-jobs-"));
  try {
    const jobs = createManagedJobs(dir);
    jobs.set("customer", { status: "pending", identityProfile: "teeworlds-unix-v1" });
    const recovered = createManagedJobs(dir);
    assert.equal(recovered.get("customer").status, "failed");
    assert.equal(recovered.get("customer").identityProfile, "teeworlds-unix-v1");
    for (const status of ["running", "stopped", "pending", "failed"]) recovered.set("customer", { status });
    assert.equal(createManagedJobs(dir).get("customer").identityProfile, "teeworlds-unix-v1");
    assert.throws(() => recovered.set("customer", { status: "pending", identityProfile: null }), /downgraded/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("recovery requires the same Linux process, not just a reused PID", () => {
  const identity = processIdentity(process.pid);
  if (process.platform !== "linux") return;
  assert.ok(identity);
  assert.equal(isSameProcess(process.pid, identity), true);
  assert.equal(isSameProcess(process.pid, "wrong:1"), false);
});

test("missing runtime reports a VPS reboot separately from an agent restart", () => {
  const first = "11111111-1111-1111-1111-111111111111:123";
  const second = "22222222-2222-2222-2222-222222222222:456";
  assert.match(missingManagedRuntimeReason(first, second), /VPS reboot/);
  assert.match(missingManagedRuntimeReason(first, first), /agent restarted/);
  assert.match(missingManagedRuntimeReason("invalid", second), /agent restarted/);
});

test("a recovered room retains process identity for safe stop", () => {
  const identity = "boot:123";
  const room = rehydrateManagedRoom({ communityServerId: "server-1", pid: 123, identity });
  assert.equal(room.processIdentity, identity);
  assert.equal(room.child, null);
  assert.equal(room.partyId, null);
});

test("only a dead recovered managed room needs liveness reaping", () => {
  const recovered = rehydrateManagedRoom({ communityServerId: "server-1", pid: 123, identity: "boot:123" });
  assert.equal(recoveredManagedRoomExited(recovered, () => false), true);
  assert.equal(recoveredManagedRoomExited(recovered, () => true), false);
  assert.equal(recoveredManagedRoomExited({ ...recovered, child: {} }, () => false), false);
  assert.equal(recoveredManagedRoomExited({ ...recovered, communityServerId: null }, () => false), false);
});

test("reattached Minecraft consoles only write to the original process and pipe", { skip: process.platform !== "linux", timeout: 5000 }, async t => {
  const input = createManagedConsoleInput();
  let child;
  let identity;
  try {
    identity = consoleIdentity(input);
    child = spawn("/bin/cat", [], { stdio: [input, "pipe", "ignore"] });
  } finally { fs.closeSync(input); }
  t.after(() => child.kill());
  const room = { pid: child.pid, processIdentity: processIdentity(child.pid), consoleIdentity: identity, gameSlug: "minecraft-bedrock" };
  assert.equal(writeManagedConsole({ ...room, processIdentity: "stale" }, "stop\n"), false);
  assert.equal(writeManagedConsole({ ...room, consoleIdentity: "wrong pipe" }, "stop\n"), false);
  assert.equal(writeManagedConsole(room, "unrecognized\n"), false);
  const reply = once(child.stdout, "data");
  assert.equal(writeManagedConsole(room, "list\n"), true);
  assert.equal((await reply)[0].toString(), "list\n");
});

test("helpers that left the process group end with their own Wine folder only", { skip: process.platform !== "linux" }, async () => {
  const start = (prefix) => spawn("sleep", ["30"], { detached: true, stdio: "ignore", env: { ...process.env, WINEPREFIX: prefix } });
  const mine = start("/rooms/one/wine"), other = start("/rooms/one/wine2");
  try {
    await Promise.all([once(mine, "spawn"), once(other, "spawn")]);
    const found = winePrefixMembers("/rooms/one/wine");
    assert.deepEqual(found.map((member) => member.pid), [mine.pid]);
    assert.deepEqual(winePrefixMembers(null), []);
    endProcesses([{ pid: other.pid, identity: "reused" }, ...found]);
    assert.equal((await once(mine, "exit"))[1], "SIGKILL");
    assert.ok(isSameProcess(other.pid, processIdentity(other.pid)));
  } finally { mine.kill("SIGKILL"); other.kill("SIGKILL"); }
});
