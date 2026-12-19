"use strict";

/**
 * gameControls.js
 *
 * Resolves keyboard, mouse, and controller controls for games in the catalog.
 * Bundles 160+ curated game control schemes from PlayBound's catalog batches,
 * Unknown games get guidance, never invented key or button assignments.
 */

let BUNDLED_CONTROLS = {};
try {
  BUNDLED_CONTROLS = require("./gameControlsData.json");
} catch {
  BUNDLED_CONTROLS = {};
}
const READY_CONTROLS = require("./readyGameControls.json");
const TESTING_CONTROLS = require("./testingGameControls.json");

const QUIT_HINTS_BY_SLUG = {
  "tmnt-rescue-palooza":
    "Press Escape on the host keyboard to leave the game or quit OpenBOR.",
  "x-men-arcade-remake":
    "Press Escape on the host keyboard to leave the game or quit OpenBOR.",
  "streets-of-rage-remake":
    "Press Escape on the host keyboard to leave the game or quit (Alt+F4 also works).",
  "dune-legacy":
    "Press Escape to leave the game or open the game menu.",
  "old-school-runescape":
    "Use in-game Logout or the close button to leave the game.",
  "hindstrike":
    "In RetroArch, open Quick Menu and choose Close Content to stop the game.",
  "hindstrike-homebrew-retroarch":
    "In RetroArch, open Quick Menu and choose Close Content to stop the game.",
  "visual-pinball-x":
    "Press Escape on the host keyboard for the in-game menu, then choose Quit.",
};

const STANDARD_CONTROLS_FALLBACK = {
  schemes: [],
  notes: "PlayBound has not documented this game's bindings yet. Check the game's controls menu or manual for its actual layout.",
};

function getGameControls(slug) {
  if (!slug) return null;
  const key = String(slug).trim().toLowerCase();
  return TESTING_CONTROLS[key] || BUNDLED_CONTROLS[key] || READY_CONTROLS[key] || null;
}

function resolveQuitHint(slug) {
  if (!slug) return "Press Escape to leave the game or exit to menu (Alt+F4 also works).";
  const key = String(slug).trim().toLowerCase();
  return (
    QUIT_HINTS_BY_SLUG[key] ||
    "Press Escape to leave the game or exit to menu (Alt+F4 also works)."
  );
}

function resolveControlsForGame(slug, catalogEntry = null, editionSlug = null) {
  // These editions replace the input layer. The GOG base game's controller
  // guidance is not a binding map for either fan project.
  if (slug === "mechwarrior-3" && editionSlug === "unmech3") return getGameControls("unmech3");
  if (slug === "resident-evil" && editionSlug && !["official", "base"].includes(editionSlug)) {
    return {
      schemes: [],
      notes: editionSlug === "shattered"
        ? "Set each player's controls in SHATTERED's launcher before starting the game. The original Resident Evil bindings do not describe this edition's multiplayer input."
        : "This Resident Evil edition has its own input settings. Check its controls menu; PlayBound has not verified an edition-specific binding map.",
    };
  }
  // Standalone engines can have an existing controls record under their
  // original game slug. Do not substitute the DOS interface for the remake.
  if (slug === "simcity-2000" && editionSlug === "opensc2k") return getGameControls(editionSlug);
  if (slug === "minecraft" && ["java", "minecraft-java"].includes(editionSlug)) {
    const controls = getGameControls(slug);
    return { schemes: (controls?.schemes || []).filter(row => row.scheme === "keyboard"),
      notes: "Vanilla Java Edition uses keyboard and mouse. Bedrock gamepad bindings do not apply." };
  }
  // 1. Entry controls if available
  if (catalogEntry?.controls && Array.isArray(catalogEntry.controls.schemes) &&
      (catalogEntry.controls.schemes.length > 0 || catalogEntry.controls.notes)) {
    return catalogEntry.controls;
  }

  // 2. Curated bundled controls
  const bundled = getGameControls(slug);
  if (bundled && Array.isArray(bundled.schemes) && (bundled.schemes.length > 0 || bundled.notes)) {
    return bundled;
  }

  // A missing record is not evidence of any particular device or key layout.
  return { ...STANDARD_CONTROLS_FALLBACK, schemes: [] };
}

module.exports = {
  getGameControls,
  resolveQuitHint,
  resolveControlsForGame,
  STANDARD_CONTROLS_FALLBACK,
  QUIT_HINTS_BY_SLUG,
};
