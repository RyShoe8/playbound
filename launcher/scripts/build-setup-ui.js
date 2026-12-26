"use strict";

// electron-builder's NSIS stub is x86 Unicode even when the app is x64.
// Compile before packaging and signing. No .NET runtime or VC redist on client PCs.
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const vswhere = path.join(process.env["ProgramFiles(x86)"], "Microsoft Visual Studio", "Installer", "vswhere.exe");
const vs = execFileSync(vswhere, ["-latest", "-products", "*", "-requires",
  "Microsoft.VisualStudio.Component.VC.Tools.x86.x64", "-property", "installationPath"], { encoding: "utf8" }).trim();
if (!vs) throw new Error("Windows setup needs Visual Studio Build Tools with Desktop development with C++.");
const vc = path.join(vs, "VC", "Auxiliary", "Build", "vcvars32.bat");
const out = path.join(__dirname, "../nsis/bin", process.argv.includes("--preview") ? "preview" : "");
fs.mkdirSync(out, { recursive: true });
const source = path.relative(out, path.join(__dirname, "../nsis/PBSetup.cpp"));
const flags = process.argv.includes("--preview") ? "/DPB_PREVIEW" : "";
const command = 'call "' + vc + '" && cl /nologo /std:c++17 /utf-8 /W4 /O2 /MT /LD /EHsc /guard:cf /DUNICODE /D_UNICODE ' +
  flags + ' ' + source + ' /link /OUT:PBSetup.dll /DYNAMICBASE /NXCOMPAT /guard:cf user32.lib gdi32.lib comctl32.lib gdiplus.lib';
execFileSync("cmd.exe", ["/d", "/s", "/c", '"' + command + '"'], {
  cwd: out, windowsVerbatimArguments: true, stdio: "inherit", windowsHide: true,
});
