// Desktop preview always uses an isolated profile, mock hosting account,
// disabled network requests and the in-memory Lightsail provider.
const path = require("node:path");
const fs = require("node:fs");
const { app } = require("electron");
if (app.isPackaged) throw Error("Development preview only");
const root = path.join(app.getPath("appData"), "PlayBound Lightsail Preview");
fs.mkdirSync(root, { recursive: true });
Object.assign(process.env, {
  PLAYBOUND_SMOKE_ROOT: root,
  PLAYBOUND_SMOKE_HOSTING: "owner",
  PLAYBOUND_LIGHTSAIL_LIVE: "0",
  PLAYBOUND_PREVIEW_HOME: "1",
});
process.argv.push("--playbound-local-host", "--lightsail-pilot");
require("./smoke/entry.js");
