// Known Windows installs with distinctive game folders and exact client targets.
// Relative names are checked only inside a matching folder. First target wins.
"use strict";
const fs = require("node:fs/promises");
const path = require("node:path");

const titles = [
  ["World of Warcraft", ["World of Warcraft"], ["_retail_/Wow.exe"]],
  ["World of Warcraft Classic", ["World of Warcraft"], ["_classic_/WowClassic.exe"]],
  ["World of Warcraft Classic Era", ["World of Warcraft"], ["_classic_era_/WowClassic.exe"]],
  ["Diablo III", ["Diablo III"], ["x64/Diablo III64.exe", "Diablo III.exe"]],
  ["Diablo IV", ["Diablo IV"], ["Diablo IV.exe"]],
  ["Diablo II: Resurrected", ["Diablo II Resurrected"], ["D2R.exe"]],
  ["Hearthstone", ["Hearthstone"], ["Hearthstone.exe"]],
  ["Overwatch", ["Overwatch"], ["_retail_/Overwatch.exe"]],
  ["Heroes of the Storm", ["Heroes of the Storm"], ["Heroes of the Storm.exe"]],
  ["StarCraft II", ["StarCraft II"], ["Support64/SC2Switcher_x64.exe"]],
  ["League of Legends", ["League of Legends"], ["LeagueClient.exe"]],
  ["The Sims 4", ["The Sims 4"], ["Game/Bin/TS4_x64.exe"]],
  ["Titanfall 2", ["Titanfall2", "Titanfall 2"], ["Titanfall2.exe"]],
  ["It Takes Two", ["ItTakesTwo", "It Takes Two"], ["Nuts/Binaries/Win64/ItTakesTwo.exe"]],
  ["Mass Effect Legendary Edition", ["Mass Effect Legendary Edition"], ["Game/Launcher/MassEffectLauncher.exe"]],
  ["Tom Clancy's Rainbow Six Siege", ["Tom Clancy's Rainbow Six Siege", "Rainbow Six Siege"], ["RainbowSix.exe"]],
  ["Assassin's Creed Odyssey", ["Assassins Creed Odyssey", "Assassin's Creed Odyssey"], ["ACOdyssey.exe"]],
  ["Assassin's Creed Valhalla", ["Assassin's Creed Valhalla", "Assassins Creed Valhalla"], ["ACValhalla.exe"]],
  ["Far Cry 5", ["Far Cry 5", "FarCry5"], ["bin/FarCry5.exe"]],
  ["Grand Theft Auto V Legacy", ["Grand Theft Auto V", "GTAV", "Grand Theft Auto V Legacy"], ["PlayGTAV.exe"]],
  ["Grand Theft Auto V Enhanced", ["Grand Theft Auto V Enhanced", "GTAV Enhanced"], ["PlayGTAV.exe"]],
  ["Red Dead Redemption 2", ["Red Dead Redemption 2", "RedDeadRedemption2"], ["PlayRDR2.exe"]],
  ["Cyberpunk 2077", ["Cyberpunk 2077"], ["bin/x64/Cyberpunk2077.exe"]],
  ["Baldur's Gate 3", ["Baldurs Gate 3", "Baldur's Gate 3"], ["bin/bg3_dx11.exe", "bin/bg3.exe"]],
  ["The Witcher 3: Wild Hunt", ["The Witcher 3", "The Witcher 3 Wild Hunt"], ["bin/x64/witcher3.exe"]],
  ["Elden Ring", ["ELDEN RING"], ["Game/start_protected_game.exe"]],
  ["Stardew Valley", ["Stardew Valley"], ["Stardew Valley.exe"]],
  ["Terraria", ["Terraria"], ["Terraria.exe"]],
  ["Factorio", ["Factorio"], ["bin/x64/factorio.exe"]],
  ["Hades", ["Hades"], ["x64/Hades.exe"]],
  ["Hollow Knight", ["Hollow Knight"], ["hollow_knight.exe"]],
  ["Subnautica", ["Subnautica"], ["Subnautica.exe"]],
  ["Valheim", ["Valheim"], ["valheim.exe"]],
  ["No Man's Sky", ["No Man's Sky", "No Mans Sky"], ["Binaries/NMS.exe"]],
  ["Skyrim Special Edition", ["Skyrim Special Edition"], ["SkyrimSELauncher.exe"]],
  ["Fallout 4", ["Fallout 4"], ["Fallout4Launcher.exe"]],
  ["Guild Wars 2", ["Guild Wars 2"], ["Gw2-64.exe"]],
  ["Path of Exile", ["Path of Exile"], ["PathOfExile.exe", "PathOfExile_x64.exe"]],
  ["Path of Exile 2", ["Path of Exile 2"], ["PathOfExile.exe", "PathOfExile_x64.exe"]],
  ["War Thunder", ["War Thunder"], ["launcher.exe"]],
  ["Warframe", ["Warframe", "WarframeDownloaded"], ["Tools/Launcher.exe"]],
  ["Final Fantasy XIV Online", ["FINAL FANTASY XIV - A Realm Reborn", "FINAL FANTASY XIV Online"], ["boot/ffxivboot64.exe"]],
];
const byFolder = new Map();
for (const [title, folders, targets] of titles) for (const folder of folders) {
  const key = folder.toLowerCase();
  if (!byFolder.has(key)) byFolder.set(key, []);
  byFolder.get(key).push({ title, targets });
}

async function discoverKnownWindowsGames(roots, registered = []) {
  const candidates = new Set();
  for (const dir of registered) if (typeof dir === "string" && path.isAbsolute(dir) && byFolder.has(path.basename(dir).toLowerCase())) candidates.add(dir);
  for (const root of new Set(roots)) {
    const children = await fs.readdir(root, { withFileTypes: true }).catch(() => []);
    for (const child of children) if (child.isDirectory() && byFolder.has(child.name.toLowerCase())) candidates.add(path.join(root, child.name));
  }
  const results = [];
  for (const candidate of candidates) {
    const dir = await fs.realpath(candidate).catch(() => null);
    if (!dir) continue;
    for (const { title, targets } of byFolder.get(path.basename(candidate).toLowerCase())) {
      for (const target of targets) {
        const exe = await fs.realpath(path.join(dir, target)).catch(() => null);
        if (!exe) continue;
        const relative = path.relative(dir, exe);
        if (relative.startsWith("..") || path.isAbsolute(relative) || !(await fs.stat(exe).catch(() => null))?.isFile()) continue;
        if (title === "War Thunder" && !(await fs.stat(path.join(dir, "win64", "aces.exe")).catch(() => null))?.isFile()) continue;
        const slug = "custom-known-" + title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/-$/, "");
        results.push({ title, slug, dir, exe, custom: true, review: true, provider: "Detected game" });
        break;
      }
    }
  }
  return results;
}
module.exports = { discoverKnownWindowsGames };
