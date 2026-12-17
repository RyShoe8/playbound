import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { deleteSavedWorldFolders } from "./savedWorldFolders.js";

function home() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pb-worlds-"));
  fs.mkdirSync(path.join(dir, "tes3mp", "world-abc123", "data"), { recursive: true });
  fs.mkdirSync(path.join(dir, "tes3mp", "world-other"), { recursive: true });
  fs.mkdirSync(path.join(dir, "vintage-story-servers-rooms", "world-abc123"), { recursive: true });
  return dir;
}

test("removes only the named world's folders", () => {
  const hostHome = home();
  assert.equal(deleteSavedWorldFolders("abc123", { hostHome }), 2);
  assert.equal(fs.existsSync(path.join(hostHome, "tes3mp", "world-abc123")), false);
  assert.equal(fs.existsSync(path.join(hostHome, "vintage-story-servers-rooms", "world-abc123")), false);
  assert.equal(fs.existsSync(path.join(hostHome, "tes3mp", "world-other")), true);
});

test("missing world is not an error", () => {
  assert.equal(deleteSavedWorldFolders("nothing", { hostHome: home() }), 0);
});

test("refuses a world a live room uses", () => {
  const hostHome = home();
  assert.throws(() => deleteSavedWorldFolders("abc123", { hostHome, rooms: [{ saveKey: "abc123" }] }), /running/);
  assert.equal(fs.existsSync(path.join(hostHome, "tes3mp", "world-abc123")), true);
});

test("rejects path tricks", () => {
  assert.throws(() => deleteSavedWorldFolders("../etc", { hostHome: home() }), /Invalid/);
});

test("does not follow a symlink", () => {
  const hostHome = home();
  const target = fs.mkdtempSync(path.join(os.tmpdir(), "pb-target-"));
  fs.symlinkSync(target, path.join(hostHome, "tes3mp", "world-link"));
  assert.equal(deleteSavedWorldFolders("link", { hostHome }), 0);
  assert.equal(fs.existsSync(target), true);
});
