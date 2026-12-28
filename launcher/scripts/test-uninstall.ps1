# Exercise the NSIS removal hook against a locked text fixture, never a real installation.
param([string]$Compiler = "$env:LOCALAPPDATA\electron-builder\Cache\nsis\nsis-3.0.4.1\makensis.exe")
$ErrorActionPreference = 'Stop'
$root = Join-Path ([IO.Path]::GetTempPath()) ("pb-remove-" + [guid]::NewGuid().ToString('N'))
$fixture = Join-Path $root 'MockLauncher.exe'
$probe = Join-Path $root 'check.exe'
$marker = Join-Path $root 'continued.txt'
$script = Join-Path $root 'check.nsi'
$include = (Resolve-Path -LiteralPath "$PSScriptRoot\..\nsis\installer.nsh").Path
$templates = (Resolve-Path -LiteralPath "$PSScriptRoot\..\node_modules\app-builder-lib\templates\nsis\include").Path
$null = New-Item -ItemType Directory -Path $root
try {
    $source = @'
Unicode true
RequestExecutionLevel user
SilentInstall silent
Name "PlayBound removal test"
OutFile "check.exe"
!include LogicLib.nsh
!define BUILD_UNINSTALLER
!define APP_EXECUTABLE_FILENAME "MockLauncher.exe"
!define INSTALL_REGISTRY_KEY "Software\PlayBoundRemovalProbe"
!define isUpdated '0 == 1'
Var installMode
!addincludedir "__TEMPLATES__"
!include "__INCLUDE__"
!macro _CHECK_APP_RUNNING
  IfFileExists "$INSTDIR\.pb-removing" +2
    Abort "Missing removal marker"
!macroend
Section
  StrCpy $INSTDIR "$EXEDIR"
  !insertmacro customCheckAppRunning
  !insertmacro pbRemoveLauncher
  FileOpen $1 "$EXEDIR\continued.txt" w
  FileClose $1
SectionEnd
; Compile the full hooks for syntax checks only. No uninstaller is written.
Section "Uninstall"
  !insertmacro customRemoveFiles
  !insertmacro customUnInstall
SectionEnd
Function un.atomicRMDir
FunctionEnd
Function un.restoreFiles
FunctionEnd
'@
    Set-Content -LiteralPath $script -Value $source.Replace('__INCLUDE__', $include).Replace('__TEMPLATES__', $templates) -Encoding utf8
    Set-Content -LiteralPath $fixture -Value 'simulated launcher'
    & $Compiler /V2 $script
    if ($LASTEXITCODE -ne 0) { throw 'NSIS hook compilation failed' }
    $lock = [IO.File]::Open($fixture, 'Open', 'Read', 'None')
    try {
        $attempt = Start-Process -FilePath $probe -WindowStyle Hidden -Wait -PassThru
        if ($attempt.ExitCode -eq 0 -or (Test-Path -LiteralPath $marker) -or !(Test-Path -LiteralPath $fixture)) {
            throw 'Removal continued after a locked executable'
        }
    } finally { $lock.Dispose() }
    if (Test-Path -LiteralPath (Join-Path $root '.pb-removing')) { throw 'Stale removal marker' }
    foreach ($state in 'unlocked', 'already missing') {
        $attempt = Start-Process -FilePath $probe -WindowStyle Hidden -Wait -PassThru
        if ($attempt.ExitCode -ne 0 -or !(Test-Path -LiteralPath $marker) -or (Test-Path -LiteralPath $fixture)) {
            throw "Removal failed with $state executable"
        }
        Remove-Item -LiteralPath $marker
    }
    Write-Output 'Removal stopped on lock, retried successfully and allowed an already absent executable.'
} finally {
    foreach ($file in $script, $probe, $fixture, $marker, $root) {
        if (Test-Path -LiteralPath $file) { Remove-Item -LiteralPath $file }
    }
}
