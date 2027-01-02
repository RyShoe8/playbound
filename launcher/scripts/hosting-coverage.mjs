// Offline qualification inventory. Import definitions only, never launch a package.
import { inspectOptional } from "../../platform/game-host/tools/inspect-forge-staging.mjs";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { recipes } from "../../platform/game-host/recipes.js";
import { PARTY_GAMES } from "../../platform/game-host/partyGames.js";
import {
  INSTALLATION_TARGETS, installationKey,
} from "../../platform/game-host/installationTargets.js";

import { requirements } from "../../platform/game-host/tools/prepare-forge-games.mjs";
import { forgeGames } from "../../platform/game-host/forgeControl.js";
const catalog = createRequire(import.meta.url)("../services/selfHosted/games.json");
const managed = createRequire(import.meta.url)("../services/selfHosted/forgeGames.json");
const profiles = { ...catalog, ...managed };
const windowsTrials = createRequire(import.meta.url)("../../platform/src/lib/selfHosted/windowsTrials.json");
// These checks used disposable local rooms. They never populate hosted CI evidence.
const locallyChecked = new Set([
  "openarena", "teeworlds", "teeworlds:ddnet",
  "veloren", "openspades", "unvanquished", "red-eclipse", "morrowind", "warzone-2100", "mindustry",
  "ysoccer", "rimworld:rimworld-together", "luanti", "rollercoaster-tycoon:openrct2",
  "supertuxkart", "freedoom:zandronum", "wolfenstein-enemy-territory", "bombsquad",
  "bzflag", "hedgewars", "battle-for-wesnoth", "xonotic", "0ad", "terraria",
  "hurry-curry", "freeciv", "openttd", "hypersomnia", "openra", "openhv",
  "earth-2140-trilogy:opene2140", "openra:combined-arms", "openra:tiberian-dawn-hd",
  "openra:ra2", "openra:crystallized-nexus",
]);
// Recipes still waiting for their first live PlayBound host check. Forge and Orbit
// have no installer for them, so remove an entry when its machine profile is added.
// Frontier needs a dedicated supervisor and a private database on a managed host.
export const awaitingHost = new Set(["mechwarrior-living-legends", "monster-hunter-frontier"]);
// PlayBound runs these for parties only. Forge and Orbit have no installer for them.
export const partyOnly = new Set(Object.keys(PARTY_GAMES));
const prerequisites = {
  "arma-cold-war-assault-remastered": "Match the Cold War Assault Remastered server and edition files",
  "deus-ex-goty-edition": "Verify the HX co-op package and licensed Deus Ex data",
  "medal-of-honor-allied-assault": "Match OpenMoHAA with the required retail game data",
  "star-wars-jedi-knight-ii": "Check Jedi Outcast assets and the matching multiplayer engine",
  triplea: "Verify lobby hosting authorization and matching maps before the server can listen",
  "wolfenstein-enemy-territory": "Verify ET Legacy with the original etmain packages",
  freedoom: "Verify the Zandronum release and matching IWAD files",
  "re-volt-rvgl": "Verify the RVGL release with compatible tracks and vehicles",
  "quake-ii-original": "Verify original Quake II data and client protocol",
  "soldier-of-fortune-platinum-edition": "Verify the Platinum server engine and licensed game data",
  "open-fortress": "Check the mod, SDK and mounted Team Fortress 2 data together",
  "battlefield-1942-anthology": "Verify the Linux server distribution, libraries and maps",
  "goldeneye-source": "Match the Source runtime and GoldenEye mod",
  "vintage-story": "Install the .NET 10 runtime and verify the persistent world",
  trackmania: "Verify the dedicated package and server account requirements",
  "unreal-tournament": "Verify original server data and the compatible OldUnreal patch",
  "arma-3": "Verify the dedicated Steam package, game data and connectivity",
};

export function coverage(root) {
  const groups = new Map();
  for (const [slug, recipe] of Object.entries(recipes)) {
    if (awaitingHost.has(slug) || partyOnly.has(slug)) continue;
    if (!groups.has(recipe)) groups.set(recipe, { names: [], ubuntu: [], windows: [], optional: [] });
    groups.get(recipe).names.push(slug);
  }
  for (const [id, spec] of Object.entries(catalog)) {
    const key = spec.recipe ?? id.split(":")[0];
    const group = groups.get(recipes[key]);
    if (!group) throw new Error("No Arena recipe for " + id);
    group.ubuntu.push(id);
    if (spec.windows) group.windows.push(id);
  }
  for (const [id, spec] of Object.entries(forgeGames)) {
    const group = groups.get(recipes[spec.recipe]);
    if (!group || group.ubuntu.length || Object.hasOwn(catalog, id))
      throw new Error("Unknown or duplicated host profile " + id);
    group.optional.push(id);
    if (managed[id]?.windows) group.windows.push(id);
  }
  return [...groups.values()].map(({ names: [slug, ...aliases], ubuntu, windows, optional }) => {
    if (!ubuntu.length && !optional.length) throw new Error("No machine integration for " + slug);
    const key = installationKey(slug);
    const app = INSTALLATION_TARGETS[key]?.appId;
    const bundled = optional.some(id=>managed[id]?.ubuntuBundle);
    const mixed = bundled && (optional.some(id=>!managed[id]?.ubuntuBundle) ||
      new Set(optional.map(id=>managed[id]?.ubuntuImport)).size > 1);
    const ownerGame = optional.map(id=>managed[id]).find(spec=>spec?.requiresData);
    const next = mixed
      ? optional.map(id=>managed[id].title + " — " + (managed[id].ubuntuImport ?? prerequisites[slug])).join(" | ")
      : ownerGame
      ? ownerGame.ubuntuImport
      : ubuntu.length || bundled
      ? (windows.length ? "" : "Qualify Windows. ") + "Verify clean installations and network access"
      : prerequisites[slug] ?? (app ? "Verify the Steam server package, account requirements and room lifecycle" : null);
    if (!next) throw new Error("Missing qualification step for " + slug);
    const candidates = [...ubuntu.filter(id => catalog[id]?.windowsPrepared),
      ...optional.filter(id => managed[id]?.ownerFolder)];
    const windowsCheck = windows.includes("flightgear")
      ? "Windows build, two-way relay and restart checked locally"
      : candidates.includes("battlefield-1943:reborn") ? "Local Windows import and lifecycle checked. Requires owner Xbox 360 data"
      : candidates.some(id => profiles[id]?.ownerFolder) ? "Windows import requires matching files and a compatible signed service. " +
        (candidates.includes("team-fortress-2:open-fortress") ? "Source SDK 244310 previous2021, Team Fortress 2 server 232250 and open_fortress. LAN deathmatch on dm_2fort."
          : candidates.includes("goldeneye-source") ? "Steam app 310 and GoldenEye 5.0.6 Windows server files. LAN only."
          : candidates.includes("unreal-tournament") ? "UT99 469b server data with the OldUnreal 469f RC8 Windows x86 patch."
          : candidates.includes("rust") ? "Steam dedicated server. No join password. Restrict network access."
          : candidates.some(id => profiles[id]?.ownerSource==="hx") ? "Retail Deus Ex with HX 0.9.89.4."
          : candidates.some(id => profiles[id]?.ownerSource==="mohaa") ? "OpenMoHAA 0.82.1 Windows x64 with retail Allied Assault data."
          : candidates.includes("battlefield-1942-anthology") ? "Windows dedicated server 1.61b and retail Battlefield 1942 data. Berlin, Conquest, LAN only."
          : candidates.includes("trackmania") ? "Complete Ubisoft dedicated server ZIP with all four packs and 25 training maps. LAN only."
          : candidates.some(id => profiles[id]?.ownerSource==="rvgl") ? "RVGL Online full Windows x64 package."
          : candidates.includes("team-fortress-2:tf2-classified") ? "LAN only. Classified needs Steam 3557020 and TF2 server data from 232250."
          : candidates.includes("ark-survival-evolved") ? "Steam 376030, The Island. Private eight-player world, UDP 32970–32972."
          : candidates.includes("firestorm") ? "Totem Arts Firestorm server 18847. CQ-Rift, LAN only."
          : candidates.includes("renegade-x") ? "Renegade X Windows x64 installation. CNC-Canyon, LAN only."
          : candidates.includes("triplea") ? "TripleA headless 2026-10.16.15815 plus Temurin 25.0.5.1+2 x64. Public lobby requires inbound TCP 3303."
          : candidates.some(id => profiles[id]?.ownerSource==="steam-lan")
          ? "Steam installation. LAN only, no public listing."
          : candidates.some(id => profiles[id]?.ownerSource==="vintage")
            ? "Vintage Story Windows 1.22.7 server and .NET 10."
          : candidates.some(id => profiles[id]?.ownerSource==="steam")
            ? "Steam dedicated server installation." : "GOG installation.")
      : candidates.length ? "Optional Windows trial only. Archive and native lifecycle unverified"
      : !windows.length ? windowsTrials[slug]?.check ?? "No Windows agent package"
      : windows.every(id=>locallyChecked.has(id)) ? "Local Windows install, listener, restart and stop checked"
      : windows.includes("space-station-14") ? "Local Windows lifecycle, authentication mode and preferences restore checked"
      : windows.some(id=>["assaultcube","sonic-robo-blast-2-kart"].includes(id)) ? "Local Windows lifecycle checked with 32-bit support"
      : "Windows lifecycle check pending";
    const packages = optional.map(id => inspectOptional(root,id));
    const packageInfo = packages.find(item => !item.checked) ?? packages[0];
    const staged = packages.map(pkg => packages.length > 1 && pkg.status ? pkg.id + ": " + pkg.status : pkg.status).filter(Boolean).join(" | ");
    const ubuntuStatus = mixed ? "Setup varies by edition" : ubuntu.some(id=>catalog[id].requiresData) || optional.some(id=>managed[id]?.requiresData) ?
      "Requires owner-supplied game data before installation" : ubuntu.some(id=>catalog[id].steam) ?
      "Ubuntu installer. Downloads from " + (ubuntu.some(id=>catalog[id].steam?.totem) ? "Totem Arts" : "Steam") + " on first start" : bundled || !optional.length ? "Ubuntu installer" : packageInfo.checked ?
      "Local files checked. Host qualification pending" : "Requires local package and host qualification";
    const publisher = optional.length ? requirements(optional[0]).publisherBuild : null;
    return { slug, aliases, ubuntu, windows, optional, bundled, next, app, staged, windowsCheck, candidates, publisher, ubuntuStatus,
      directory: packageInfo?.directory ?? "", engines: [...new Set(packages.flatMap(pkg => pkg.paths))], required: [...new Set(packages.flatMap(pkg => pkg.required))] };
  });
}

// Public installation facts only. Never export local paths, profiles or credentials.
export function preparedCatalog() {
  return Object.fromEntries(coverage().flatMap(row=>row.optional.map(id=>{
    const {directory,publisherBuild,requiredFiles,archive,companions,ownerFolders,ownerInstall}=requirements(id);
    return [id,{directory,publisherBuild,archive:archive?.name ?? null,
      ...(ownerInstall ? {ownerInstall} : {}),companions,ownerFolders,requiredFiles,engines:inspectOptional(null,id).paths.map(file=>file.replaceAll("\\","/")),
      next:managed[id].ubuntuImport ?? (managed[id].ubuntuBundle ? row.next : prerequisites[row.slug] ?? row.next)}];
  })));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , flag, folder, ...rest] = process.argv;
  if (flag === "--admin-catalog" && folder===undefined) {
    fs.writeFileSync(new URL("../../platform/src/lib/selfHosted/preparedCatalog.json",import.meta.url),
      JSON.stringify(preparedCatalog(),null,2)+"\n");
    process.exit(0);
  }
  if (flag !== undefined && (flag !== "--staged" || !folder || rest.length))
    throw new Error("Usage: node launcher/scripts/hosting-coverage.mjs [--staged DIRECTORY | --admin-catalog]");
  if (folder && !fs.lstatSync(folder).isDirectory()) throw new Error("Expected a staging directory");
  const rows = coverage(folder);
  const cell = value => '"' + String(value).replaceAll('"', '""') + '"';
  console.log(["Arena recipe", "Aliases", "Ubuntu agent configurations", "Windows agent configurations",
    "Next qualification step", "Reviewed Steam server app ID", "Local package check", "Optional Ubuntu runtime (requires local qualification)", "Reserved room port", "Ubuntu package status", "Windows verification", "Staging directory", "Engine alternatives for manual packages", "Required companion files for manual packages", "Reviewed publisher build", "Windows trial IDs"].map(cell).join(","));
  for (const r of rows)
    console.log([r.slug, r.aliases.join(" | "), r.ubuntu.join(" | ") || (r.bundled ? r.optional[0] : "Unavailable"),
      r.windows.join(" | ") || "Unavailable", r.next, r.app ?? "", r.staged, r.optional.join(" | "),
      r.optional.map(id=>forgeGames[id].port).join(" | "), r.ubuntuStatus, r.windowsCheck, r.directory, r.engines.join(" | "), r.required.join(" | "), r.publisher ?? "", r.candidates.join(" | ")].map(cell).join(","));
}
