import fs from "node:fs";
import { createHash } from "node:crypto";

const HOSTS = new Set(["github.com", "release-assets.githubusercontent.com", "objects.githubusercontent.com"]);
export async function readRelease(repository, { request = fetch, signal, label }) {
  if (!["Anuken/Mindustry", "OpenRA/OpenRA", "OpenHV/OpenHV", "MustaphaTR/Romanovs-Vengeance", "OpenRA/TiberianDawnHD", "DoGyAUT/crystallized-nexus", "OpenE2140/OpenE2140", "assaultcube/AC", "openmoh/openmohaa", "Unvanquished/Unvanquished", "TES3MP/TES3MP", "triplea-game/triplea", "RyShoe8/playbound", "Warzone2100/warzone2100", "Inq8/CAmod", "redeclipse/base"].includes(repository)) throw new Error("Unsupported release source");
  // TES3MP marks its VR channel as GitHub's latest stable release. Select the
  // highest standard-server tag explicitly; never switch a normal world to VR.
  const endpoint = ["TES3MP/TES3MP","DoGyAUT/crystallized-nexus"].includes(repository) ? "releases?per_page=30" : repository === "RyShoe8/playbound" ? "releases/tags/ysoccer-online-latest" : "releases/latest";
  const response = await request(`https://api.github.com/repos/${repository}/${endpoint}`, {
    redirect: "error", signal, headers: { "User-Agent": "PlayBound-game-host", Accept: "application/vnd.github+json" },
  });
  if (!response.ok || !response.body) throw new Error(`${label} release request failed`);
  const chunks = []; let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > 1024 * 1024) throw new Error(`${label} release response exceeds its size limit`);
    chunks.push(chunk);
  }
  const result = JSON.parse(Buffer.concat(chunks).toString());
  if(repository==="DoGyAUT/crystallized-nexus") {
    if(!Array.isArray(result))throw new Error("Crystallized Nexus package channel is invalid");
    const packages=result.filter(row=>row.draft===false&&/^playtest-\d{8}$/.test(row.tag_name||"")&&row.assets?.some(asset=>asset.name===`CrystallizedNexus-${row.tag_name}-x86_64.AppImage`));
    packages.sort((a,b)=>b.tag_name.localeCompare(a.tag_name,"en",{numeric:true}));
    if(!packages.length)throw new Error("Crystallized Nexus game package is unavailable");
    return packages[0];
  }
  if (repository !== "TES3MP/TES3MP") return result;
  if (!Array.isArray(result)) throw new Error("TES3MP standard release feed is invalid");
  const releases = result.filter((row) => row.draft === false && row.prerelease === false && /^tes3mp-\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(row.tag_name || ""));
  releases.sort((a, b) => b.tag_name.localeCompare(a.tag_name, "en", { numeric: true }));
  if (!releases.length) throw new Error("TES3MP standard release is unavailable");
  return releases[0];
}

function trustedURL(value, label, hosts) {
  const url = new URL(value);
  if (url.protocol !== "https:" || !hosts.has(url.hostname) || url.username || url.password || url.port) throw new Error(`${label} release redirect is not trusted`);
  return url.href;
}

// Callers choose a fixed official repository/asset and validate release metadata.
// This helper never accepts HTTP input or forwards credentials to artifact hosts.
export async function downloadAsset(asset, destination, { request = fetch, signal, diskCheck = () => {}, label, hosts = HOSTS, limit = 256 * 1024 ** 2 }) {
  if (!/^sha256:[a-f0-9]{64}$/.test(asset.digest || "") || !Number.isSafeInteger(asset.size) || asset.size < 1 || asset.size > limit) throw new Error(`${label} asset has no trusted digest or size`);
  let url = asset.browser_download_url, response;
  for (let redirects = 0; redirects <= 4; redirects++) {
    response = await request(trustedURL(url, label, hosts), { redirect: "manual", signal, headers: { "User-Agent": "PlayBound-game-host" } });
    if (![301, 302, 303, 307, 308].includes(response.status)) break;
    const next = response.headers.get("location"); await response.body?.cancel();
    if (!next || redirects === 4) throw new Error(`${label} release redirect limit exceeded`);
    url = trustedURL(new URL(next, url).href, label, hosts);
  }
  if (!response.ok || !response.body) throw new Error(`${label} server download failed`);
  const hash = createHash("sha256"); let size = 0;
  const file = fs.openSync(destination, "wx", 0o644);
  try {
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > asset.size || size > limit) throw new Error(`${label} download exceeds its declared size`);
      diskCheck(); hash.update(chunk);
      let offset = 0;
      while (offset < chunk.length) {
        const written = fs.writeSync(file, chunk, offset, chunk.length - offset);
        if (!written) throw new Error(`${label} download write failed`);
        offset += written;
      }
    }
    if (size !== asset.size || `sha256:${hash.digest("hex")}` !== asset.digest) throw new Error(`${label} server download failed its SHA-256 check`);
    fs.fsyncSync(file);
  } finally { fs.closeSync(file); }
}
