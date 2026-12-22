import { macUpdateFromStaging } from "@/lib/macLauncherUpdate";
import { createHash } from "node:crypto";
import { ensureArtifact } from "./ensureArtifact";
import Artifact from "@/lib/models/Artifact";
import { checkR2ObjectExists, r2HotcacheConfigured, uploadObjectToR2 } from "./r2Client";
import { installerIdentity } from "@/lib/launcherPublicFiles";

const stage = "https://mt8u2b96lweefbpb.public.blob.vercel-storage.com/launcher/";
const field = (yaml: string, key: string) => yaml.match(new RegExp("^" + key + ":\\s*([^\\r\\n]+)", "m"))?.[1].trim();

export async function publishDesktopLauncher(os: "macos" | "linux" | "windows") {
  if (!r2HotcacheConfigured()) throw new Error("R2 hot cache is unavailable");
  // Only the previously published signed feed may seed the Windows migration.
  if (os === "windows" && await Artifact.exists({ artifactType: "launcher", publicLauncherRelease: true,
    artifactId: /^playbound-launcher-windows-/, r2Status: "cached" })) return "current";
  const feed = os === "windows" ? "latest.yml" : os === "macos" ? "admin-mac.yml" : "admin-linux.yml";
  const manifest = await fetch(stage + feed, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15000) });
  if (!manifest.ok) throw new Error("Staging feed HTTP " + manifest.status);
  const yaml = await manifest.text();
  const filename = field(yaml, "path") || "";
  const release = installerIdentity(filename);
  const sha512 = field(yaml, "sha512");
  const sizeBytes = Number(yaml.match(/^ +size: (\d+)\s*$/m)?.[1]);
  if (!release || release.os !== os || release.version !== field(yaml, "version") ||
      !sha512 || !/^[A-Za-z0-9+/]{86}==$/.test(sha512) || !Number.isSafeInteger(sizeBytes) ||
      sizeBytes <= 0 || sizeBytes > 512 * 1024 ** 2) throw new Error("Invalid launcher staging manifest");
  if (filename.endsWith(".zip")) throw Error("Expected a first-install package");
  const zip = os==="macos" ? macUpdateFromStaging(yaml,release.version) : null;
  const dmgResult = await promote(release,filename,sha512,sizeBytes);
  if(zip) {
    const update = installerIdentity(zip.filename);
    if(!update || update.os!=="macos") throw Error("Unknown Mac update");
    const result = await promote(update,zip.filename,zip.sha512,zip.sizeBytes);
    if(result!=="current")return result;
  }
  return dmgResult;
}

async function promote(release: NonNullable<ReturnType<typeof installerIdentity>>, filename:string, sha512:string, sizeBytes:number) {
  const { version, artifactId, os } = release;
  const key = `artifacts/${artifactId}/${filename}`;
  const existing = await Artifact.findOne({ artifactId });
  if (existing && ((existing.sha512 && existing.sha512 !== sha512) || (existing.sizeBytes && existing.sizeBytes !== sizeBytes)))
    throw new Error("Release conflicts with registered installer");
  const cached = await checkR2ObjectExists(key);
  if (existing?.publicLauncherRelease && existing.r2Status === "cached" && cached.sizeBytes === sizeBytes) return "current";
  if (os === "windows") {
    if (!existing || existing.sha512 !== sha512 || existing.vpsStatus !== "verified" || existing.r2Status !== "cached" ||
        existing.relativePath !== key || cached.sizeBytes !== sizeBytes) throw new Error("Signed Windows archive is awaiting verified R2 promotion");
  } else {
    const file = await fetch(stage + filename, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(120000) });
    if (!file.ok || !file.body) throw new Error("Staged installer HTTP " + file.status);
    const chunks: Buffer[] = [];
    let bytes = 0;
    for await (const chunk of file.body as unknown as AsyncIterable<Uint8Array>) {
      bytes += chunk.length;
      if (bytes > sizeBytes) throw new Error("Installer exceeds manifest size");
      chunks.push(Buffer.from(chunk));
    }
    const body = Buffer.concat(chunks);
    if (bytes !== sizeBytes || createHash("sha512").update(body).digest("base64") !== sha512)
      throw new Error("Installer checksum or size mismatch");
    const upload = await uploadObjectToR2(key, body);
    if (!upload.success || (await checkR2ObjectExists(key)).sizeBytes !== sizeBytes) throw new Error("R2 upload verification failed");
    await ensureArtifact({ artifactId, filename, version, sizeBytes, sha512,
      sha256: createHash("sha256").update(body).digest("hex"), artifactType: "launcher" });
  }
  await Artifact.updateOne({ artifactId, sha512 }, { $set: { relativePath: key, publicLauncherRelease: true, r2Status: "cached",
    r2Protected: true, r2Disabled: false, r2StatusMessage: null, r2LastPromoted: new Date(), mirrorEnabled: true,
    redistributionAllowed: true, licenseStatus: "first_party" } });
  return filename;
}
