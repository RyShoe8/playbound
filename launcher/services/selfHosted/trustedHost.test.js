const test = require("node:test");
const assert = require("node:assert/strict");
const { choices, trustedInstaller } = require("./trustedHost");
test("only explicit saved SSH names are selectable", () => {
  assert.deepEqual(
    choices(
      "Host * !app\nHost ok one-1 # private\n Host ok\nHost --flag\nHostName other",
    ),
    ["ok", "one-1"],
  );
});
test("requires access, explicit destination and approval, and an unchanged configuration", async () => {
  for (const mode of ["closed", "cancel", "changed", "ok"]) {
    const calls = [];
    let readCount = 0;
    const action = trustedInstaller(
      async () => ({
        forgeEnrollment: mode !== "closed",
        limit: 1,
        machines: [],
      }),
      {
        read: async () =>
          ++readCount > 1 && mode === "changed" ? "Host changed" : "Host main",
        prompt: async (options) => ({
          response: options.type === "question" && mode === "cancel" ? 0 : 1,
        }),
        connect: async (_, alias) => calls.push(alias),
      },
    );
    const result = await action();
    assert.deepEqual(calls, mode === "ok" ? ["main"] : []);
    assert.equal(!!result.ok, mode === "ok");
  }
});

test("upgrades require an existing paired Forge identity even when enrollment is closed", async () => {
  const id = require("node:crypto").randomUUID();
  const { upgradeScript } = require("./remote");
  const calls = [];
  const upgrade = trustedInstaller(
    async () => ({ limit: 1, machines: [{ id, pairedAt: true, name: "VPS" }] }),
    {
      read: async () => "Host trusted",
      prompt: async () => ({ response: 1 }),
      upgrade: async (_, alias, key) => calls.push([alias, key]),
    },
  );
  assert.ok((await upgrade("other")).error);
  assert.ok((await upgrade(id)).ok);
  assert.deepEqual(calls, [["trusted", id]]);
  assert.throws(() => upgradeScript("invalid"));
  const script = upgradeScript(id);
  assert.ok(script.indexOf(id) < script.indexOf("systemctl stop"));
  assert.match(script, /trap rollback/);
});

test("the Ubuntu web download stays in sync with the launcher and does not run unattended", () => {
  const { setup, target } = require("../../scripts/prepare-forge-ubuntu.cjs");
  assert.equal(
    JSON.parse(require("node:fs").readFileSync(target, "utf8")).join("\n"),
    setup,
  );
  const consent = setup.split("read -rp")[0];
  const ownerFiles = consent.split("\n").find(line => line.includes("your own original files"));
  assert.ok(ownerFiles);
  for (const game of Object.values(require("./forgeGames.json")).filter(g => g.ubuntuBundle)) {
    assert.ok(consent.includes(game.title));
    assert.equal(ownerFiles.includes(game.title), !!game.requiresData);
  }
  assert.ok(setup.indexOf("read -rp") < setup.indexOf("apt-get"));
  assert.match(setup, /test ! -e \/etc\/playbound-cloud-id/);
});
test("removal requires a matching host and stopped games and preserves room settings", () => {
  const id = require("node:crypto").randomUUID();
  const script = require("./remote").upgradeScript(id, true).split("exit 0")[0];
  assert.ok(
    script.indexOf(id) > 0 &&
      script.indexOf(id) < script.indexOf("systemctl stop"),
  );
  assert.ok(script.indexOf("rooms.json") < script.indexOf("systemctl disable"));
  assert.doesNotMatch(script, /rm .*rooms|rm .*\.settings|rm -r/);
});
