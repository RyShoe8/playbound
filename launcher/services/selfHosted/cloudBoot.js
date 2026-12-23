"use strict";
const { gzipSync } = require("node:zlib");
const { isIPv4 } = require("node:net");
const { bootstrap } = require("./remote");
const { packages } = require("./nativePackage");

function ubuntuBundle() {
  const script =
    bootstrap()
      .replace(
        "ReadOnlyPaths=/var/lib/playbound-connector",
        "ReadWritePaths=/var/lib/playbound-connector",
      )
      .replace(
        "ExecStart=/usr/local/bin/playbound-connector\n",
        "ExecStart=/usr/local/bin/playbound-connector cloud\n",
      ) + "\n";
  const digest = require("node:crypto")
    .createHash("sha256")
    .update(script)
    .digest("hex");
  const file = "orbit-" + digest + ".sh";
  return {
    script,
    digest,
    file,
    url: "https://playbound.club/hosting/agents/" + file,
  };
}
async function verifyUbuntuBundle(request = fetch) {
  const { script, url } = ubuntuBundle();
  const res = await request(url, {
    redirect: "error",
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok || !((await res.text()) === script))
    throw Error(
      "Ubuntu installer unavailable or changed. Update PlayBound before ordering. No machine was created.",
    );
}

// Confirm the service is still available before reserving a seat or
// ordering a VM. On the machine the bootstrap verifies digest and signer.
async function verifyWindowsBundle(release, request = fetch) {
  if (!require("./forge").valid(release) ||
      (release.profiles && !require("./forgeCatalog").matchesCatalog(release)))
    throw Error("Update PlayBound to get a matching signed Windows service. No machine was created.");
  try {
    const response = await request(release.url, {
      method: "HEAD", redirect: "error", signal: AbortSignal.timeout(12000),
    });
    const size = Number(response.headers.get("content-length"));
    if (response.status === 200 && Number.isSafeInteger(size) && size > 0 &&
        (!release.bytes || release.bytes === size) &&
        !response.headers.get("content-type")?.toLowerCase().includes("text/html")) return;
  } catch {
    // Keep provider error details out of the purchase dialog.
  }
  throw Error("The Windows service download is unavailable or incomplete. No machine was created.");
}

function cloudBoot(os, id, ip, release = {}, inline = false) {
  if (
    !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(
      id,
    ) ||
    !isIPv4(ip)
  )
    throw Error("Invalid deployment or tester address.");
  if (os === "ubuntu") {
    const { url, digest, script } = ubuntuBundle();
    const setup = inline
      ? "printf '%s' '" +
        gzipSync(script).toString("base64") +
        "' | base64 -d | gzip -d | bash -se"
      : [
          "file=$(mktemp)",
          "trap 'rm -f -- \"$file\"' EXIT",
          'curl -qfsS --proto =https --max-time 60 --retry 4 -o "$file" ' + url,
          'echo "' + digest + '  $file" | sha256sum -c -',
          'bash "$file"',
        ].join("\n");
    return [
      "#!/bin/bash",
      "set -euo pipefail",
      setup,
      "echo '" + id + "' >/etc/playbound-cloud-id",
      "systemctl enable --now playbound-connector.service",
      "",
    ].join("\n");
  }
  if (
    os !== "windows" ||
    !/^[a-f0-9]{64}$/i.test(release.digest || "") ||
    !/^[a-f0-9]{40}$/i.test(release.signer || "") ||
    !/^https:\/\/mirror\.playbound\.club\/[a-zA-Z0-9_/-]+\/PlayBoundPilot\.exe$/.test(
      release.url || "",
    )
  )
    throw Error("Windows deployment needs an approved signed host package.");
  // Keep Lightsail user data below 16 KiB as the signed catalog grows.
  const checked = ([file, url, hash]) => {
    if ([file,url,hash].some(value=>typeof value!=="string" || /['\r\n]/.test(value)) ||
        !/^[a-f0-9]{64}$/i.test(hash) || !url.startsWith("https://"))
      throw Error("Invalid server package.");
    return {file,url,hash};
  };
  const get = (pkg) => {
    const {file,url,hash}=checked(pkg);
    return ["Get-VerifiedPackage '" + file + "' '" + url + "' '" + hash + "'"];
  };
  const manifest = [
    ...require("./windowsServers").packages.map(([file,url,hash]) => checked(["game\\" + file,url,hash])),
    ...require("./windowsStrategy.json").map(p => checked(["game\\" + p.mod + ".zip", p.url, p.sha256])),
  ];
  const encoded = gzipSync(JSON.stringify(manifest),{level:9}).toString("base64");
  return [
    "<powershell>",
    "$ErrorActionPreference='Stop'",
    "if (![Environment]::Is64BitOperatingSystem -or ![Security.Principal.WindowsIdentity]::GetCurrent().IsSystem) {throw 'Windows x64 SYSTEM required'}",
    "$dir=Join-Path $env:ProgramFiles 'PlayBound Host Setup'",
    "New-Item -ItemType Directory -Path $dir -Force | Out-Null",
    "Set-Location $dir",
    "function Get-VerifiedPackage($file,$url,$digest) {",
    "  curl.exe -q -fsSL --proto '=https' --max-time 900 --retry 2 -o $file $url",
    "  if ($LASTEXITCODE -ne 0 -or (Get-FileHash -Algorithm SHA256 -LiteralPath $file).Hash -ne $digest) {throw 'Download verification failed'}",
    "}",
    ...get(["PlayBoundPilot.exe", release.url, release.digest]),
    "$sig=Get-AuthenticodeSignature -LiteralPath .\\PlayBoundPilot.exe",
    "if ($sig.Status -ne 'Valid' -or !$sig.TimeStamperCertificate -or $sig.SignerCertificate.Thumbprint -ne '" +
      release.signer +
      "') {throw 'Unexpected agent signature'}",
    "New-Item -ItemType Directory -Path game -Force | Out-Null",
    ...packages.flatMap((pkg) => [
      ...get(pkg),
      ...(pkg[4]
        ? ["New-Item -ItemType Directory -Path game\\ddnet -Force | Out-Null"]
        : []),
      "tar.exe -xf " +
        pkg[0] +
        " -C " +
        (pkg[4] ? "game\\ddnet" : "game") +
        " " +
        pkg[3]
          .map((arg) => (arg.includes(" ") ? "'" + arg + "'" : arg))
          .join(" "),
      "if ($LASTEXITCODE -ne 0) {throw 'Extraction failed'}",
    ]),
    // Decode package records only. The installer and each archive are still verified independently.
    "$bytes=[Convert]::FromBase64String('" + encoded + "')",
    "$stream=[IO.MemoryStream]::new($bytes)",
    "$reader=[IO.StreamReader]::new([IO.Compression.GZipStream]::new($stream,[IO.Compression.CompressionMode]::Decompress))",
    "try { $records=ConvertFrom-Json -InputObject ($reader.ReadToEnd()) } finally { $reader.Dispose() }",
    "foreach ($record in $records) { Get-VerifiedPackage $record.file $record.url $record.hash }",
    ".\\PlayBoundPilot.exe --install-cloud " + id,
    "if ($LASTEXITCODE -ne 0) {throw 'Service installation failed'}",
    "function Add-GameRule($name,$exe,$protocol,$port) {",
    "  $program=Join-Path $env:ProgramFiles ('PlayBound Native Pilot\\game\\'+$exe)",
    "  New-NetFirewallRule -Name ('PlayBound-'+$name) -DisplayName ('PlayBound '+$name) -Program $program -Direction Inbound -Action Allow -Protocol $protocol -LocalPort $port -RemoteAddress " + ip,
    "}",
    "Add-GameRule 'OpenArena-Pilot' 'omega.exe' UDP 27960",
    "Add-GameRule 'Teeworlds' 'teeworlds_srv.exe' UDP 8303",
    "Add-GameRule 'DDNet' 'ddnet\\DDNet-Server.exe' UDP 28460",
    ...require("./windowsStrategy.json").map(p =>
      "Add-GameRule '" + p.mod + "' 'strategy-" + p.mod + "\\OpenRA.Server.exe' TCP " + p.port,
    ),
    ...require("./windowsServers").rules.map(({slug,port,protocol,program}) =>
      "Add-GameRule '" + slug + "-" + protocol + "-" + port + "' '" + program + "' " +
      protocol.toUpperCase() + " " + port,
    ),
    "</powershell>",
  ].join("\r\n");
}
module.exports = { cloudBoot, ubuntuBundle, verifyUbuntuBundle, verifyWindowsBundle };
