"use strict";
const coverage = require("./inputEngine/store-controller-coverage.json");

/** Store declarations are capabilities, never verification of an input-emulation profile. */
function storeControllerSupport(record) {
  if (!record) return null;
  const entry = coverage.entries.find(item => {
    if (item.store !== record.store) return false;
    if (item.store === "steam") return item.storeId === String(record.storeId);
    // Epic AppName is an executable/artifact ID, not a storefront offer ID.
    if (item.store === "epic") return Boolean(record.storeNamespace && record.storeItemId) &&
      item.namespace === record.storeNamespace && item.itemIds?.includes(record.storeItemId);
    return false;
  });
  if (!entry || entry.support === "unknown" || (entry.type && entry.type !== "game")) return null;
  return { kind: "native", verified: false, inputStrategy: "native", source: entry.source,
    hasControllerSupport: true,
    controllerSupport: entry.support === "partial" ? "Partial controller support" : "Controller supported",
    note: "Controller support declared by the store. Uses the game's own bindings; PlayBound does not overwrite them." };
}
module.exports = { storeControllerSupport };
