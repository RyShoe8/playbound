# Only the standard service profile is supported. Leave custom locations,
# existing commands, access rights and credential files alone.
$ErrorActionPreference = 'Stop'
$root = Join-Path ([Environment]::GetFolderPath('CommonApplicationData')) 'Butterpollo'
$folder = Join-Path $root 'config'
$file = Join-Path $folder 'apps.json'
$config = Join-Path $folder 'sunshine.conf'
foreach ($item in @($root,$folder,$file,$config)) {
    if ([IO.File]::Exists($item) -or [IO.Directory]::Exists($item)) {
        if ([IO.File]::GetAttributes($item) -band [IO.FileAttributes]::ReparsePoint) {throw 'Custom profile'}
    }
}
if (![IO.Directory]::Exists($folder)) {throw 'Missing service profile'}
$port = 47989
if ([IO.File]::Exists($config)) {
    foreach ($line in [IO.File]::ReadAllLines($config)) {
        if ($line -match '^\s*file_apps\s*=\s*\S') {throw 'Custom library'}
        if ($line -match '^\s*port\s*=\s*(\d+)') {$port = [int]$Matches[1]}
    }
}
if ($port -ne $request.port) {throw 'Different service profile'}
$utf8 = [Text.UTF8Encoding]::new($false,$true)
$before = $null
$data = '{"apps":[]}'
if ([IO.File]::Exists($file)) {
    $before = [IO.File]::ReadAllText($file,$utf8)
    $data = $before
}
$library = ConvertFrom-Json -InputObject $data
if ($library.apps -isnot [array]) {throw 'Unexpected library'}
foreach ($game in $library.apps) {
    if ($game.name -eq 'PlayBound' -or $game.uuid -eq $request.entry.uuid) {
        if ($game.name -ceq 'PlayBound' -and $game.uuid -ceq $request.entry.uuid -and $game.cmd -ceq $request.entry.cmd) {exit 0}
        throw 'Existing entry'
    }
}
# Insert a single object without reserializing unrelated settings or
# changing numeric IDs, formatting or unknown metadata.
$match = [regex]::Matches($data,'"apps"\s*:\s*\[')
if ($match.Count -ne 1) {throw 'Ambiguous library'}
$entry = ConvertTo-Json -InputObject $request.entry -Compress
if ($library.apps.Length -gt 0) {$entry += ','}
$updated = $data.Insert($match[0].Index + $match[0].Length,$entry)
$check = ConvertFrom-Json -InputObject $updated
if ($check.apps.Length -ne ($library.apps.Length+1) -or $check.apps[0].uuid -ne $request.entry.uuid) {throw 'Invalid library'}
$temp = Join-Path $folder ([Guid]::NewGuid().ToString()+'.tmp')
$stream = [IO.File]::Open($temp,'CreateNew','Write','None')
try {
    try {
        $bytes = $utf8.GetBytes($updated)
        $stream.Write($bytes,0,$bytes.Length)
        $stream.Flush($true)
    } finally {$stream.Dispose()}
    if ($null -eq $before) {
        [IO.File]::Move($temp,$file)
    } else {
        if (![string]::Equals([IO.File]::ReadAllText($file,$utf8),$before)) {throw 'Library changed'}
        [IO.File]::Replace($temp,$file,$temp+'.bak')
    }
} finally {if ([IO.File]::Exists($temp)) {[IO.File]::Delete($temp)}}
