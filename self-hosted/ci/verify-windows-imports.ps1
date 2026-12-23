#Requires -Version 7.0
# Offline after .NET 10 restore. Only inert test files are packaged. No service or game is installed.
$ErrorActionPreference='Stop'
$PSNativeCommandUseErrorActionPreference=$false
if (([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    throw 'Run as a standard Windows user.'
}
$dotnet=(Get-Command dotnet.exe -ErrorAction Stop).Source
$target=(Resolve-Path -LiteralPath "$PSScriptRoot\..\windows\PlayBoundPilot.csproj").Path
$parent=(Resolve-Path -LiteralPath $env:TEMP).Path
$name='PlayBound-ImportCheck-'+[Guid]::NewGuid().ToString('N')
$qa=(New-Item -Path (Join-Path $parent $name) -ItemType Directory).FullName
try {
    & $dotnet build $target -c Debug --artifacts-path "$qa\build" -p:UseSharedCompilation=false --nologo -v:q
    if($LASTEXITCODE){throw 'Debug build failed'}
    & "$qa\build\bin\PlayBoundPilot\debug_win-x64\PlayBoundPilot.exe" --check-windows-trials
    if($LASTEXITCODE){throw 'Configuration checks failed'}
    $root="$qa\fixture"
    $debug="$qa\build\bin\PlayBoundPilot\debug_win-x64\PlayBoundPilot.exe"
    $sets = @{
      'arma-3'=@('arma3server_x64.exe','addons/missions_f.pbo','dta/bin.pbo','steam_api64.dll','battleye/beserver_x64.dll','keys/testing.bikey')
      'factorio'=@('bin/x64/factorio.exe','data/core/info.json','data/base/info.json','data/server-settings.example.json')
      'counter-strike-2'=@('game/bin/win64/cs2.exe','game/csgo/bin/win64/server.dll','game/csgo/gameinfo.gi','game/csgo/pak01_dir.vpk','game/csgo/maps/de_dust2.vpk')
    }
    $mods = @{'arma-3'='arma3';'factorio'='factorio';'counter-strike-2'='cs2'}
    $hashes=@{}
    foreach($game in $sets.Keys){
     $source="$root\$game"
     foreach($file in ($sets[$game]+@('server.cfg','game/csgo/cfg/server.cfg','cfg/secret.txt','data/player-data.json','mods/foreign.zip'))){
       $item="$source\$file"
       [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($item))
       [IO.File]::WriteAllText($item,"fixture - do not execute")
     }
     $lines=& $debug --prepare-game $game $source 2>&1
     if($LASTEXITCODE -ne 1 -or $lines[0] -notmatch '^[a-z0-9]+ ([A-F0-9]{64})$'){throw "Unreviewed package check failed for $game $lines"}
     $hashes[$game]=$Matches[1]
    }

    & $dotnet build $target -c Debug --artifacts-path "$qa\pinned" "-p:ReviewFactorio=$($hashes['factorio'])" "-p:ReviewArma3=$($hashes['arma-3'])" "-p:ReviewCS2=$($hashes['counter-strike-2'])" -p:UseSharedCompilation=false --nologo -v:q
    if($LASTEXITCODE -ne 0){throw "fixture compile"}
    $bin="$qa\pinned\bin\PlayBoundPilot\debug_win-x64"
    foreach($game in $sets.Keys){
     $source="$root\$game"
     $archive="$bin\game\$($mods[$game]).zip"
     & "$bin\PlayBoundPilot.exe" --prepare-game $game $source
     if($LASTEXITCODE -ne 0){throw "Fixture rejected for $game"}
     $zip=[IO.Compression.ZipFile]::OpenRead($archive)
     try {
      if(Compare-Object -ReferenceObject $sets[$game] -DifferenceObject $zip.Entries.FullName){throw "Unexpected file in $game"}
     } finally {$zip.Dispose()}
     [IO.File]::AppendAllText("$source\$($sets[$game][0])","modified")
     $null=& "$bin\PlayBoundPilot.exe" --prepare-game $game $source 2>&1
     if($LASTEXITCODE -ne 1 -or (Get-FileHash -LiteralPath $archive).Hash -ne $hashes[$game]){throw "Bad replacement of $game"}
     Write-Output "$game passed clean import, private file exclusion, changed file rejection and retained original"
    }
} finally {
    $owned=Get-Item -LiteralPath $qa
    if ($owned.Parent.FullName -ne $parent -or $owned.Name -ne $name -or $owned.LinkType) {
        throw 'Unexpected import check path'
    }
    Remove-Item -LiteralPath $owned.FullName -Recurse -Force
}
