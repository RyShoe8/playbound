/** Archive reviewed installation components privately. Never register a public
 * download artifact or read from a customer save directory. Run from the agent
 * directory with the existing GAME_HOST_SECRET in the process environment. */
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createHash } from "node:crypto";
import { verifyInstallation, INSTALLATION_TARGETS } from "./installationTargets.js";
import { NATIVE_PACKAGE_PROFILES, verifyNativePackageInstallation } from "./nativePackageUpdates.js";
import { REVIEWED_JAVA } from "./reviewedJavaUpdates.js";
import { validInstallationComponent } from "./reviewedComponentUpdates.js";

const site = "https://playbound.club", root = process.env.GAME_HOST_GAMES_DIR || "/opt/playbound-host/games";
const digest = data => createHash("sha256").update(data).digest("hex");
async function control(key, action, fields = {}) {
  const response = await fetch(site + "/api/internal/archive-transfer", {
    method: "POST", headers: { authorization: "Bearer " + process.env.GAME_HOST_SECRET, "content-type": "application/json" },
    body: JSON.stringify({ action, key, ...fields }), signal: AbortSignal.timeout(60000)
  });
  if (!response.ok) throw Error("Archive " + action + " HTTP " + response.status);
  return response.json();
}
function signed(url) {
  if (new URL(url).origin !== "https://s3.rogly.net") throw Error("Unexpected archive origin");
  return url;
}
async function archive(key, data) {
  let info = await control(key, "get");
  if (!info.exists) {
    const { uploadId } = await control(key, "start");
    try {
      const parts = [];
      const size = 8 * 1024 * 1024;
      for (let pos = 0; pos < data.length; pos += size) {
        const partNumber = parts.length + 1;
        const { url } = await control(key, "part", { uploadId, partNumber });
        const result = await fetch(signed(url), { method: "PUT", body: data.subarray(pos, pos + size), signal: AbortSignal.timeout(120000) });
        if (!result.ok || !result.headers.has("etag")) throw Error("Archive upload HTTP " + result.status);
        parts.push({ partNumber, etag: result.headers.get("etag") });
      }
      await control(key, "complete", { uploadId, parts });
    } catch (e) {
      await control(key, "abort", { uploadId }).catch(() => {});
      throw e;
    }
    info = await control(key, "get");
  }
  if (!info.exists || info.sizeBytes !== data.length) throw Error("Remote size mismatch");
  const response = await fetch(signed(info.url), { signal: AbortSignal.timeout(120000) });
  if (!response.ok) throw Error("Restore HTTP " + response.status);
  const restored = Buffer.from(await response.arrayBuffer());
  if (restored.length !== data.length || digest(restored) !== digest(data)) throw Error("Restored file differs from installed build");
  return restored;
}

if (!process.env.GAME_HOST_SECRET) throw Error("Game host signing authentication is required");
if (process.argv[2] === "--catalog") {
  const file = "/var/lib/playbound-master-catalog/server-masters.json.gz";
  const data = fs.readFileSync(file);
  const hash = digest(data);
  const key = "artifacts/server-masters/v1/catalog/" + hash + "/server-masters.json.gz";
  await archive(key, data);
  console.log(JSON.stringify({ key, sha256:hash, bytes:data.length, verified:true }));
} else for (const [slug, target] of Object.entries(INSTALLATION_TARGETS)) {
  const relative = NATIVE_PACKAGE_PROFILES[slug]?.binary || REVIEWED_JAVA[slug]?.jar ||
    (["reviewed-component","reviewed-rust-source","reviewed-cmake-source","reviewed-native-zip"].includes(target.strategy) && target.component) ||
    ({ mindustry: "server-release.jar", openhv: "OpenHV.Server", hypersomnia: "Hypersomnia-Headless.AppImage" })[slug];
  if (!relative || !relative.split("/").every(validInstallationComponent)) continue;
  try {
    const dir = path.join(root, slug), file = path.join(dir, relative);
    // The installation registry also includes staging-only targets.
    // Never archive staging builds as if they were production installations.
    if (!fs.existsSync(dir) && slug === "minecraft-java" && fs.existsSync(path.join(root, "..", "staging", slug, relative))) {
      console.log(JSON.stringify({ slug, skipped: "staging only" }));
      continue;
    }
    const previousFile = process.env.STATE_DIRECTORY && path.join(process.env.STATE_DIRECTORY,"component-"+slug+".json");
    if (!fs.existsSync(file) && previousFile && fs.existsSync(previousFile)) continue;
    const build = verifyInstallation(dir, slug);
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || fs.realpathSync(file) !== file || stat.size > 256 * 1024 * 1024) throw Error("Unexpected component");
    const data = fs.readFileSync(file);
    verifyInstallation(dir, slug);
    const hash = digest(data), key = "artifacts/server-masters/v1/" + slug + "/" + hash + "/" + relative;
    if (previousFile && fs.existsSync(previousFile)) {
      const old = JSON.parse(fs.readFileSync(previousFile));
      if (old.key===key && old.build===build.buildId && old.verified) {
        const remote=await control(key,"get");
        if (remote.exists && remote.sizeBytes===data.length) continue;
      }
    }
    const verified = await archive(key, data);
    if (slug === "openttd") {
      const stage = fs.mkdtempSync(path.join(os.tmpdir(), "pb-openttd-restore-"));
      try {
        fs.writeFileSync(path.join(stage, relative), verified, { mode: stat.mode & 0o755, flag: "wx" });
        verifyNativePackageInstallation(stage, slug, { requireRoot: false });
      } finally { fs.rmSync(stage, { recursive: true, force: true }); }
    }
    const record = JSON.stringify({ slug, relative, bytes: data.length, sha256: hash, key, build: build.buildId, verified: true });
    if (process.env.STATE_DIRECTORY) {
      const file = path.join(process.env.STATE_DIRECTORY, "component-" + slug + ".json");
      fs.writeFileSync(file + ".tmp", record, { mode: 0o600 });
      fs.renameSync(file + ".tmp", file);
    }
    console.log(record);
  } catch (e) {
    console.error(JSON.stringify({ slug, error: String(e.message).replace(/https?:\/\/\S+/g, "[endpoint]") }));
    process.exitCode = 1;
  }
}
