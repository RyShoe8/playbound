"use strict";
const { execFileSync } = require("node:child_process");
const { appendFileSync } = require("node:fs");

// Files consumed or checked outside their own component. Keep these paths
// alongside the routing tests when introducing a new shared contract.
const launcherInputs = [
  "platform/src/lib/artwork/", "platform/src/lib/gameActivity/lastSession",
  "platform/src/lib/experienceRollout", "platform/src/app/api/friends/availability/",
  "platform/src/app/api/events/", "platform/src/app/api/friends/message/",
  "platform/src/lib/events/friendPlan", "platform/src/lib/events/partyPreparation", "platform/src/lib/events/service",
  "platform/src/lib/devices/receiverOS", "platform/src/lib/devices/transfer", "platform/src/lib/models/PlatformSession",
  "platform/src/lib/entitlements/pool", "platform/src/lib/friends/availabilityService", "platform/scripts/smoke-party-plans.cjs",
  "platform/src/lib/friends/groupGames", "platform/src/lib/friends/commonEdition",
  "platform/src/app/api/friends/group-games/", "platform/src/app/api/parties/", "platform/src/lib/playTogether/media",
  "platform/src/lib/discoverListing", "platform/src/lib/editionListing", "platform/src/components/DiscoveryPick.tsx",
  "platform/src/components/SearchGameResults.tsx", "platform/scripts/smoke-discovery-pick.cjs",
  "platform/src/components/DiscoverFilters.tsx", "platform/src/components/ModsFilters.tsx",
  "platform/src/components/CatalogHeading.tsx", "platform/src/lib/hardware/runRating.ts",
  "platform/src/app/api/hardware/catalog/",
  "platform/public/library-owned/", "platform/scripts/catalog-wave", "platform/scripts/upload-launcher",
  "platform/src/app/api/launcher/", "platform/src/app/achievements.css", "platform/src/app/game-media.css",
  "platform/src/app/soundtrack.css", "platform/src/components/icons/art", "platform/src/components/shell/navIcons",
  "platform/src/lib/selfHosted/", "platform/src/lib/saves/", "platform/src/lib/dedicatedHosting/pendingGames",
  "platform/src/lib/gameActivity/achievementIcons", "platform/src/lib/gameActivity/stats",
  "platform/src/lib/realtime/cadence.json", "platform/src/lib/launcher", "platform/src/lib/launchFixes",
  ...["gameplay", "jediOutcastMods", "reviewedSaves", "steamSaveDefaults"].map(name => "platform/src/lib/data/" + name),
];
// The platform's planner tests compare these packaged launcher files with
// their web counterparts. Run them even on a launcher-only change.
const sharedHosting = require("./hosting-shared.json").map(file =>
  "launcher/renderer/" + (file.endsWith(".css") ? "" : "views/") + file
);
const platformInputs = [
  ...sharedHosting,
  "launcher/renderer/catalogControls.js", "launcher/renderer/views/catalogToolbar.js",
  "launcher/electron-builder.js",
  ...["launchFixes", "saveLocations", "gameControllerConfig", "connectArgs", "deepLinks", "inputEngine",
    "localServer", "modLaunchConfig", "readyGameControls", "selfHosted", "steamAccountSaves"]
    .map(name => "launcher/services/" + name),
  ...["recipes.", "dedicatedRecipes.", "dedicatedDataBackups.", "installationTargets.", "anivControl.",
    "campaignRooms.", "communityBots.", "managedRooms.", "mwllRuntime.", "install", "playbound-update-scan", "tools/", "tests/"]
    .map(name => "platform/game-host/" + name),
];

function route(paths) {
  let platform = false, host = false;
  const launcher = [];
  for (const path of paths) {
    if (/\.(md|mdx|rst)$/i.test(path) || /^\.github\/(ISSUE_TEMPLATE|PULL_REQUEST_TEMPLATE)\//.test(path)) continue;
    if (path.startsWith("launcher/")) {
      launcher.push(path);
      if (/^launcher\/(services\/(selfHosted|localServer)|scripts\/hosting-coverage)/.test(path)) host = true;
      if (platformInputs.some(prefix => path.startsWith(prefix))) platform = true;
    } else if (path.startsWith("platform/game-host/") || path.startsWith("self-hosted/")) {
      host = true;
      // Website tests read recipe inventories, installer manifests and backup policies directly.
      if (platformInputs.some(prefix => path.startsWith(prefix))) platform = true;
      if (/^platform\/game-host\/(armaCwr|customerArmaCwrAssets|campaignRoutes|forge|network\/room-ports|recipes\.|tools\/(pack-forge|prepare-forge))/.test(path)) launcher.push(path);
    } else if (path.startsWith("platform/")) {
      platform = true;
      if (/^platform\/src\/lib\/(selfHosted|gameHost|serverControl|communityHosting|dedicatedHosting)\//.test(path) && !/\.test\./.test(path)) host = true;
      if (!path.includes(".test.") && launcherInputs.some(prefix => path.startsWith(prefix))) launcher.push(path);
    } else if (path.startsWith("docs/")) {
      // Versioned fixtures live beside human documentation.
      if (path.endsWith(".json")) { platform = true; launcher.push(path); }
    } else if (path.startsWith(".github/")) {
      if (/^\.github\/(workflows\/build-(launchers|macos|linux|windows-admin)\.yml|scripts\/(launcher|related-launcher))/.test(path)) launcher.push(path);
      if (path === ".github/scripts/hosting-shared.json") platform = true;
      if (path === ".github/workflows/self-hosted-qualification.yml") host = true;
    } else if (!/^(\.agents|\.claude|\.cursor)\//.test(path) && path !== ".gitignore") {
      // Unknown root configuration may affect the whole repository.
      return all();
    }
  }
  return { platform, host, launcher };
}

function all() {
  return { platform: true, host: true, launcher: ["*"] };
}

function changes(base) {
  if (!base || /^0+$/.test(base)) return all();
  if (!/^[a-f0-9]{40}$/.test(base)) throw Error("Invalid comparison commit");
  const git = (...args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
  try {
    if (git("rev-parse", "HEAD^1").trim() !== base) {
      git("fetch", "--depth=1", "--no-tags", "--filter=blob:none", "origin", base);
    }
    // Treat a move as deletion plus addition so both components run.
    return route(git("diff", "--no-renames", "--name-only", "-z", base, "HEAD", "--").split("\0").filter(Boolean));
  } catch {
    console.warn("::warning::Could not compare commits. Checking all components.");
    return all();
  }
}

if (require.main === module) {
  const { platform, host, launcher } = changes(process.env.BASE_SHA);
  console.log("Platform %s, game host %s, launcher %s", platform, host, launcher.length > 0);
  const paths = JSON.stringify(launcher);
  appendFileSync(process.env.GITHUB_OUTPUT, [
    "platform=" + platform, "host=" + host, "launcher=" + Boolean(launcher.length),
    "paths=" + (paths.length > 16000 ? '["*"]' : paths), "",
  ].join("\n"));
}

module.exports = { route, changes };
