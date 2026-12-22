"use strict";
// Run against an already signed host. This never builds, signs or uploads.
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { valid } = require("../services/selfHosted/forge");
const [file, url, expectedSigner] = process.argv.slice(2);
if (
  !file ||
  !url ||
  !expectedSigner ||
  path.basename(file) !== "PlayBoundPilot.exe"
)
  throw Error(
    "Supply PlayBoundPilot.exe, its mirror URL and expected signing thumbprint.",
  );
const check = [
  "$ErrorActionPreference='Stop'",
  "$sig=Get-AuthenticodeSignature -LiteralPath $env:PB_FORGE_FILE",
  "if($sig.Status -ne 'Valid'){throw 'Unsigned or invalid service'}",
  "@{signer=$sig.SignerCertificate.Thumbprint; digest=(Get-FileHash -LiteralPath $env:PB_FORGE_FILE).Hash} | ConvertTo-Json -Compress",
].join(";");
const result = JSON.parse(
  execFileSync(
    path.join(
      process.env.SystemRoot,
      "System32",
      "WindowsPowerShell",
      "v1.0",
      "powershell.exe",
    ),
    ["-NoProfile", "-NonInteractive", "-Command", check],
    {
      env: { ...process.env, PSModulePath: path.join(process.env.SystemRoot, "System32", "WindowsPowerShell", "v1.0", "Modules"), PB_FORGE_FILE: path.resolve(file) },
      windowsHide: true,
      encoding: "utf8",
    },
  ),
);
const pin = { url, signer: result.signer, digest: result.digest.toLowerCase() };
if (!valid(pin) || expectedSigner.toUpperCase() !== pin.signer.toUpperCase())
  throw Error("Unexpected service publisher or release URL.");
// Query only the already verified, expected publisher's service. A stale
// binary must never be pinned alongside a newer launcher catalog.
const metadata = JSON.parse(execFileSync(path.resolve(file), ["--describe-forge"], {
  windowsHide: true, encoding: "utf8", timeout: 30000,
}));
const { matchesCatalog, catalog } = require("../services/selfHosted/forgeCatalog");
if (!matchesCatalog(metadata))
  throw Error("This signed service does not match the Windows hosting catalog.");
Object.assign(pin, catalog(), { upgradeForge: true });
if (metadata.ownerProfiles?.length) {
  const games = require("../services/selfHosted/gamePorts").catalog;
  if (!Array.isArray(metadata.ownerProfiles) || metadata.ownerProfiles.some(id => !games[id]?.ownerFolder))
    throw Error("Unknown owner game in the signed service.");
  pin.ownerProfiles = metadata.ownerProfiles;
}
fs.writeFileSync(
  path.join(__dirname, "../services/selfHosted/forgeRelease.json"),
  JSON.stringify(pin, null, 2) + "\n",
);
