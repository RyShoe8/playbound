const MUTATIONS = new Set(["choose-world", "snapshot", "restore", "upload", "download", "after-play"]);

// Editions can share a save directory, so serialize by game, not edition.
function createSaveOperationGuard({ isRunning }) {
  const saving = new Set();
  const launching = new Set();
  function busy(code, message) {
    return Object.assign(new Error(message), { code });
  }
  return {
    isBusy(slug) { return saving.has(slug) || launching.has(slug) || Boolean(isRunning(slug)); },
    beginLaunch(slug) {
      if (saving.has(slug)) throw busy("SAVE_OPERATION_BUSY", "Wait for this game's save operation to finish, then play again.");
      if (launching.has(slug)) throw busy("SAVE_GAME_RUNNING", "This game is already starting.");
      launching.add(slug);
      return () => launching.delete(slug);
    },
    wrap(operation, handler) {
      if (!MUTATIONS.has(operation)) return handler;
      return async (event, slug, ...args) => {
        if (launching.has(slug) || isRunning(slug)) {
          throw busy("SAVE_GAME_RUNNING", "Close the game before backing up or restoring saves.");
        }
        if (saving.has(slug)) throw busy("SAVE_OPERATION_BUSY", "Wait for this game's other save operation to finish, then retry.");
        saving.add(slug);
        try { return await handler(event, slug, ...args); }
        finally { saving.delete(slug); }
      };
    },
  };
}

module.exports = { createSaveOperationGuard };
