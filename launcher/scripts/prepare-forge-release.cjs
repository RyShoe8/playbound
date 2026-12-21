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
fs.writeFileSync(
  path.join(__dirname, "../services/selfHosted/forgeRelease.json"),
  JSON.stringify(pin, null, 2) + "\n",
);
