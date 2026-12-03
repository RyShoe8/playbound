// Stage an already-built admin artifact for public Mac/Linux promotion.
// Never rebuild a version or accept a download URL supplied by feed contents.
import { readFileSync, mkdirSync, writeFileSync, appendFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { resolve } from "node:path";

const platform = process.argv[2];
if (!["mac", "linux"].includes(platform)) throw new Error("Expected mac or linux; Windows requires signed admin upload.");
const version = JSON.parse(readFileSync(new URL("../../launcher/package.json", import.meta.url))).version;
const base = "https://mt8u2b96lweefbpb.public.blob.vercel-storage.com/launcher/";
const filename = platform === "mac" ? `PlayBound-macOS-${version}.dmg` : `PlayBound-Linux-${version}.AppImage`;
const feedName = `admin-${platform}.yml`;
const field = (text, name) => text.match(new RegExp(`^${name}:\\s*([^\\r\\n]+)`, "m"))?.[1].trim().replace(/^['"]|['"]$/g, "");
const get = async name => {
  const response = await fetch(base + name + `?release=${Date.now()}`, {signal: AbortSignal.timeout(120000)});
  if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`);
  return response;
};
const feed = await (await get(feedName)).text();
if (field(feed, "version") !== version || field(feed, "path") !== filename) {
  throw new Error(`Admin ${platform} artifact does not match requested ${version}; wait for its build.`);
}
const publicResponse = await fetch(base + `latest-${platform}.yml?release=${Date.now()}`, {signal: AbortSignal.timeout(15000)});
if (!publicResponse.ok && publicResponse.status !== 404) throw new Error(`Public feed HTTP ${publicResponse.status}`);
const publicVersion = publicResponse.ok ? field(await publicResponse.text(), "version") : null;
if (publicVersion === version) {
  console.log(`${platform} public channel is already ${version}`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, "publish=false\n");
} else {
  if (publicVersion && publicVersion.localeCompare(version, undefined, {numeric: true}) > 0) throw new Error("Refusing a public-channel downgrade.");
  const bytes = Buffer.from(await (await get(filename)).arrayBuffer());
  const hash = createHash("sha512").update(bytes).digest("base64");
  const expectedSize = Number(feed.match(/^\s+size:\s*(\d+)\s*$/m)?.[1]);
  if (hash !== field(feed, "sha512") || bytes.length !== expectedSize) throw new Error("Installer size or SHA-512 does not match the admin feed.");
  const dist = resolve("../launcher/dist");
  mkdirSync(dist, {recursive: true});
  writeFileSync(resolve(dist, filename), bytes);
  writeFileSync(resolve(dist, feedName), feed);
  console.log(`Verified ${platform} ${version}: ${bytes.length} bytes`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, "publish=true\n");
}
