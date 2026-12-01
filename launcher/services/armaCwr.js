"use strict";
const fs = require("fs");
const path = require("path");
const GAME = "arma-cold-war-assault-remastered";
const EDITIONS = Object.freeze({ official: "", base: "", __base__: "", fdfmod: "finmod", "csla-ii": "@CSLA" });
const MODS = Object.freeze({ "arma-cwr-mfcti": "@MFCTI", "arma-cwr-ww4": "@ww4mod25", "arma-cwr-ffur": "@ffsx85", "arma-cwr-amazing-animation": "@AmazingAnimation" });
const SERVER_IDS = Object.freeze({ 'mfcti-1.16': 'arma-cwr-mfcti', 'ffur-85-2008': 'arma-cwr-ffur', 'playbound-ww4-2.5-cwr': 'arma-cwr-ww4', 'playbound-aa-1.25p2-ww4': 'arma-cwr-amazing-animation' });

/** The top-level record follows the last-used edition. Resolve the requested
 * install explicitly so mods never land in an unrelated total conversion. */
function editionInstall(game, edition = 'official') {
  const key = edition || 'official';
  if (!Object.hasOwn(EDITIONS, key)) throw new Error('Unsupported ARMA edition.');
  const keys = EDITIONS[key] ? [key] : ['official', 'base', '__base__'];
  for (const candidate of keys) {
    if (Object.hasOwn(game?.editions || {}, candidate) && game.editions[candidate]?.dir) return game.editions[candidate];
  }
  const current = game?.editionSlug || 'official';
  return keys.includes(current) && game?.dir ? game : null;
}

function serverSelection(mod) {
  if (typeof mod !== 'string' || mod.length > 200) throw new Error('Invalid ARMA server content selection.');
  let edition = 'official';
  const modSlugs = [];
  for (const id of [...new Set(mod.split(';').map(s => s.trim().toLowerCase()).filter(Boolean))]) {
    if (['official', 'base', '__base__'].includes(id)) continue;
    const nextEdition = id === 'fdf-mod-1.3' ? 'fdfmod' : id === 'csla-2.2' ? 'csla-ii' : null;
    if (nextEdition) {
      if (edition !== 'official') throw new Error('This server mixes incompatible ARMA editions.');
      edition = nextEdition;
    } else if (Object.hasOwn(SERVER_IDS, id) || Object.hasOwn(MODS, id)) modSlugs.push(Object.hasOwn(SERVER_IDS, id) ? SERVER_IDS[id] : id);
    else throw new Error('This ARMA server requires content PlayBound cannot install automatically: ' + id);
  }
  selectedFolders(edition, modSlugs);
  return { edition, modSlugs };
}

function remasteredRoot(info, platform = process.platform) {
  if (platform !== "win32" && platform !== "linux") throw new Error("This Remastered install supports Windows and Linux.");
  const binary = platform === "win32" ? "PoseidonGame.exe" : "PoseidonGame";
  for (const candidate of [info?.dir, info?.exe && path.dirname(info.exe)].filter(Boolean)) {
    for (const root of [candidate, path.join(candidate, "Remastered")]) {
      if (fs.existsSync(path.join(root, binary)) && fs.existsSync(path.join(root, "BIN")) && fs.existsSync(path.join(root, "DTA"))) return root;
    }
  }
  throw new Error("Locate the complete ARMA Remastered installation containing PoseidonGame, BIN and DTA. The classic ColdWarAssault executable cannot join Remastered parties.");
}

function selectedFolders(edition, modSlugs = []) {
  const key = edition || "official";
  if (!Object.hasOwn(EDITIONS, key)) throw new Error("This ARMA edition has no reviewed Remastered launch configuration.");
  if (!Array.isArray(modSlugs) || modSlugs.length > 4 || modSlugs.some(s => typeof s !== "string" || !Object.hasOwn(MODS, s))) throw new Error("The party selected an unsupported ARMA mod.");
  const mods = [...new Set(modSlugs)];
  if (EDITIONS[key] && mods.length) throw new Error("FDF and CSLA use their own configuration. Start this edition without additional mods.");
  if (mods.length > 1 && !(mods.length === 2 && mods.includes("arma-cwr-ffur") && mods.includes("arma-cwr-mfcti"))) throw new Error("These ARMA mods replace the same configuration. Choose one, or use FFUR with MFCTI.");
  const ordered = Object.keys(MODS).filter(s => mods.includes(s));
  ordered.sort((a, b) => (a === "arma-cwr-mfcti" ? 1 : 0) - (b === "arma-cwr-mfcti" ? 1 : 0));
  return [...(EDITIONS[key] ? [EDITIONS[key]] : []), ...ordered.map(s => MODS[s])];
}

function launchInfo(info, edition, modSlugs, platform = process.platform) {
  const root = remasteredRoot(info, platform);
  for (const folder of selectedFolders(edition, modSlugs)) {
    if (!fs.existsSync(path.join(root, "mods", folder, "mod.json"))) throw new Error(`ARMA content ${folder} is missing from this edition. Install the party's selected content first.`);
  }
  return { ...info, exe: path.join(root, platform === "win32" ? "PoseidonGame.exe" : "PoseidonGame"), dir: root };
}

function launchArgs(args, root, edition, modSlugs) {
  const folders = selectedFolders(edition, modSlugs);
  const clean = [];
  for (let i = 0; i < args.length; i++) {
    if (/^(--mod|--mods-dir|-mod)$/i.test(args[i])) { i++; continue; }
    if (/^(--mod|--mods-dir|-mod)=/i.test(args[i])) continue;
    clean.push(args[i]);
  }
  return [...clean, "--mods-dir", path.join(root, "mods"), "--mod", folders.join(";")];
}

/** A missing mod should install the mod, not reopen the store for an owned game. */
function installStatus(info, edition, modSlugs, platform = process.platform) {
  try {
    launchInfo(info, edition, [], platform);
  } catch {
    return { baseInstalled: false, contentInstalled: false };
  }
  try {
    launchInfo(info, edition, modSlugs, platform);
    return { baseInstalled: true, contentInstalled: true };
  } catch {
    return { baseInstalled: true, contentInstalled: false };
  }
}

module.exports = { GAME, EDITIONS, MODS, editionInstall, remasteredRoot, selectedFolders, serverSelection, launchInfo, launchArgs, installStatus };
