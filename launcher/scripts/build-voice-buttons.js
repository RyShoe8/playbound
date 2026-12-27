"use strict";
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const root = path.resolve(__dirname, "..");
const compiler = path.join(process.env.SystemRoot, "Microsoft.NET", "Framework64", "v4.0.30319", "csc.exe");
execFileSync(
  compiler,
  [
    "/nologo",
    "/optimize+",
    "/target:exe",
    "/out:" + path.join(root, "resources/scripts/PlayBound.VoiceButtons.exe"),
    path.join(root, "integrations/voice/VoiceButtons.cs"),
  ],
  { stdio: "inherit", windowsHide: true },
);
