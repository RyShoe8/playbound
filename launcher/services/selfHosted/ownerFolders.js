// Only the main process obtains paths. Canceling either picker leaves Forge untouched.
const dependencies = new Map([
  ["team-fortress-2:tf2-classified", "Team Fortress 2 Dedicated Server (Steam 232250)"],
  ["triplea", "Temurin 25.0.5.1+2 Windows x64 JRE"],
]);

async function selectOwnerFolders(game, dialog) {
  const folders = [game.folder];
  if (dependencies.has(game.id)) folders.push(dependencies.get(game.id));
  const paths = [];
  for (const folder of folders) {
    const result = await dialog.showOpenDialog({
      title: "Select the " + folder + " folder", properties: ["openDirectory"],
    });
    if (result.canceled || !result.filePaths[0]) return null;
    paths.push(result.filePaths[0]);
  }
  return paths;
}
module.exports = { selectOwnerFolders };
