import { createHash } from "node:crypto";
import { load } from "js-yaml";

export function validateWindowsUpdate(manifestBytes, filename, installer) {
  const info = load(manifestBytes.toString("utf8"));
  const sha512 = createHash("sha512").update(installer).digest("base64");
  const file = info?.files?.[0];
  if (info?.files?.length !== 1 || filename !== `PlayBound-Setup-${info.version}.exe` ||
      info.path !== filename || file.url !== filename || file.size !== installer.length ||
      info.sha512 !== sha512 || file.sha512 !== sha512) {
    throw new Error("Windows update manifest and installer disagree. Rebuild them together before publishing.");
  }
  return { sha512, size: installer.length };
}

export async function verifyServedInstaller(url, expected) {
  const response = await fetch(url, { signal: AbortSignal.timeout(15 * 60_000) });
  if (response.status !== 200 || !response.body) throw new Error(`Installer verification HTTP ${response.status}`);
  const hash = createHash("sha512");
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > expected.size) throw new Error("Served installer exceeds manifest size.");
    hash.update(chunk);
  }
  if (size !== expected.size || hash.digest("base64") !== expected.sha512) {
    throw new Error("Served installer differs from this build. Publish a new version before updating the feed.");
  }
}
