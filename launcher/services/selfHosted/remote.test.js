const test = require("node:test");
const assert = require("node:assert/strict");
const { remotePilot } = require("./remote");
test("VPS installer targets only the configured host and pairs after package installation", async () => {
  const calls = [],
    machines = [];
  const send = async (path, { body }) => {
    assert.equal(path, "/api/hosting/self-hosted");
    if (body.op === "list") return { limit: 1, machines };
    assert.equal(body.op, "issue");
    assert.equal(calls.length, 1);
    return { token: "a".repeat(64) };
  };
  const deploy = async (alias, command, stdin) => {
    assert.equal(alias, "test-host");
    assert.ok(!command.includes("a".repeat(64)));
    calls.push(command);
    if (calls.length === 1) {
      assert.ok(stdin.includes("playbound-local.service"));
      assert.ok(stdin.includes("playbound-connector.service"));
      assert.ok(!stdin.includes("a".repeat(64)));
    } else {
      assert.equal(stdin, "a".repeat(64) + "\n");
      machines.push({ id: "paired" });
      return "paired";
    }
  };
  const host = remotePilot(send, "test-host", deploy);
  const connection = host.connect();
  await assert.rejects(host.connect(), /Already connecting/);
  assert.equal((await connection).id, "paired");
  await assert.rejects(host.connect(), /slots/);
  assert.equal(calls.length, 2);
});
test("no deployment on an untrusted alias", async () => {
  const host = remotePilot(
    async () => ({ limit: 1, machines: [] }),
    "bad alias",
  );
  await assert.rejects(host.connect(), /configured SSH host/);
});
