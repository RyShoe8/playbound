$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:PB_RUNNER_ENVIRONMENT -ne 'github-hosted') { throw 'Disposable GitHub-hosted runner required.' }
$root = 'D:\PlayBound\SelfHosted\NativeTest'
if ((Test-Path $root) -or (Get-Service PlayBoundNativePilot -ErrorAction SilentlyContinue)) { throw 'Clean VM required.' }
$sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
dotnet publish self-hosted/windows/PlayBoundPilot.csproj -c Release -o "$root\pilot"
if ($LASTEXITCODE) { throw 'Publish failed' }
Copy-Item -LiteralPath "$root\pilot" -Destination "$root\recovery" -Recurse
node -e "require('./launcher/services/selfHosted/nativePackage').prepare('D:/PlayBound/SelfHosted/NativeTest',console.log)"
if ($LASTEXITCODE) { throw 'Package verification failed' }
$installOperation = if ($env:PB_ALL_ROOMS -eq 'true') { '--install-forge' } else { '--install' }
& "$root\pilot\PlayBoundPilot.exe" $installOperation $sid
if ($LASTEXITCODE) { throw "Install failed $LASTEXITCODE" }
function Invoke-PilotTestCommand([string]$Action,[string]$Expected) {
    node -e "require('./launcher/services/selfHosted/native').command({action:process.argv[1]}).then(s=>require('node:assert/strict').equal(s.rooms[0].state,process.argv[2]))" $Action $Expected
    if ($LASTEXITCODE) { throw "Failed $Action" }
}
Invoke-PilotTestCommand start online
$env:PLAYBOUND_NATIVE_LIVE = '1'
$env:PLAYBOUND_RECOVERY_TEST = '1'
node --test --test-concurrency=1 launcher/services/selfHosted/native.test.js self-hosted/windows/recovery.test.cjs
if ($LASTEXITCODE) { throw 'Native integration tests failed' }
& "$root\pilot\PlayBoundPilot.exe" --repair $sid
if ($LASTEXITCODE) { throw 'Repair failed' }
Invoke-PilotTestCommand status online
Invoke-PilotTestCommand stop stopped
$roomExit = 0
if ($env:PB_ALL_ROOMS -eq 'true') {
    node self-hosted/ci/rooms.cjs
    $roomExit = $LASTEXITCODE
}
& "$root\pilot\PlayBoundPilot.exe" --remove $sid
if ($LASTEXITCODE) { throw 'Uninstall failed' }
if (Get-Service PlayBoundNativePilot -ErrorAction SilentlyContinue) { throw 'Service still present' }
if (!(Test-Path "$env:ProgramFiles\PlayBound Native Pilot\state")) { throw 'State not retained' }
if ($roomExit) { throw 'One or more Windows room checks failed. See job summary.' }
