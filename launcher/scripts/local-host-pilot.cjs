// Run the normal launcher with isolated development state and no protocol takeover.
const { app } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
if (app.isPackaged || process.platform !== "win32")
  throw Error("Windows development profile required");
const profile = path.join("D:\\PlayBound\\SelfHosted", process.argv.includes("--lightsail-pilot") ? "LightsailLauncher" : process.argv.includes("--native-windows") ? "WindowsLauncher" : "Launcher");
fs.mkdirSync(profile, { recursive: true });
app.setPath("userData", profile);
app.setPath("sessionData", path.join(profile, "session"));
app.setAppPath(path.join(__dirname, ".."));
app.setAsDefaultProtocolClient = () => false;
app.setLoginItemSettings = () => {};
process.argv.push("--playbound-local-host");
process.env.PLAYBOUND_API_BASE = "https://playbound.club";
require("../bootstrap");
