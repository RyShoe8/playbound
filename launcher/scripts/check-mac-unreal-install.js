"use strict";
// Native acceptance test. Downloads upstream artifacts; does not publish them.
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const { executeWithInput: run } = require("../services/nativeSetup");
const { install } = require("../services/macUnrealAssets");
async function main() {
  if (process.platform !== "darwin") throw new Error("A native macOS runner is required");
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "PlayBound Mac install "));
  const staging = path.join(root, "staging"), dmg = path.join(root, "game.dmg");
  const spec = {
    appName: "UnrealTournament.app", binaryName: "UnrealTournament",
    appSha256: "4c436702bddc82f973c1a7f8b37d52ba4eb773eee594441ce6aa2e94e4bc5d7c",
    dataUrl: "https://files.oldunreal.net/UT_GOTY_CD1.ISO",
    dataSha256: "e184984ca88f001c5ddd52035d76cd64e266e26c74975161b5ed72366c74704f",
    termsUrl: "https://www.epicgames.com/site/en-US/tos"
  };
  const command = (cmd, args, timeout = 120_000) => run(cmd, args, { cwd: root, timeout });
  const download = (url, file) => command("/usr/bin/curl", ["--fail", "--location", "--retry", "3", "--connect-timeout", "30", "--output", file, url], 20 * 60_000);
  try {
    await fs.mkdir(staging);
    await download("https://github.com/OldUnreal/UnrealTournamentPatches/releases/download/v469f-rc7/OldUnreal-UTPatch469f-macOS.dmg", dmg);
    const relative = await install(spec, dmg, staging, {
      download, run, ask: async () => ({ response: 0 }), openExternal: async () => {}, progress: console.log,
      extractApp: async (file, destination) => {
        const mount = path.join(root, "app-mount"); await fs.mkdir(mount);
        await command("/usr/bin/hdiutil", ["attach", file, "-readonly", "-nobrowse", "-mountpoint", mount]);
        try {
          console.log("Bundle executable:", (await command("/usr/libexec/PlistBuddy", ["-c", "Print :CFBundleExecutable", path.join(mount, spec.appName, "Contents/Info.plist")])).stdout);
          await command("/usr/bin/ditto", [path.join(mount, spec.appName), path.join(destination, spec.appName)]);
        } finally { await command("/usr/bin/hdiutil", ["detach", mount, "-force"]); }
      }
    });
    console.log("Installed executable:", relative);
    console.log("Native binary:", (await command("/usr/bin/file", [path.join(staging, spec.appName, "Contents/MacOS", spec.binaryName)])).stdout);
    console.log("Playable maps:", (await fs.readdir(path.join(staging, "GameData/Maps"))).filter(v => v.endsWith(".unr")).length);
    let engineOutput = "";
    try {
      const result = await command(path.join(staging, spec.appName, "Contents/MacOS/UCC"), ["server", "DM-Deck16][?game=Botpack.DeathMatchPlus?Port=19777", `-sethomedir="${path.join(staging, "GameData/System")}"`, "MULTIHOME=127.0.0.1"], 15_000);
      engineOutput = result.stdout + result.stderr;
    } catch (error) { engineOutput = (error.stdout || "") + (error.stderr || ""); }
    for (const name of await fs.readdir(path.join(staging, "GameData/System"))) {
      if (/\.log$/i.test(name)) engineOutput += await fs.readFile(path.join(staging, "GameData/System", name), "utf8");
    }
    console.log("Engine check:", engineOutput.slice(-9000));
    if (!/Bringing Level .*up for play|Game engine initialized/i.test(engineOutput)) throw new Error("Native engine did not load the installed map");
    console.log("Native asset installation passed; this is not a human gameplay test.");
  } finally { await fs.rm(root, { recursive: true, force: true }); }
}
main().catch(error => { console.error(error, error.stderr); process.exitCode = 1; });
