"use strict";
const { storeControllerRecipe } = require("./storeControllerPack");
/** Publisher declarations describe native support, never mapper verification. */
function storeControllerSupport(record) {
  const entry = storeControllerRecipe(record);
  if (entry?.strategy !== "native") return null;
  return { kind: "native", verified: false, inputStrategy: "native", source: entry.sources?.[0],
    hasControllerSupport: true,
    controllerSupport: entry.support === "partial" ? "Partial controller support" : "Controller supported",
    note: entry.notes };
}
module.exports = { storeControllerSupport };
