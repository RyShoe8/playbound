"use strict";

const { promptComponent } = require("./setupComponents");

/** Keep the queued game install pending while the player sets up Linux support. */
async function ensureFlatpak({ check, ask, openExternal, signal, title = "this game" }) {
  const cancelled = () => {
    const error = new Error("Flatpak setup cancelled. Your game has not been installed.");
    error.code = "INSTALL_CANCELLED";
    return error;
  };
  const guard = () => { if (signal?.aborted) throw cancelled(); };
  guard();
  if (await check()) { guard(); return; }
  const component = promptComponent("flatpak");
  let opened = false;
  let missing = false;
  for (;;) {
    guard();
    const answer = await ask({
      title: "PlayBound setup: Flatpak", eyebrow: "Game setup", icon: "runtime", type: "info",
      message: `Set up Flatpak to install ${title}`,
      detail: missing
        ? "PlayBound still can't find Flatpak. Finish the steps for your Linux distribution, then check again. If the guide requires a restart, cancel this install and return afterward."
        : "This game uses Flatpak, a Linux app installer. Follow the official setup guide for your distribution, then return here. PlayBound will check the setup and continue your game installation.",
      component,
      points: ["Only needed once for games that use Flatpak.", "Game files and shared runtimes use your Linux user storage.", "Your Linux software manager may ask for your administrator password."],
      buttons: opened ? ["Check and continue", "Open setup guide", "Cancel install"] : ["Set up Flatpak", "Cancel install"],
      defaultId: 0, cancelId: opened ? 2 : 1,
    });
    guard();
    if (answer.response === (opened ? 2 : 1)) throw cancelled();
    if (opened && answer.response === 0) {
      if (await check()) { guard(); return; }
      missing = true;
    } else if ((!opened && answer.response === 0) || (opened && answer.response === 1)) {
      await openExternal(component.url, { skipUtm: true });
      opened = true;
    } else throw cancelled();
  }
}

module.exports = { ensureFlatpak };
