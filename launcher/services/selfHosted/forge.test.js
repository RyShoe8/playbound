const test = require("node:test");
const assert = require("node:assert/strict");
const { valid, linkedHost } = require("./forge");
test("signed release metadata is restricted to the host mirror", () => {
  const pin = {
    digest: "d".repeat(64),
    signer: "c".repeat(40),
    url: "https://mirror.playbound.club/forge/v1/PlayBoundPilot.exe",
  };
  assert.ok(valid(pin));
  for (const altered of [
    { url: "https://example.org/forge/PlayBoundPilot.exe" },
    { signer: "" },
    { digest: "" },
  ])
    assert.ok(!valid({ ...pin, ...altered }));
});
test("Forge checks the seat before installation and reuses pairing across restarts", async () => {
  let state,
    installs = 0,
    issued = 0;
  const machines = [{ id: "other" }];
  const native = {
    status: async () => state,
    install: async () => {
      installs++;
      state = { forge: true };
    },
    pair: async () => {
      state.paired = "machine";
      machines.push({ id: "machine" });
    },
    unlink: async () => {
      state.paired = null;
    },
  };
  const send = async ({ op, id }) => {
    if (op === "list") return { limit: 1, machines };
    if (op === "issue") {
      issued++;
      return { token: "a".repeat(64) };
    }
    if (op === "disconnect") {
      assert.equal(id, "machine");
      machines.pop();
      return;
    }
    throw Error(op);
  };
  const first = linkedHost(native, send);
  await assert.rejects(first.install(() => {}));
  assert.equal(installs, 0);
  machines.pop();
  await first.install(() => {});
  const next = linkedHost(native, send);
  await next.install(() => {});
  assert.equal(installs, 1);
  assert.equal(issued, 1);
  await next.disconnect();
  assert.equal(machines.length, 0);
  assert.equal(await first.installed(), false);
});
