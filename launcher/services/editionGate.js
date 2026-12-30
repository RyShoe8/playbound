"use strict";

function needsBase(ed) {
  if (!ed || ed.virtual || ed.editionSlug === "official") return false;
  const recipe = ed.installConfig?.playbound_installer;
  if (recipe?.requiresBaseDir || recipe?.kind?.startsWith("locate-then-")) return true;
  // Original media is imported by the publisher, not a PC base installation.
  if (require("./launchFixes/javaClasspath").mediaRecipe(ed)) return false;
  if (typeof ed.requiresBaseGame === "boolean") return ed.requiresBaseGame;
  // Older feeds did not send the standalone flag. Never assume an unknown
  // community build can install into an empty folder.
  return !ed.isStandalone && ed.editionType !== "official" &&
    !["base","__base__"].includes(ed.editionSlug) && ed.installMethod !== "browser";
}

function basePresent(ed, entries) {
  const keys = new Set(["official","base","default","__base__",...(ed.baseEditionSlugs || [])]);
  if (ed.gameSlug === "daggerfall") keys.add("classic-dos");
  return entries.some(row => row.exe && !row.pending && keys.has(row.editionSlug || "official") &&
    row.editionSlug !== ed.editionSlug);
}

function assertReady(ed, entries) {
  if (needsBase(ed) && !basePresent(ed, entries)) {
    throw new Error(`Install ${ed.gameTitle || "the base game"} first. If already installed, use Add to Library on the base game page to locate it, then retry this edition.`);
  }
}

module.exports = { needsBase, basePresent, assertReady };
