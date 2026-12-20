# Used before transferring a signed build to a disposable Windows VM.
# Never signs a binary or changes trust on the test machine.
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Agent,
    [string]$ExpectedSigner = $env:WINDOWS_CERT_SHA1,
    [switch]$CheckRunning
)
$ErrorActionPreference = 'Stop'
$binary = Get-Item -LiteralPath $Agent
if ($binary.Name -ne 'PlayBoundPilot.exe' -or $binary.Attributes.HasFlag([IO.FileAttributes]::ReparsePoint)) {
    throw 'Expected a regular PlayBoundPilot.exe.'
}
$signature = Get-AuthenticodeSignature -LiteralPath $binary.FullName
if ($signature.Status -ne 'Valid' -or !$signature.TimeStamperCertificate) {
    throw "A trusted, timestamped Windows host signature is required. Status $($signature.Status)"
}
$thumb = ($ExpectedSigner -replace '[\s\u200e\u200f]', '')
if ($thumb -notmatch '^[0-9a-f]{40}$' -or $signature.SignerCertificate.Thumbprint -ne $thumb) {
    throw 'The expected signing certificate is missing or does not match.'
}
$digest = (Get-FileHash -LiteralPath $binary.FullName -Algorithm SHA256).Hash
if ($CheckRunning) {
    $installed = Join-Path $env:ProgramFiles 'PlayBound Native Pilot\PlayBoundPilot.exe'
    if ((Get-FileHash -LiteralPath $installed).Hash -ne $digest) {
        throw 'The installed agent differs from the release candidate.'
    }
    $service = Get-CimInstance Win32_Service -Filter "Name='PlayBoundNativePilot'"
    if ($service.State -ne 'Running' -or $service.StartMode -ne 'Auto' -or
        $service.StartName -ne 'NT SERVICE\PlayBoundNativePilot' -or
        !$service.PathName.StartsWith(('"' + $installed + '" --service '),[StringComparison]::OrdinalIgnoreCase)) {
        throw 'Service identity, path, or startup mode is incorrect.'
    }
    $room = @(Get-CimInstance Win32_Process -Filter "Name='omega.exe' AND ParentProcessId=$($service.ProcessId)")
    if ($room.Count -ne 1) { throw 'Expected exactly one OpenArena process.' }
    $ports = @(Get-NetUDPEndpoint -OwningProcess $room[0].ProcessId)
    if ($ports.Count -ne 1 -or $ports[0].LocalAddress -ne '127.0.0.1' -or $ports[0].LocalPort -ne 27969) {
        throw 'The test room is not restricted to the private test endpoint.'
    }
    $udp = New-Object Net.Sockets.UdpClient
    try {
        $udp.Client.ReceiveTimeout = 2500
        $udp.Connect('127.0.0.1',27969)
        [byte[]]$query = @(255,255,255,255) + [Text.Encoding]::ASCII.GetBytes("getstatus" + [char]10)
        [void]$udp.Send($query,$query.Length)
        $endpoint = New-Object Net.IPEndPoint ([Net.IPAddress]::Any),0
        $reply = [Text.Encoding]::ASCII.GetString($udp.Receive([ref]$endpoint))
        if ($reply -notmatch 'statusResponse' -or $reply -notmatch '\\mapname\\(oa_dm[1-7])\\') {
            throw 'The game did not return a supported map.'
        }
        Write-Output "Verified local OpenArena on $($Matches[1])"
    } finally { $udp.Dispose() }
}
Write-Output "Verified Windows pilot SHA256 $digest"
