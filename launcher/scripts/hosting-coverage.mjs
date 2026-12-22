// Offline qualification inventory. Import definitions only, never launch a package.
import { inspectOptional } from "../../platform/game-host/tools/inspect-forge-staging.mjs";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { recipes } from "../../platform/game-host/recipes.js";
import {
  INSTALLATION_TARGETS, installationKey,
} from "../../platform/game-host/installationTargets.js";

import { requirements } from "../../platform/game-host/tools/prepare-forge-games.mjs";
import { forgeGames } from "../../platform/game-host/forgeControl.js";
const catalog = createRequire(import.meta.url)("../services/selfHosted/games.json");
const wineChecked = new Set([
  "veloren", "openspades", "unvanquished", "red-eclipse", "morrowind", "warzone-2100", "mindustry", "ysoccer", "rimworld:rimworld-together", "luanti",
  "rollercoaster-tycoon:openrct2", "supertuxkart",
]);
const prerequisites = {
  "arma-cold-war-assault-remastered": "Match the Cold War Assault Remastered server and edition files",
  "deus-ex-goty-edition": "Verify the HX co-op package and licensed Deus Ex data",
  "medal-of-honor-allied-assault": "Match OpenMoHAA with the required retail game data",
  "star-wars-jedi-knight-ii": "Check Jedi Outcast assets and the matching multiplayer engine",
  triplea: "Verify lobby hosting authorization and matching maps before the server can listen",
  bombsquad: "Verify a stable headless package. GitHub offers a debug build",
  "wolfenstein-enemy-territory": "Verify ET Legacy with the original etmain packages",
  freedoom: "Verify the Zandronum release and matching IWAD files",
  "re-volt-rvgl": "Verify the RVGL release with compatible tracks and vehicles",
  "quake-ii-original": "Verify original Quake II data and client protocol",
  "soldier-of-fortune-platinum-edition": "Verify the Platinum server engine and licensed game data",
  "open-fortress": "Check the mod, SDK and mounted Team Fortress 2 data together",
  "battlefield-1942-anthology": "Verify the Linux server distribution, libraries and maps",
  "goldeneye-source": "Match the Source runtime and GoldenEye mod",
  "vintage-story": "Verify the standalone server and persistent world",
  trackmania: "Verify the dedicated package and server account requirements",
  "renegade-x": "Verify the standalone server and matching game data",
  firestorm: "Stage the pinned Totem Arts server release with Wine Mono",
  "unreal-tournament": "Verify original server data and the compatible OldUnreal patch",
  "unfortunate-spacemen": "Check the Steam server package and query port",
  "alien-swarm-reactive-drop": "Verify the Reactive Drop dedicated package and mission files",
  "tf2-classified": "Match the Classified client and dedicated package",
  "ark-survival-ascended": "Validate the Windows server runtime and save recovery",
  enshrouded: "Validate the Windows server package, runtime and query port",
  "arma-3": "Verify the dedicated Steam package, game data and connectivity",
};

export function coverage(root) {
  const groups = new Map();
  for (const [slug, recipe] of Object.entries(recipes)) {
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
    if (!group || group.ubuntu.length || group.optional.length || Object.hasOwn(catalog, id))
      throw new Error("Unknown or duplicated host profile " + id);
    group.optional.push(id);
  }
  return [...groups.values()].map(({ names: [slug, ...aliases], ubuntu, windows, optional }) => {
    if (!ubuntu.length && !optional.length) throw new Error("No machine integration for " + slug);
    const key = installationKey(slug);
    const app = INSTALLATION_TARGETS[key]?.appId;
    const next = ubuntu.length
      ? (windows.length ? "" : "Qualify Windows. ") + "Verify clean installations and network access"
      : prerequisites[slug] ?? (app ? "Verify the Steam server package, account requirements and room lifecycle" : null);
    if (!next) throw new Error("Missing qualification step for " + slug);
    const candidates = ubuntu.filter(id => catalog[id]?.windowsPrepared);
    const windowsCheck = candidates.includes("flightgear")
      ? "Optional Windows trial. Reproducible build, two-way relay and restart checked with Wine. Native Windows test pending"
      : candidates.length ? "Optional Windows trial only. Archive and native lifecycle unverified"
      : !windows.length ? "No Windows agent package"
      : windows.includes("space-station-14") ? "Windows files verified. Lifecycle checked with the Linux engine only. Native Windows test pending"
      : windows.some(id=>["assaultcube","sonic-robo-blast-2-kart"].includes(id)) ? "32-bit package extraction checked. Native Windows test pending"
      : windows.every(id => wineChecked.has(id)) ? "Lifecycle checked under Wine. Native Windows test pending"
      : "Windows pilot. Clean machine and external join checks pending";
    const packageInfo = optional.length ? inspectOptional(root, optional[0]) : undefined;
    const staged = packageInfo?.status ?? "";
    const ubuntuStatus = ubuntu.some(id=>catalog[id].requiresData) ?
      "Requires owner-supplied game data before installation" : ubuntu.some(id=>catalog[id].steam) ?
      "Ubuntu installer. Downloads from Steam on first start" : !optional.length ? "Ubuntu installer" : packageInfo.checked ?
      "Local files checked. Host qualification pending" : "Requires local package and host qualification";
    const publisher = optional.length ? requirements(optional[0]).publisherBuild : null;
    return { slug, aliases, ubuntu, windows, optional, next, app, staged, windowsCheck, candidates, publisher, ubuntuStatus,
      directory: packageInfo?.directory ?? "", engines: packageInfo?.paths ?? [], required: packageInfo?.required ?? [] };
  });
}

// Public installation facts only. Never export local paths, profiles or credentials.
export function preparedCatalog() {
  return Object.fromEntries(coverage().flatMap(row=>row.optional.map(id=>{
    const {directory,app,publisherBuild,requiredFiles,archive}=requirements(id);
    return [id,{directory,app,publisherBuild,archive:archive?.name ?? null,
      requiredFiles,engines:row.engines,next:row.next}];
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
    console.log([r.slug, r.aliases.join(" | "), r.ubuntu.join(" | ") || "Unavailable",
      r.windows.join(" | ") || "Unavailable", r.next, r.app ?? "", r.staged, r.optional.join(" | "),
      forgeGames[r.optional[0]]?.port ?? "", r.ubuntuStatus, r.windowsCheck, r.directory, r.engines.join(" | "), r.required.join(" | "), r.publisher ?? "", r.candidates.join(" | ")].map(cell).join(","));
}
