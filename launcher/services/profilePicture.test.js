"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { pictureForm, saveProfilePicture } = require("./profilePicture");

test("builds a form for a crafted picture, a removal and a photo", async () => {
  assert.equal(pictureForm({ preset: "fox" }).get("preset"), "fox");
  assert.equal(pictureForm({ remove: true }).get("removePicture"), "1");
  const form = pictureForm({ bytes: new Uint8Array([1, 2, 3]), type: "image/png", position: 20 });
  assert.equal(form.get("position"), "20");
  assert.equal(form.get("picture").type, "image/png");
  assert.deepEqual([...new Uint8Array(await form.get("picture").arrayBuffer())], [1, 2, 3]);
});

test("refuses anything else without contacting the site", async () => {
  for (const bad of [null, {}, { preset: "../x" }, { bytes: "text", type: "image/png" },
    { bytes: new Uint8Array(4), type: "image/svg+xml" }, { bytes: new Uint8Array(4_000_001), type: "image/png" }]) {
    assert.equal(pictureForm(bad), null);
  }
  const send = () => assert.fail("no request expected");
  assert.match((await saveProfilePicture({}, { send })).error, /JPEG/);
});

test("passes on the site's answer and hides network errors", async () => {
  const resolve = value => value && "https://playbound.test" + value;
  const call = (send) => saveProfilePicture({ preset: "fox" }, { url: "u", headers: { authorization: "Bearer x" }, send, resolve });
  const seen = [];
  assert.deepEqual(await call(async (...args) => { seen.push(args); return Response.json({ success: true, image: "/avatars/fox.svg" }); }),
    { image: "https://playbound.test/avatars/fox.svg" });
  assert.equal(seen[0][1].method, "PATCH");
  assert.deepEqual(await call(async () => Response.json({ error: "Too many uploads." }, { status: 429 })), { error: "Too many uploads." });
  assert.match((await call(async () => { throw new Error("offline"); })).error, /reach PlayBound/);
});
