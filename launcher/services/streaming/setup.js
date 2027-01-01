"use strict";
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const run = promisify(execFile);
const nj = require("./nightjar");
const { VERSION } = nj;

function asset(repo, name, size, sha) {
  return {
    url: "https://github.com/RamazanKara/" + repo + "/releases/download/v" + VERSION + "/" + name,
    name,
    size,
    sha,
  };
}
const releases = {
  host: asset(
    "Rubylight",
    "rubylight-setup-8.3.1.exe",
    90923224,
    "2908bd2280a75c8e6e2bc80a8724b768aa2d31e896abe85e7271052fef554ce9",
  ),
  x64: asset(
    "nightjar",
    "nightjar-desktop-8.3.1-windows-x86_64-setup.exe",
    38356424,
    "2f459cb1437de5db6407fdd76adb67831ad68afdd7915714c887c8319d4750d4",
  ),
  arm64: asset(
    "nightjar",
    "nightjar-desktop-8.3.1-windows-arm64-setup.exe",
    33808904,
    "ea443f2df14a5ba858a773adcb8b7c853f2575a87686c3b0e6b645a7dc3ccdda",
  ),
};
// Match the account's selected PC without relying on display names. This is
// a locator only. The authenticated stream and host approval establish trust.
function appId(deviceId) {
  if (!deviceId) throw Error("Sign in on the gaming PC again.");
  const b = crypto
    .createHash("sha256")
    .update("PlayBound/Rubylight/" + deviceId)
    .digest();
  b[6] = (b[6] & 15) | 128;
  b[8] = (b[8] & 63) | 128;
  const h = b.toString("hex");
  return [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20, 32)].join("-");
}
async function download(spec, file, report, signal, request = fetch) {
  let url = spec.url;
  for (let i = 0; i < 4; i++) {
    const res = await request(url, { signal, redirect: "manual" });
    if (res.status >= 300 && res.status < 400) {
      await res.body?.cancel();
      const next = new URL(res.headers.get("location"), url);
      if (
        next.protocol !== "https:" ||
        next.username ||
        next.password ||
        next.port ||
        !["github.com", "release-assets.githubusercontent.com", "objects.githubusercontent.com"].includes(
          next.hostname,
        )
      )
        break;
      url = next.href;
      continue;
    }
    if (res.status !== 200 || !res.body) break;
    const hash = crypto.createHash("sha256");
    const out = await fs.promises.open(file, "wx", 0o600);
    let received = 0;
    try {
      for await (const bytes of res.body) {
        received += bytes.length;
        if (received > spec.size) throw Error("Unexpected installer size.");
        hash.update(bytes);
        await out.writeFile(bytes);
        report("Downloading " + Math.floor((100 * received) / spec.size) + "%");
      }
    } finally {
      await out.close();
    }
    if (received !== spec.size || hash.digest("hex") !== spec.sha)
      throw Error("Installer verification failed. Nothing was installed.");
    return;
  }
  throw Error("Can't download the installer from GitHub. Check your connection and retry.");
}
async function powershell(script) {
  const ps = path.join(process.env.SystemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  await run(
    ps,
    ["-NoProfile", "-NonInteractive", "-Command", "$ErrorActionPreference='Stop';" + script],
    nj.runOptions(),
  );
}
async function install(role, dir, report, signal) {
  const spec = releases[role === "host" ? "host" : process.arch];
  if (!spec || (role === "host" && process.arch !== "x64"))
    throw Error("Automatic installation is unavailable on this PC.");
  const temp = await fs.promises.mkdtemp(path.join(dir, "stream-setup-"));
  const file = path.join(temp, spec.name);
  try {
    await download(spec, file, report, AbortSignal.any([signal, AbortSignal.timeout(300000)]));
    signal.throwIfAborted();
    report(role === "host" ? "Approve Rubylight in Windows…" : "Installing Nightjar…");
    try {
      if (role === "host") {
        // Request elevation for the vendor installer only. Never replace
        // another host, force a disconnect or change wake/USB preferences.
        await powershell(
          "$p=Start-Process -FilePath ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('" +
            Buffer.from(file).toString("base64") +
            "'))) -ArgumentList '--quiet','--side-by-side' -Verb RunAs -Wait -PassThru;exit $p.ExitCode",
        );
      } else {
        await run(
          file,
          ["/SP-", "/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART", "/NOCLOSEAPPLICATIONS"],
          nj.runOptions(),
        );
      }
    } catch {
      throw Error("Installation was cancelled or failed. Check Windows setup and retry.");
    }
  } finally {
    await fs.promises.unlink(file).catch(() => {});
    await fs.promises.rmdir(temp).catch(() => {});
  }
}

function applicationScript(entry, port) {
  const source = fs.readFileSync(path.join(__dirname, "addApplication.ps1"), "utf8");
  const data = Buffer.from(JSON.stringify({ entry, port })).toString("base64");
  return (
    "$ErrorActionPreference='Stop';$request=ConvertFrom-Json -InputObject ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('" +
    data +
    "')));\n" +
    source
  );
}
async function addApplication(deviceId, cmd, info) {
  const entry = { name: "PlayBound", cmd, uuid: appId(deviceId) };
  const port = Number(new URL(info.consoleUrl).port) - 1;
  const file = path.join(process.env.ProgramData, "Butterpollo", "config", "apps.json");
  try {
    const list = JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "")).apps;
    const matches = list.filter((g) => g.name?.toLowerCase() === "playbound" || g.uuid === entry.uuid);
    if (matches.length) {
      const only = matches[0];
      if (matches.length === 1 && only.name === entry.name && only.cmd === cmd && only.uuid === entry.uuid)
        return entry.uuid;
      throw Error("conflict");
    }
  } catch (e) {
    if (!["ENOENT", "EACCES", "EPERM"].includes(e.code))
      throw Error("Check the existing PlayBound entry in Rubylight. Use Advanced setup to keep it.");
  }
  // The service's library is administrator-owned. Keep the fixed helper
  // in the app package and pass a snapshot, never a writable script path.
  const script = applicationScript(entry, port);
  const payload = Buffer.from(script, "utf16le").toString("base64");
  try {
    await powershell(
      "$p=Start-Process -FilePath (Join-Path $PSHOME 'powershell.exe') -ArgumentList '-NoProfile','-NonInteractive','-EncodedCommand','" +
        payload +
        "' -Verb RunAs -Wait -PassThru;exit $p.ExitCode",
    );
  } catch {
    throw Error("Could not add PlayBound. Approve the Windows prompt or use Advanced setup for a custom profile.");
  }
  return entry.uuid;
}
module.exports = { appId, download, install, releases, applicationScript, addApplication };
