"use strict";
// Public packages never opt in through an environment variable or URL.
const preview = require("../package.json").playboundPreview === true ||
  (process.defaultApp === true && process.env.PLAYBOUND_PREVIEW === "1");
// Release packages can opt into the UI without changing identity, protocol,
// updater, billing or storage. Ignore runtime environment flags in packaged apps.
const redesign = preview || require("../package.json").playboundRedesign === true ||
  (process.defaultApp === true && process.env.PLAYBOUND_REDESIGN === "1");
module.exports = {
  preview, redesign,
  rendererArguments: preview ? ["--pb-preview"] : redesign ? ["--pb-redesign"] : [],
  protocol: preview ? "playbound-preview" : "playbound",
  applicationId: preview ? "gg.playbound.preview" : "gg.playbound.launcher",
};
