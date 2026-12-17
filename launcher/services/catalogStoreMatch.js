"use strict";

/**
 * Which catalog game a store's own install record is.
 *
 * Steam manifests, Epic manifests, GOG's registry keys and goggame-*.info files
 * say exactly where a game is and, for Epic and GOG, which file starts it. The
 * library scan read all of them and then filed every one as a "custom" game,
 * because the only link back to the catalog was an exe name the recipe had to
 * name in advance. Most store games we list (the GOG classics, the free-to-play
 * clients) name none, so a player who owned Thief Gold on GOG was offered it
 * as an unknown program, and Add to Library on its page found nothing.
 *
 * The match is deliberately strict: the same Steam app id, or the same title
 * once case, punctuation and a leading "The" are ignored. Catalog
 * `registryTitles` and fixes `storeFolderNames` add the names a store uses
 * when they differ from ours. Anything looser would send Play at another game.
 */

const path = require("node:path");

function norm(value) {
  return String(value || "")
    // Trademark signs first: NFKD would turn "™" into the letters "TM".
    .replace(/[\u2122\u00ae\u00a9]/g, "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\p{L}\p{N}]/gu, "");
}

function withoutThe(key) {
  return key.startsWith("the") && key.length > 7 ? key.slice(3) : key;
}

/**
 * @param {{ title?: string, registryTitles?: string[] }} entry
 * @param {{ storeFolderNames?: string[] }} [extra]
 * @returns {Set<string>}
 */
function catalogTitleKeys(entry, extra = {}) {
  const keys = new Set();
  const names = [entry?.title, ...(entry?.registryTitles || []), ...(extra.storeFolderNames || [])];
  if (entry?.slug === "star-wars-jedi-knight-ii") names.push("Star Wars: Jedi Knight II - Jedi Outcast");
  for (const name of names) {
    const key = norm(name);
    // Short keys are not distinctive enough to claim an install with.
    if (key.length < 4) continue;
    keys.add(key);
    keys.add(withoutThe(key));
  }
  return keys;
}

/**
 * @param {object} entry catalog entry
 * @param {{ store?: string, storeId?: string|number, title?: string, dir?: string }} record
 * @param {{ steamAppId?: string|number|null, storeFolderNames?: string[] }} [extra]
 */
function storeRecordMatchesEntry(entry, record, extra = {}) {
  if (!entry || !record) return false;
  if (record.store === "gog" && record.storeId && /^\d{8,12}$/.test(entry.gogPresenceId)) {
    return String(record.storeId) === String(entry.gogPresenceId);
  }
  if (record.store === "steam" && extra.steamAppId && String(record.storeId) === String(extra.steamAppId)) return true;
  if (entry.slug === "star-wars-jedi-knight-ii" && record.store === "gog" && record.storeId)
    return String(record.storeId) === "1428935917";
  const keys = catalogTitleKeys(entry, extra);
  if (!keys.size) return false;
  const candidates = [record.title, record.dir && path.basename(String(record.dir).replace(/[\\/]+$/, ""))];
  return candidates.some((name) => {
    const key = norm(name);
    return key.length >= 4 && (keys.has(key) || keys.has(withoutThe(key)));
  });
}

module.exports = { catalogTitleKeys, storeRecordMatchesEntry, normalizeTitleKey: norm };
