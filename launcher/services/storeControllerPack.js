"use strict";
const pack = require("./inputEngine/store-controller-pack.json");
const normalize = value => String(value || "").replace(/[™®]/g, "").normalize("NFKC").trim().toLowerCase();
function storeControllerRecipe(record) {
  if (!record) return null;
  return pack.entries.find(({ selector }) => {
    if (selector.store !== record.store) return false;
    if (record.store === "steam") return selector.storeId === String(record.storeId);
    if (record.store === "epic") return Boolean(record.storeNamespace && record.storeItemId) &&
      selector.namespace === record.storeNamespace && selector.itemIds?.includes(record.storeItemId);
    return record.store === "ea" && selector.titles?.some(title => normalize(title) === normalize(record.title));
  }) || null;
}
module.exports = { storeControllerRecipe };
