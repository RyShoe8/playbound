"use strict";

// Closed-game, pinned-runtime selectors. Catalog data selects a reviewed
// capability; it cannot supply code, registry keys or arbitrary probe commands.
const CAPABILITIES = Object.freeze(["julius-root", "syndwars-root", "bio-crisis-save-root", "solarus-root"]);
function bindNativeSaveRoot(selector, contextFor, dependencies = {}) {
  switch (selector?.requires) {
    case "julius-root":
      return require("./juliusSaveRoot").bindJuliusSaveRoot(selector.path, contextFor);
    case "syndwars-root":
      return require("./syndwarsSaveRoot").bindSyndwarsSaveRoot(selector.path, contextFor, {
        readRegistry: dependencies.readSyndwarsRegistry,
      });
    case "bio-crisis-save-root":
      return require("./bioCrisisSaveRoot").bindBioCrisisSaveRoot(selector, contextFor);
    case "solarus-root":
      return require("./solarusSaveRoot").bindSolarusSaveRoot(selector.path, contextFor);
    default: return null;
  }
}
module.exports = { CAPABILITIES, bindNativeSaveRoot };
