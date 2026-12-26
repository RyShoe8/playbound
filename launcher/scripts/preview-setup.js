"use strict";

// Inert test fixture. Compile the actual assisted wizard and skin with an empty
// payload. Never invoke the install section, create shortcuts or launch an app.
const path = require("node:path");
const fs = require("node:fs");
const { execFileSync } = require("node:child_process");
const { NsisScriptGenerator } = require("app-builder-lib/out/targets/nsis/nsisScriptGenerator");
const launcher = path.join(__dirname,"..");
const dir = path.join(launcher,"nsis");
const out = path.join(dir,"bin","preview");
const template = path.join(launcher,"node_modules/app-builder-lib/templates/nsis");
const cache = process.env.NSIS_CACHE || path.join(process.env.LOCALAPPDATA,"electron-builder/Cache/nsis");
const opts = { windowsHide: true, stdio: "inherit" };
execFileSync(process.execPath,[path.join(__dirname,"build-setup-ui.js"),"--preview"], opts);
const headers = new NsisScriptGenerator();
headers.addIncludeDir(template);
headers.addIncludeDir(path.join(template,"include"));
headers.addPluginDir("x86-unicode",path.join(cache,"nsis-resources-3.4.1/plugins/x86-unicode"));
headers.include("StdUtils.nsh");
headers.flags(["updated","allusers","currentuser","force-run","no-desktop-shortcut","keep-shortcuts"]);
headers.include(path.join(dir,"installer.nsh"));
const script = `Unicode true
RequestExecutionLevel user
OutFile "Preview.exe"
!define PB_PREVIEW
!define PRODUCT_NAME "PlayBound"
!define PRODUCT_FILENAME PlayBound
!define APP_FILENAME PlayBound
!define VERSION "${require("../package.json").version}"
!define APP_GUID "PBSetupPreview"
!define UNINSTALL_APP_KEY PBSetupPreview
!define INSTALL_MODE_PER_ALL_USERS_REQUIRED
!define MULTIUSER_INSTALLMODE_ALLOW_ELEVATION
${headers.build()}
!include common.nsh
!include MUI2.nsh
!include "${path.join(template,'multiUser.nsh')}"
!include assistedInstaller.nsh
!insertmacro MUI_LANGUAGE "English"
!insertmacro customHeader
${["chooseInstallationOptions","whoShouldThisApplicationBeInstalledFor","selectUserMode","forAll","onlyForMe","loginWithAdminAccount","perUserInstallExists","reinstallUpgrade","perUserInstall","freshInstallForCurrent","perMachineInstallExists","perMachineInstall","freshInstallForAll"].map(k=>'LangString '+k+' 1033 "'+k+'"').join("\n")}
Function .onInit
  StrCpy $installMode CurrentUser
  StrCpy $hasPerUserInstallation "0"
  StrCpy $hasPerMachineInstallation "0"
FunctionEnd
Section
  DetailPrint "Preparing PlayBound..."
  Sleep 300
  DetailPrint "Copying launcher files..."
  Sleep 700
  DetailPrint "Done"
SectionEnd
`;
fs.writeFileSync(path.join(out,"preview.nsi"),"\uFEFF"+script);
execFileSync(path.join(cache,"nsis-3.0.4.1/makensis.exe"),["/V2","preview.nsi"],{...opts,cwd:out});
if (process.argv.includes("--render")) {
  const start = Date.now();
  execFileSync(path.join(out,"Preview.exe"),[],{...opts,cwd:out,timeout:15000});
  for(const name of ["welcome","scope","copy","finish"]) {
    const file = path.join(out,name+".png");
    if(fs.statSync(file).mtimeMs < start-1000) throw new Error("Missing setup rendering: "+name);
    console.log(file);
  }
}
