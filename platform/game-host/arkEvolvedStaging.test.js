import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import assert from "node:assert/strict";
import test from "node:test";
import { arkBinary, prepareArkRoom } from "./arkEvolvedStaging.js";

test("ARK reuses depot assets and updates the room executable without inheriting or overwriting saves", async t => {
  if (process.platform === "win32") return t.skip("the ARK dedicated recipe runs on Linux");
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "pb-ark-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const master = path.join(root, "master"), room = path.join(root, "room");
  for (const dir of ["ShooterGame/Binaries/Linux","ShooterGame/Saved","ShooterGame/Content","Engine/Config"]) {
    await fs.mkdir(path.join(master, dir), { recursive: true });
  }
  await fs.writeFile(path.join(master, arkBinary), "first");
  await fs.writeFile(path.join(master, "ShooterGame/Saved/private.cfg"), "master");
  await fs.mkdir(room);
  await fs.symlink(path.join(master,"Engine"), path.join(room,"Engine"));
  await prepareArkRoom(master, room);
  const base = "Engine/Config/Base.ini";
  assert.equal(await fs.readFile(path.join(room,base),"utf8"), "");
  await assert.rejects(fs.stat(path.join(master,base)), {code:"ENOENT"});
  await fs.writeFile(path.join(master,base),"upstream");
  assert.equal(await fs.readlink(path.join(room, "ShooterGame/Content")), path.join(master,"ShooterGame/Content"));
  await assert.rejects(fs.stat(path.join(room, "ShooterGame/Saved/private.cfg")), {code:"ENOENT"});
  await fs.writeFile(path.join(room, "ShooterGame/Saved/TheIsland.ark"), "room world");
  await fs.writeFile(path.join(master, arkBinary), "second");
  await prepareArkRoom(master, room);
  assert.equal(await fs.readFile(path.join(room,base),"utf8"), "upstream");
  assert.equal(await fs.readFile(path.join(room, arkBinary), "utf8"), "second");
  assert.equal(await fs.readFile(path.join(room, "ShooterGame/Saved/TheIsland.ark"), "utf8"), "room world");
});
