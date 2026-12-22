# Stage the actual launcher download without installing a service or requesting elevation.
param([Parameter(Mandatory)][string]$Root)
$ErrorActionPreference = 'Stop'
if (Test-Path -LiteralPath (Join-Path $Root 'pilot')) { throw 'Use an empty staging directory' }
Push-Location "$PSScriptRoot\..\.."
try {
    $pin = Get-Content -Raw launcher/services/selfHosted/forgeRelease.json | ConvertFrom-Json
    node -e "const f=require('./launcher/services/selfHosted/forge'); require('node:assert/strict').ok(require('./launcher/services/selfHosted/forgeCatalog').matchesCatalog(f.release)); f.prepareHost(f.release, process.argv[1], console.log).catch(e=>{console.error(e.message);process.exitCode=1})" $Root
    if ($LASTEXITCODE) { throw 'Signed download or catalog verification failed' }
    $exe = Join-Path $Root 'pilot\PlayBoundPilot.exe'
    $sig = Get-AuthenticodeSignature -LiteralPath $exe
    if ($sig.Status -ne 'Valid' -or $sig.SignerCertificate.Thumbprint -ne $pin.signer -or
        (Get-FileHash -LiteralPath $exe -Algorithm SHA256).Hash -ne $pin.digest) {
        throw 'Forge publisher, signature or digest mismatch'
    }
    $metadata = & $exe --describe-forge
    if ($LASTEXITCODE) { throw 'Could not inspect Windows service' }
    $metadata | node -e "const data=JSON.parse(require('node:fs').readFileSync(0,'utf8').replace(/^\uFEFF/,'')); require('node:assert/strict').ok(require('./launcher/services/selfHosted/forgeCatalog').matchesCatalog(data))"
    if ($LASTEXITCODE) { throw 'Service does not match the launcher catalog' }
} finally { Pop-Location }
