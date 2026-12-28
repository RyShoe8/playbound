// Pin the Nucleas browser SDK release for both clients. Builds do not need
// access to another checkout or a private package registry.
const fs = require("node:fs");
const path = require("node:path");
const media = path.resolve(process.argv[2] || "../../nucleas/services/media");
const target = path.resolve(__dirname, "../public/library-owned/voice");
for (const [source, file] of [
  ["dist/media-v1.mjs", "media-v1.mjs"],
  ["node_modules/livekit-client/LICENSE", "livekit-LICENSE.txt"],
]) {
  fs.copyFileSync(path.join(media, source), path.join(target, file));
}
