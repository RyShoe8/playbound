/** Reconcile trusted Blob admin feeds without distributing database credentials locally. */
import { createHash } from "node:crypto";
import mongoose from "mongoose";
import dbConnect from "../src/lib/db";
import Artifact from "../src/lib/models/Artifact";
import { ensureArtifact, ensurePublicSource } from "../src/lib/mirrors/ensureArtifact";

const base = "https://mt8u2b96lweefbpb.public.blob.vercel-storage.com/launcher/";
const targets = [
  { platform: "windows", feed: "admin.yml", prefix: "PlayBound-Setup-", extension: ".exe" },
  { platform: "macos", feed: "admin-mac.yml", prefix: "PlayBound-macOS-", extension: ".dmg" },
  { platform: "linux", feed: "admin-linux.yml", prefix: "PlayBound-Linux-", extension: ".AppImage" },
];
const field = (text: string, name: string) => text.match(new RegExp(`^${name}:\\s*([^\\r\\n]+)`, "m"))?.[1].trim().replace(/^['"]|['"]$/g, "");

async function main() {
  await dbConnect();
  let failed = false;
  for (const target of targets) {
    try {
      const response = await fetch(base + target.feed, { signal: AbortSignal.timeout(30000), cache: "no-store", redirect: "error" });
      if (!response.ok) throw new Error(`Feed HTTP ${response.status}`);
      const text = await response.text();
      const version = field(text, "version");
      if (!version || !/^\d+\.\d+\.\d+$/.test(version)) throw new Error("Invalid version");
      const filename = `${target.prefix}${version}${target.extension}`;
      const sha512 = field(text, "sha512");
      const size = Number(text.match(/^\s+size:\s*(\d+)\s*$/m)?.[1]);
      if (field(text, "path") !== filename || !sha512 || !/^[A-Za-z0-9+/]{86}==$/.test(sha512) || !Number.isSafeInteger(size) || size < 1 || size > 2 * 1024 ** 3) throw new Error("Invalid artifact manifest");
      const artifactId = `playbound-launcher-${target.platform}-${version}`;
      const existing = await Artifact.findOne({ artifactId });
      if (existing && ((existing.sha512 && existing.sha512 !== sha512) || (existing.sizeBytes && existing.sizeBytes !== size))) throw new Error("Existing artifact conflicts with feed; refusing overwrite");
      let sha256 = existing?.sha256;
      if (!existing?.sha512 || !sha256 || !existing.sizeBytes) {
        const download = await fetch(base + filename, { signal: AbortSignal.timeout(300000), redirect: "error" });
        if (!download.ok || !download.body) throw new Error(`Artifact HTTP ${download.status}`);
        const h512 = createHash("sha512"), h256 = createHash("sha256");
        let received = 0;
        const reader = download.body.getReader();
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            received += value.length;
            if (received > size) throw new Error("Artifact exceeds declared size");
            h512.update(value); h256.update(value);
          }
        } finally {
          await reader.cancel();
          reader.releaseLock();
        }
        if (received !== size || h512.digest("base64") !== sha512) throw new Error("Artifact integrity mismatch");
        sha256 = h256.digest("hex");
      }
      const artifact = await ensureArtifact({ artifactId, gameSlug: null, version, filename, sizeBytes: size, sha256, sha512, artifactType: "launcher" });
      if (!artifact) throw new Error("Artifact registration failed");
      artifact.mirrorEnabled = true;
      artifact.redistributionAllowed = true;
      artifact.licenseStatus = "first_party";
      // Preserve any existing VPS/R2 archival state and public-channel metadata.
      if (artifact.isModified()) await artifact.save();
      await ensurePublicSource({ artifactId, sourceId: `blob-${target.platform}-admin-${version}`, url: base + filename });
      console.log(`Registered ${artifactId}`);
    } catch (error) {
      failed = true;
      console.error(`${target.platform}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  if (failed) process.exitCode = 1;
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => mongoose.disconnect());
