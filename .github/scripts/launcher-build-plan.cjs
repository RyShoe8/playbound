"use strict";
const { appendFileSync } = require("node:fs");
const { version } = require("../../launcher/package.json");

async function buildPlan(target, request = fetch) {
  if (!["linux", "mac", "both"].includes(target)) throw Error("Unknown launcher target");
  const plan = { linux: false, mac: false };
  for (const os of Object.keys(plan)) {
    if (target !== "both" && os !== target) continue;
    const url = "https://mt8u2b96lweefbpb.public.blob.vercel-storage.com/launcher/admin-" + os + ".yml";
    const response = await request(url, { signal: AbortSignal.timeout(15000) });
    if (!response.ok && response.status !== 404) throw Error(os + " feed unavailable: " + response.status);
    const live = response.ok ? /^version:\s*['"]?([0-9]+(?:\.[0-9]+){2})['"]?\s*$/m.exec(await response.text())?.[1] : null;
    if (response.ok && !live) throw Error("Invalid " + os + " admin manifest");
    plan[os] = !live || version.localeCompare(live, "en", { numeric: true }) > 0;
  }
  return plan;
}

if (require.main === module) {
  buildPlan(process.env.TARGET).then(({ linux, mac }) => {
    console.log("Launcher %s packages needed: Linux %s, macOS %s", version, linux, mac);
    appendFileSync(process.env.GITHUB_OUTPUT, "linux=" + linux + "\nmac=" + mac + "\n");
  });
}
module.exports = { buildPlan };
