"use strict";

// powershell.exe uses .NET Framework. A parent running pwsh can leave
// a .NET-only Archive module first in PSModulePath. Use the matching
// Windows module and stop before a later command hides extraction errors.
const script = [
  "param([Parameter(Mandatory=$true)][string]$Zip,[Parameter(Mandatory=$true)][string]$Dest)",
  "$ErrorActionPreference = 'Stop'",
  "$ProgressPreference = 'SilentlyContinue'",
  "Import-Module (Join-Path $PSHOME 'Modules\\Microsoft.PowerShell.Archive\\Microsoft.PowerShell.Archive.psd1')",
  "Expand-Archive -LiteralPath $Zip -DestinationPath $Dest -Force",
  "Get-ChildItem -LiteralPath $Dest -Recurse -Force -ErrorAction SilentlyContinue | Unblock-File -ErrorAction SilentlyContinue",
  "",
].join("\r\n");

module.exports = { script };
