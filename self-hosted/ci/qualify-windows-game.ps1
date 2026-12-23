#Requires -Version 7.0
# No service installation, downloads, automatic trust of a new package, or release changes.
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Game,
    [string]$Source,
    [ValidateSet('Inspect','Measure','Qualify')][string]$Mode = 'Inspect',
    [ValidatePattern('^[a-fA-F0-9]{64}$')][string]$ReviewedHash
)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $false
$trials = Get-Content -Raw -LiteralPath "$PSScriptRoot/../../platform/src/lib/selfHosted/windowsTrials.json" | ConvertFrom-Json -AsHashtable
if (!$trials.Contains($Game)) { throw "Unknown Windows trial. Choose $($trials.Keys -join ', ')." }
$trial = $trials[$Game]
if (!$trial.mod) {
    if ($Mode -ne 'Inspect') { throw $trial.check }
    Write-Output $trial.check
    return
}
if (!$IsWindows) { throw 'Use a Windows x64 test host.' }
if (!$Source) { throw "Select the game installation folder. $($trial.check)" }
$folder = Get-Item -LiteralPath $Source
if (!$folder.PSIsContainer -or $folder.PSProvider.Name -ne 'FileSystem' -or $folder.LinkType) {
    throw 'Use a local game folder, not a link.'
}
foreach ($name in $trial.files) {
    $item = Get-Item -LiteralPath (Join-Path $folder.FullName $name) -ErrorAction SilentlyContinue
    if (!$item -or $item.PSIsContainer -or !$item.Length -or $item.LinkType) { throw "Missing or invalid $name. $($trial.check)" }
}
if ($trial.mod -eq 'arma3' -and !(Get-ChildItem -LiteralPath "$($folder.FullName)/keys" -File -Filter '*.bikey' -ErrorAction SilentlyContinue)) {
    throw 'Include the Arma 3 public addon keys.'
}
if ($Mode -eq 'Inspect') {
    Write-Output "Found $Game candidate files. $($trial.check)"
    return
}
if ([Security.Principal.WindowsPrincipal]::new([Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    throw 'Use a non-elevated Windows test account.'
}
if ($Mode -eq 'Qualify') {
    if ($trial.property -and !$ReviewedHash) { throw 'Measure the package and independently review it before supplying its SHA-256.' }
    if ($trial.memoryGiB -and (Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory * 1KB -lt $trial.memoryGiB * 1GB) {
        throw "Use a host with at least $($trial.memoryGiB) GiB free memory and additional headroom."
    }
}
if ($ReviewedHash -and (!$trial.property -or $Mode -ne 'Qualify')) {
    throw 'A digest override is only available for unpinned trial builds in Qualify mode.'
}
$sdk = (Get-Command dotnet.exe).Source
$parent = (Resolve-Path -LiteralPath $env:TEMP).Path
$name = 'ForgeTrial-' + [guid]::NewGuid().ToString('N')
$work = (New-Item -ItemType Directory -Path (Join-Path $parent $name)).FullName
try {
    $properties = @()
    if ($ReviewedHash) { $properties += "-p:$($trial.property)=$ReviewedHash" }
    & $sdk build "$PSScriptRoot/../windows/PlayBoundPilot.csproj" -c Debug --artifacts-path $work -p:UseSharedCompilation=false --nologo -v:q @properties
    if ($LASTEXITCODE) { throw 'Trial build failed.' }
    $pilot = Join-Path $work 'bin/PlayBoundPilot/debug_win-x64/PlayBoundPilot.exe'
    & $pilot --check-windows-trials
    if ($LASTEXITCODE) { throw 'Configuration checks failed.' }
    $lines = @(& $pilot --prepare-game $Game $folder.FullName 2>&1)
    $code = $LASTEXITCODE
    if (!$lines -or $lines[0] -cnotmatch "^$($trial.mod) ([A-F0-9]{64})$") {
        throw "Import failed for $Game. $lines"
    }
    $digest = $Matches[1]
    if ($Mode -eq 'Measure') {
        if ($code -ne 0 -and !($code -eq 1 -and "$lines".Contains('does not match the reviewed server files'))) { throw "Measurement failed. $lines" }
        Write-Output "$Game SHA-256 $digest. Measured only. No game executed."
        return
    }
    if ($code -or ($ReviewedHash -and $digest -ne $ReviewedHash)) { throw "Unapproved $Game package. $lines" }
    & $pilot --qualify-game $Game
    if ($LASTEXITCODE) { throw "Lifecycle check failed for $Game ($LASTEXITCODE)." }
    Write-Output "$Game SHA-256 $digest passed locally. Release status unchanged."
} finally {
    $owned = Get-Item -LiteralPath $work
    if ($owned.Parent.FullName -ne $parent -or $owned.Name -ne $name -or $owned.LinkType) { throw 'Unexpected trial path.' }
    Remove-Item -LiteralPath $owned.FullName -Recurse -Force
}
