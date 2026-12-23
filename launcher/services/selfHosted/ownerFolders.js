// Only the main process obtains paths. Canceling any picker leaves Forge untouched.
const dependencies = new Map([
  ["team-fortress-2:tf2-classified", ["Team Fortress 2 Dedicated Server (Steam 232250)"]],
  ["team-fortress-2:open-fortress", ["Team Fortress 2 Dedicated Server (Steam 232250)", "open_fortress mod"]],
  ["triplea", ["Temurin 25.0.5.1+2 Windows x64 JRE"]],
]);

// Start in the exact installed edition when both the engine and edition
// markers are present. The user can override this or cancel, and the
// service still verifies the entire server package before installing.
const editions = new Map([
  ["arma-cold-war-assault-remastered:csla-ii", ["PoseidonServer.exe", "mods/@CSLA/mod.json"]],
  ["arma-cold-war-assault-remastered:fdfmod", ["PoseidonServer.exe", "mods/finmod/mod.json"]],
  ["soldier-of-fortune-platinum-edition:openmerc", ["openMerc-ded.exe", "openmerc/zz_openmerc.pak"]],
]);

async function installedFolder(id, resolveEdition) {
  const markers = editions.get(id);
  if (!markers || !resolveEdition) return;
  try {
    const folder = resolveEdition(...id.split(":"));
    const path = require("node:path");
    const fs = require("node:fs/promises");
    if (!path.isAbsolute(folder) || !(await fs.lstat(folder)).isDirectory()) return;
    for (const file of markers)
      if (!(await fs.lstat(path.join(folder, file))).isFile()) return;
    return folder;
  } catch {
    // Missing or inaccessible library. Leave folder selection to the owner.
  }
}

async function selectOwnerFolders(game, dialog, resolveEdition) {
  const suggested = await installedFolder(game.id, resolveEdition);
  const folders = [game.folder, ...(dependencies.get(game.id) ?? [])];
  const paths = [];
  for (const folder of folders) {
    const result = await dialog.showOpenDialog({
      ...(suggested && paths.length === 0 ? { defaultPath: suggested } : {}),
      title: (folders.length > 1 ? (paths.length + 1) + " of " + folders.length + " · " : "") +
        "Select the " + folder + " folder", properties: ["openDirectory"],
    });
    if (result.canceled || !result.filePaths[0]) return null;
    paths.push(result.filePaths[0]);
  }
  return paths;
}
module.exports = { selectOwnerFolders };
