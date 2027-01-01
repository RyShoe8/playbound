import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { validateAneurismUpdate } from "./aneurismUpdateCompatibility.js";

const before = {
  schemaVersion: 2, gameId: "aneurism-iv", buildRole: "community-dedicated",
  releaseChannel: "shared", databaseSchemaVersion: 19, directoryContractVersion: 1,
  gamePort: 7777, platformGamePort: 27015, platformQueryPort: 27016, publicUdpPortCount: 0,
  networkProtocolVersion: 28, buildId: "24568", applicationVersion: "21.1.0.0",
  vcsRevision: "1ad80662cf122a0d440337d6d55e219198df31f5",
};
const after = { ...before, networkProtocolVersion: 30, buildId: "25449", applicationVersion: "22.0.0.2",
  vcsRevision: "50b45566cb1c180e8cb67a6feb4c3bb8ec2f24ce" };

test("ANEURISM accepts the tested map and save migration only for the reviewed pair", t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-aniv-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  function install(name, data) {
    const dir = path.join(root, name);
    const folder = path.join(dir, "aniv_server_Data", "StreamingAssets");
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, "aneurism-build-manifest.json"), JSON.stringify(data));
    return dir;
  }
  function check(from, to) {
    validateAneurismUpdate(install("live", from), install("staged", to));
  }
  check(before, after);
  check(after, { ...after, buildId: "next" });
  assert.throws(() => check(after, before));
  for (const change of [
    { buildId: "unexpected" }, { vcsRevision: "other" }, { applicationVersion: "unknown" },
    { databaseSchemaVersion: 20 }, { releaseChannel: "beta" }, { schemaVersion: 3 },
    { networkProtocolVersion: undefined }, { directoryContractVersion: 2 },
    { gamePort: 1234 }, { publicUdpPortCount: 1 }, { buildRole: "client" },
  ]) {
    assert.throws(() => check(before, { ...after, ...change }));
    assert.throws(() => check({ ...before, ...change }, after));
    if (!Object.hasOwn(change, "networkProtocolVersion"))
      assert.throws(() => check({ ...before, ...change }, { ...after, ...change }));
  }
});
