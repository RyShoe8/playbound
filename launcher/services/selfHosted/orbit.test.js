"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { orbitAccount } = require("./orbitAccount");
const { createOrbit } = require("./orbit");
const { previewProvider } = require("./cloudPreview");
const input = {
  startUrl: "https://my-test.awsapps.com/start",
  homeRegion: "us-east-1",
};
const number = "123456789012";
function setup(overrides = {}) {
  const calls = [];
  let clock = 0;
  const account = orbitAccount({
    now: () => clock,
    delay: async (ms) => {
      clock += ms;
    },
    choose: async (_, choices) => choices[0],
    open: async () => true,
    request: async (region, op, body, credentials) => {
      calls.push(op);
      if (overrides[op]) return overrides[op](body);
      switch (op) {
        case "register":
          return { clientId: "app", clientSecret: "secret" };
        case "authorize":
          return {
            verificationUri: "https://device.sso.us-east-1.amazonaws.com/",
            deviceCode: "private",
            userCode: "ABCD-EFGH",
            expiresIn: 500,
          };
        case "token":
          return { accessToken: "test" };
        case "accounts":
          return { accountList: [{ accountId: number }] };
        case "roles":
          return { roleList: [{ roleName: "Lightsail" }] };
        case "credentials":
          return {
            roleCredentials: {
              accessKeyId: "test",
              secretAccessKey: "secret",
              sessionToken: "token",
              expiration: 120000,
            },
          };
        case "get-caller-identity":
          assert.equal(credentials.sessionToken, "token");
          return { Account: number };
        default:
          throw Error("Unexpected action");
      }
    },
  });
  return {
    account,
    calls,
    expire: () => {
      clock = 120000;
    },
  };
}
test("browser sign-in polls slowly, checks role identity and expires without fallback", async () => {
  let n = 0;
  const { account, calls, expire } = setup({
    token: () => {
      if (n++ < 2)
        throw Object.assign(Error(), {
          name: n === 1 ? "SlowDownException" : "AuthorizationPendingException",
        });
      return { accessToken: "test" };
    },
  });
  assert.equal(await account.login(input), number);
  assert.equal(account.status(), number);
  assert.equal(calls.filter((c) => c === "token").length, 3);
  await assert.rejects(
    account.aws("us-east-1", "get-secret-value"),
    /Unsupported/,
  );
  expire();
  await assert.rejects(account.aws("us-east-1", "get-instance"), /Connect/);
});
test("no sign-in through lookalikes, changed account, or unexpected verification destination", async () => {
  const { account, calls } = setup();
  await assert.rejects(
    account.login({
      ...input,
      startUrl: "https://my-test.awsapps.com.evil.invalid/start",
    }),
  );
  assert.equal(calls.length, 0);
  await assert.rejects(account.login(input, "222222222222"));
  assert.equal(account.status(), undefined);
  const bad = setup({
    authorize: () => ({
      verificationUri: "https://example.org",
      userCode: "ABCD",
    }),
  });
  await assert.rejects(bad.account.login(input));
  assert(!bad.calls.includes("token"));
  const wrong = setup({
    "get-caller-identity": () => ({ Account: "222222222222" }),
  });
  await assert.rejects(wrong.account.login(input));
  assert.equal(wrong.account.status(), undefined);
});
test("orbit recovers a deploy from a different launcher and rejects stale journals", async () => {
  const fake = previewProvider();
  let scope = "alice",
    entries = [],
    i = 0;
  const send = async (path, { body }) => {
    if (path.endsWith("/orbit")) {
      if (body.op === "inventory")
        return { scope, entries, available: !entries.length };
      if (body.op === "save") {
        assert.equal(body.scope, scope);
        entries = [
          { revision: String(++i), entry: structuredClone(body.entry) },
        ];
        return { revision: entries[0].revision };
      }
      if (body.op === "complete") {
        entries = [];
        return { ok: true };
      }
    }
    if (body.op === "releaseCloud")
      return fake.api({ op: "disconnect", id: body.id });
    return fake.api(body);
  };
  const launch = () =>
    createOrbit({
      send,
      connect: () => ({ aws: fake.aws, status: () => number, clear() {} }),
      create: ({ orbit }) =>
        require("./lightsail").provision({ ...fake, record: orbit.record }),
    }).dispatch;
  const a = launch();
  await a({ op: "select" });
  const quote = await a({
    op: "cloudQuote",
    os: "ubuntu",
    region: "us-east-1",
  });
  const d = await a({ op: "cloudCreate", bundle: quote.plans[0].id });
  const b = launch();
  await b({ op: "select", id: d.id });
  await b({ op: "cloudRefresh" });
  await assert.rejects(a({ op: "cloudRefresh" }), /changed/);
  scope = "bob";
  await assert.rejects(b({ op: "cloudDelete", id: d.id }), /Reopen/);
  assert.equal(entries.length, 1);
});
