"use strict";
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const launcher = path.join(__dirname, "..");
const compiler = path.join(process.env.SystemRoot, "Microsoft.NET", "Framework64", "v4.0.30319", "csc.exe");
execFileSync(compiler, ["/nologo", "/optimize+", "/target:exe", "/reference:System.Web.Extensions.dll",
  "/out:" + path.join(launcher, "resources/scripts/PlayBound.GalaxyLibrary.exe"),
  path.join(launcher, "integrations/galaxy/GalaxyLibrary.cs")], {stdio:"inherit",windowsHide:true});
