"use strict";

const fs = require("fs");
const fsp = require("fs/promises");

/**
 * Delete a runtime PlayBound downloaded for itself.
 *
 * Renamed first: Windows refuses to rename a folder holding a running program,
 * so a runtime that is in use is left whole instead of being half deleted.
 */
async function removeRuntimeFolder(folder) {
  if (!fs.existsSync(folder)) return;
  const doomed = `${folder}.removing-${Date.now()}`;
  await fsp.rename(folder, doomed);
  await fsp.rm(doomed, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 });
}

module.exports = { removeRuntimeFolder };
