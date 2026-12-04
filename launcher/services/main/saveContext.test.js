"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const path = require("node:path");
const saveLocations = require("../saveLocations");

const originalLoad = Module._load;
let saveContextFor;
const documents = path.resolve("redirected-documents");
const fixes = { saves: { win32: { path: "%DOCUMENTS%/My Games/Example/saves", verified: "test" } } };
try {
  Module._load = function(request, parent, isMain) {
    if (parent?.filename?.endsWith("processes.js")) {
      if (request === "electron") return { app: { getPath: name => name === "documents" ? documents : path.resolve("user-data") } };
      if (request === "./core") return {
        loadState: () => ({ example: { editionSlug: "custom", editions: { custom: { dir: path.resolve("game"), editionFixes: fixes } } } }),
        ensureGameInstallRecord: value => value,
      };
    }
    return originalLoad.call(this, request, parent, isMain);
  };
  ({ saveContextFor } = require("./processes"));
} finally {
  Module._load = originalLoad;
}

test("save operations resolve catalog paths under the OS Documents folder", () => {
  saveLocations.setCatalogResolver((_slug, context) => context.editionFixes);
  const context = saveContextFor("example", "custom");
  assert.equal(context.documents, documents);
  assert.equal(context.editionFixes, fixes);
  assert.equal(saveLocations.saveDirFor("example", { ...context, platform: "win32" }), path.join(documents, "My Games", "Example", "saves"));
});
