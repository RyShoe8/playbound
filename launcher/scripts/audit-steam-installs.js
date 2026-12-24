"use strict";

// Inspect the same game recipes and platform decisions as the launcher.
// Optionally point this at a saved /api/launcher/catalog JSON response.
const fs = require("node:fs");
const { steamInstallPlan } = require("../services/steamPrerequisites");
const data = process.argv[2] ? JSON.parse(fs.readFileSync(process.argv[2], "utf8")) : require("../catalog");
const games = Array.isArray(data) ? data : data.games;
if (!Array.isArray(games) || !games.length) throw new Error("Expected a launcher catalog with games.");

let count = 0;
for (const game of games) {
  const reasons = new Map();
  for (const platform of ["win32", "darwin", "linux"]) {
    for (const arch of ["x64", "arm64"]) {
      const plan = steamInstallPlan(game, platform, arch);
      if (!plan) continue;
      const reason = [
        plan.route && "Steam app " + plan.route.appId,
        ...plan.prerequisites.map(app => app.name + " (" + app.appId + ")"),
      ].filter(Boolean).join(", ") || "Requires Steam in launch fixes";
      if (!reasons.has(reason)) reasons.set(reason, []);
      reasons.get(reason).push(platform + "/" + arch);
    }
  }
  if (!reasons.size) continue;
  count++;
  for (const [reason, targets] of reasons) {
    console.log([game.slug, targets.length === 6 ? "default" : targets.join(", "), reason].join("\t"));
  }
}
console.log(`${count} of ${games.length} game recipes check Steam. Platform overrides describe install routes, not game compatibility.`);
