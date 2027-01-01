"use strict";
// Run with node. Each run uses a fresh temporary Electron profile so a
// developer's active PlayBound instance and stored credentials stay isolated.
const { spawnSync, spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
if (process.platform !== "win32") throw Error("The named pipe smoke test requires Windows.");
if (!process.versions.electron) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "pb-native-test-"));
  const child = spawnSync(require("electron"), ["--user-data-dir=" + base, __filename], {
    env: { ...process.env, PB_TEST_PROFILE: base },
    windowsHide: true,
    stdio: "inherit",
    timeout: 35000,
  });
  if (child.error) throw child.error;
  process.exitCode = child.status ?? 1;
} else {
  const { app, safeStorage } = require("electron");
  const bridge = require("../services/streaming/bridge");
  const { waitForKey } = require("../services/streaming/native");
  const dir = process.env.PB_TEST_PROFILE;
  if (!dir || path.dirname(dir) !== path.resolve(os.tmpdir()) || !path.basename(dir).startsWith("pb-native-test-"))
    throw Error("Use node to start this test.");
  app.setPath("userData", dir);
  app.setPath("sessionData", dir);
  app.disableHardwareAcceleration();
  app
    .whenReady()
    .then(async () => {
      const client = randomUUID(),
        entry = randomUUID();
      const auth = bridge.credentials(dir, safeStorage);
      await waitForKey(dir);
      const channel = bridge.listen(auth, { client, app: entry }, 6500);
      const child = spawn(
        process.execPath,
        ["--user-data-dir=" + dir, path.resolve(__dirname, ".."), "--playbound-stream"],
        {
          windowsHide: true,
          stdio: "inherit",
          env: {
            ...process.env,
            SUNSHINE_CLIENT_UUID: client,
            APOLLO_APP_UUID: entry,
            SUNSHINE_APP_NAME: "PlayBound",
          },
        },
      );
      const exited = new Promise((resolve) => {
        child.once("exit", resolve);
        child.once("error", () => resolve(1));
      });
      try {
        const peer = await channel.ready;
        if (peer.client !== client || peer.app !== entry) throw Error("Unexpected pair");
        channel.close();
        const code = await Promise.race([exited, new Promise((resolve) => setTimeout(() => resolve(99), 4000))]);
        if (code !== 0) throw Error("Bridge exit " + code);
        console.log("Verified first-run Windows secure storage, paired pipe and bridge exit.");
      } finally {
        channel.close();
        if (child.exitCode === null) child.kill();
      }
      app.exit(0);
    })
    .catch((error) => {
      console.error(error.message);
      app.exit(1);
    });
}
