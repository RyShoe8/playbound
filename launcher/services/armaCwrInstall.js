"use strict";
const fs = require('node:fs/promises');
const path = require('node:path');
const { remasteredRoot, launchInfo } = require('./armaCwr');

// Windows temp folders and install roots can be junctions or use 8.3 aliases.
// Resolve the existing ancestor even when the edition directory is still new.
async function canonicalDestination(directory) {
  try { return await fs.realpath(directory); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    const parent = path.dirname(directory);
    if (parent === directory) throw error;
    return path.join(await canonicalDestination(parent), path.basename(directory));
  }
}

/** Build an edition beside its destination. A failed download/extraction must
 * never erase the installed edition or modify the user's retail copy. */
async function installCwrEdition({ sourceDir, gameDir, edition, extractOverlay, platform = process.platform }) {
  const source = await fs.realpath(remasteredRoot({ dir: sourceDir }, platform));
  const target = path.resolve(gameDir);
  const canonicalTarget = await canonicalDestination(target);
  const inside = (parent, child) => { const rel = path.relative(parent, child); return !rel || (!rel.startsWith('..' + path.sep) && rel !== '..' && !path.isAbsolute(rel)); };
  if (inside(source, canonicalTarget) || inside(canonicalTarget, source)) throw new Error('The ARMA edition must have its own install directory, separate from the retail game.');
  await fs.mkdir(path.dirname(target), { recursive: true });
  const stage = await fs.mkdtemp(path.join(path.dirname(target), '.cwr-install-'));
  const next = path.join(stage, 'game');
  const previous = path.join(stage, 'previous');
  let movedPrevious = false;
  try {
    await fs.cp(source, next, { recursive: true, filter: (file) => {
      const first = path.relative(source, file).split(path.sep)[0].toLowerCase();
      return !['mods', 'workshop', '.playbound-cwr'].includes(first);
    } });
    await extractOverlay(next);
    launchInfo({ dir: next }, edition, [], platform);
    if (platform === 'linux') for (const binary of ['PoseidonGame', 'PoseidonServer']) await fs.chmod(path.join(next, binary), 0o755);
    try { await fs.lstat(target); movedPrevious = true; } catch (error) { if (error.code !== 'ENOENT') throw error; }
    if (movedPrevious) await fs.rename(target, previous);
    try { await fs.rename(next, target); }
    catch (error) {
      if (movedPrevious) { await fs.rename(previous, target); movedPrevious = false; }
      throw error;
    }
    // The replacement has been validated and committed. Only launcher-owned
    // staging data is removed; source and destination paths are never rm'd.
    await fs.rm(stage, { recursive: true, force: true }).catch(error => {
      console.warn(`[arma-install] Installed successfully; could not remove staging directory ${stage}: ${error.code || 'cleanup failed'}`);
    });
    return launchInfo({ dir: target }, edition, [], platform);
  } catch (error) {
    // Retain the backup if a failed rollback needs manual recovery.
    if (!movedPrevious) await fs.rm(stage, { recursive: true, force: true }).catch(() => {});
    throw error;
  }
}
module.exports = { installCwrEdition };
