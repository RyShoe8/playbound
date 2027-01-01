// For platform/scripts/preview-local.cjs only. No external accounts or providers.
"use strict";
const assert = require("node:assert/strict");
const { request } = require("@playwright/test");
const { email, password } = require("../dist/preview-checks/local-accounts.json");
const baseURL = "http://127.0.0.1:3216";
const partyId = "688000000000000000000001";
const route = "/api/parties/" + partyId;
const contexts = [];

async function call(client, path, data) {
  const response = await client.fetch(path, {
    method: data ? "POST" : "GET", data, maxRedirects: 0, timeout: 60000,
  });
  assert.ok(response.ok(), path + " returned " + response.status());
  return response.json();
}

async function account(index) {
  assert.match(email[index], /^preview(host|player)@example\.invalid$/);
  const client = await request.newContext({ baseURL });
  contexts.push(client);
  const { csrfToken } = await call(client, "/api/auth/csrf");
  await client.post("/api/auth/callback/credentials", {
    form: { email: email[index], password, csrfToken, callbackUrl: baseURL, json: "true" }, maxRedirects: 0,
  });
  const { user } = await call(client, "/api/auth/session");
  assert.match(user.id, /^[a-f0-9]{24}$/);
  return { client, id: user.id };
}

async function run() {
  const host = await account(0);
  const guest = await account(1);
  const room = async () => (await call(host.client, route)).party;
  const initial = await room();
  assert.equal(initial.gameSlug, "openra");
  assert.equal(initial.members[0].userId, host.id);
  assert.equal(initial.members.length, 1, "Use a fresh local preview");
  const friendship = await call(host.client, "/api/friends/request", { targetUserId: guest.id });
  if (!friendship.autoAccepted)
    await call(guest.client, "/api/friends/accept", { requestId: friendship.request._id });

  const inbox = async () => (await call(guest.client, "/api/notifications")).items
    .filter(n => n.meta?.partyId === partyId || n.type === "play_invite");
  const invite = async () => {
    const result = await call(host.client, route + "/invite", {
      selection: (await room()).selection, friendIds: [guest.id, guest.id],
    });
    assert.deepEqual(result.results, [{ recipientId: guest.id, status: 201 }]);
  };
  await invite();
  await invite();
  const first = await inbox();
  assert.equal(first.length, 1);
  assert.equal(first[0].type, "party_invite");
  assert.ok(Date.parse(first[0].meta.expiresAt) > Date.now());
  await call(guest.client, "/api/play-invites/" + first[0].meta.partyInviteId, { action: "decline" });
  assert.equal((await inbox())[0].meta.inviteStatus, "declined");
  assert.equal((await room()).members.length, 1);
  await invite();
  const pending = (await inbox()).find(item => !item.meta.inviteStatus);
  assert.ok(pending && pending.id !== first[0].id);
  await call(guest.client, route + "/join", {});
  const accepted = (await inbox()).find(item => item.id === pending.id);
  assert.equal(accepted.meta.inviteStatus, "accepted");
  assert.ok(accepted.readAt);
  assert.ok((await room()).members.some(member => member.userId === guest.id));
  console.log("Local accounts passed friendship, single delivery, retry, decline, re-invite, membership and inbox checks.");
}
run().catch(error => { console.error(error); process.exitCode = 1; })
  .finally(() => Promise.all(contexts.map(context => context.dispose())));
