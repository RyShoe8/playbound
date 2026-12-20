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
  const get = ([file, url, hash]) => [
    "curl.exe -q -fsSL --proto '=https' --max-time 900 --retry 2 -o '" +
      file +
      "' '" +
      url +
      "'",
    "if ($LASTEXITCODE -ne 0 -or (Get-FileHash -LiteralPath '" +
      file +
      "').Hash -ne '" +
      hash +
      "') {throw 'Download verification failed'}",
  ];
  return [
    "<powershell>",
    "$ErrorActionPreference='Stop'",
    "if (![Environment]::Is64BitOperatingSystem -or ![Security.Principal.WindowsIdentity]::GetCurrent().IsSystem) {throw 'Windows x64 SYSTEM required'}",
    "$dir=Join-Path $env:ProgramFiles 'PlayBound Host Setup'",
    "New-Item -ItemType Directory -Path $dir -Force | Out-Null",
    "Set-Location $dir",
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
    ...require("./windowsStrategy.json").flatMap((p) =>
      get(["game\\" + p.mod + ".zip", p.url, p.sha256]),
    ),
    ".\\PlayBoundPilot.exe --install-cloud " + id,
    "if ($LASTEXITCODE -ne 0) {throw 'Service installation failed'}",
    "New-NetFirewallRule -Name 'PlayBound-OpenArena-Pilot' -DisplayName 'PlayBound OpenArena pilot' -Program (Join-Path $env:ProgramFiles 'PlayBound Native Pilot\\game\\omega.exe') -Direction Inbound -Action Allow -Protocol UDP -LocalPort 27960 -RemoteAddress " +
      ip,
    "New-NetFirewallRule -Name 'PlayBound-Teeworlds' -DisplayName 'PlayBound Teeworlds' -Program (Join-Path $env:ProgramFiles 'PlayBound Native Pilot\\game\\teeworlds_srv.exe') -Direction Inbound -Action Allow -Protocol UDP -LocalPort 8303 -RemoteAddress " +
      ip,
    "New-NetFirewallRule -Name 'PlayBound-DDNet' -DisplayName 'PlayBound DDNet' -Program (Join-Path $env:ProgramFiles 'PlayBound Native Pilot\\game\\ddnet\\DDNet-Server.exe') -Direction Inbound -Action Allow -Protocol UDP -LocalPort 28460 -RemoteAddress " +
      ip,
    ...require("./windowsStrategy.json").map(
      (p) =>
        "New-NetFirewallRule -Name 'PlayBound-" +
        p.mod +
        "' -DisplayName 'PlayBound " +
        p.mod +
        "' -Program (Join-Path $env:ProgramFiles 'PlayBound Native Pilot\\game\\strategy-" +
        p.mod +
        "\\OpenRA.Server.exe') -Direction Inbound -Action Allow -Protocol TCP -LocalPort " +
        p.port +
        " -RemoteAddress " +
        ip,
    ),
    "</powershell>",
  ].join("\r\n");
}
module.exports = { cloudBoot, ubuntuBundle, verifyUbuntuBundle };
