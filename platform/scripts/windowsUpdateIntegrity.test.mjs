import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { validateWindowsUpdate, verifyServedInstaller } from "./windowsUpdateIntegrity.mjs";

test("both manifest checksums, the installer identity, and the served bytes must agree", async () => {
  const bytes = Buffer.from("first build");
  const hash = createHash("sha512").update(bytes).digest("base64");
  const name = "PlayBound-Setup-0.3.269.exe";
  const manifest = {
    version: "0.3.269", path: name, sha512: hash,
    files: [{ url: name, size: bytes.length, sha512: hash }],
  };
  const validate = info => validateWindowsUpdate(Buffer.from(JSON.stringify(info)), name, bytes);
  const expected = validate(manifest);
  for (const changes of [{ version: "0.3.268" }, { path: "old.exe" }, { sha512: "stale" }]) {
    assert.throws(() => validate({ ...manifest, ...changes }));
  }
  for (const changes of [{ url: "old.exe" }, { size: bytes.length + 1 }, { sha512: "stale" }]) {
    assert.throws(() => validate({ ...manifest, files: [{ ...manifest.files[0], ...changes }] }));
  }
  await verifyServedInstaller("data:,first%20build", expected);
  await assert.rejects(verifyServedInstaller("data:,other%20build", expected));
  await assert.rejects(verifyServedInstaller("data:,partial", expected));
});
