"use strict";
const fs = require("node:fs/promises");
const { join } = require("node:path");
const { homedir } = require("node:os");
function choices(input) {
  const names = new Set();
  for (const line of input.split(/\r?\n/)) {
    const match = /^\s*Host\s+([^#]+)\s*(?:#.*)?$/i.exec(line);
    for (const alias of match?.[1].trim().split(/\s+/) || []) {
      if (/^[a-zA-Z0-9][a-zA-Z0-9.-]{0,100}$/.test(alias)) names.add(alias);
    }
  }
  return [...names].sort();
}
// Keep SSH settings in the main process. Only the owner can pick a destination.
function trustedInstaller(
  api,
  {
    read = () => fs.readFile(join(homedir(), ".ssh", "config"), "utf8"),
    prompt = (opts) => require("electron").dialog.showMessageBox(opts),
    upgrade = require("./remote").upgradeTrusted,
    connect = require("./remote").connectTrusted,
  } = {},
) {
  let busy = false;
  return async (id = null, remove = false) => {
    if ((remove === true && !id) || typeof remove !== "boolean")
      return { error: "Select a machine." };
    if (busy) return { error: "A connection is already in progress." };
    busy = true;
    try {
      const account = await api("/api/hosting/self-hosted", {
        method: "POST",
        body: { op: "list" },
      });
      const existing =
        id &&
        account?.machines?.find(
          (m) =>
            m.id === id &&
            m.pairedAt &&
            !m.cloud &&
            m.capabilities?.basePort !== 27969,
        );
      if (id && !existing)
        return { error: "Select a connected Ubuntu machine." };
      if (
        !existing &&
        (!account?.forgeEnrollment ||
          !(account.limit > account.machines.length))
      )
        return { error: "Check Forge access and available machine slots." };
      const config = await read().catch(() => "");
      const names = choices(config);
      if (!names.length)
        return {
          error:
            "No saved connections. Set up a trusted OpenSSH host in your SSH config with key access and passwordless sudo first.",
        };
      let alias;
      for (let i = 0; i < names.length; i += 5) {
        const batch = names.slice(i, i + 5);
        const { response } = await prompt({
          message: "Choose an Ubuntu 24.04 server",
          detail: existing
            ? "Choose the original SSH connection for " +
              existing.name +
              ". The machine ID must match."
            : "Saved SSH addresses on this computer. Only select a clean x64 server you manage. The server’s trusted key will be checked before installation.",
          buttons: [
            "Cancel",
            ...batch,
            ...(i + 5 < names.length ? ["More servers"] : []),
          ],
          defaultId: 0,
          cancelId: 0,
          noLink: true,
        });
        if (response <= 0) return { cancelled: true };
        if (batch[response - 1]) {
          alias = batch[response - 1];
          break;
        }
      }
      if (!alias) return { cancelled: true };
      const { response } = await prompt({
        type: "question",
        message: remove
          ? "Uninstall Forge from " + alias + "?"
          : existing
            ? "Update Forge on " + alias + "?"
            : "Set up Forge on " + alias + "?",
        detail: remove
          ? "Stop all rooms first. This removes both PlayBound services, agent files and machine credentials and releases this slot. Game packages, service accounts and room settings stay. Provider billing continues."
          : existing
            ? "Install Luanti (Minetest Game), OpenRA and its supported editions, OpenHV, OpenE2140, Hedgewars, Freeciv, Hurry Curry!, FlightGear (built with CMake and G++), Terraria, Factorio, Red Eclipse, Xonotic, Hypersomnia, AssaultCube, SuperTuxKart, The Battle for Wesnoth, YSoccer, Mindustry, BZFlag, OpenTTD and DDNet if missing and restart the agent and connector using sudo. Steam games such as Valheim, Rust and Satisfactory download from Steam when you first start them. Renegade X and Firestorm download from Totem Arts and GitHub, and Renegade X also uses DirectX files from Microsoft. Games made for Windows run through Wine. Installing SteamCMD accepts the Steam Subscriber Agreement at store.steampowered.com/subscriber_agreement. This interrupts active games. Your saved settings and machine slot are kept."
            : "Uses sudo to install OpenArena, Teeworlds, Luanti (Minetest Game), OpenRA and its supported editions, OpenHV, OpenE2140, Hedgewars, Freeciv, Hurry Curry!, FlightGear (built with CMake and G++), Terraria, Factorio, Red Eclipse, Xonotic, Hypersomnia, AssaultCube, SuperTuxKart, The Battle for Wesnoth, YSoccer, Mindustry, BZFlag, OpenTTD, DDNet, two service accounts and background services that start after reboot. Steam games such as Valheim, Rust and Satisfactory download from Steam when you first start them. Renegade X and Firestorm download from Totem Arts and GitHub, and Renegade X also uses DirectX files from Microsoft. Games made for Windows run through Wine. Installing SteamCMD accepts the Steam Subscriber Agreement at store.steampowered.com/subscriber_agreement. One machine slot will be used. Firewall rules stay unchanged. Closing PlayBound won’t stop your server or rental charges.",
        buttons: [
          "Cancel",
          remove
            ? "Uninstall and disconnect"
            : existing
              ? "Update and restart"
              : "Install and connect",
        ],
        defaultId: 0,
        cancelId: 0,
      });
      if (response !== 1) return { cancelled: true };
      if (config !== (await read()))
        return {
          error: "SSH configuration changed. Choose your server again.",
        };
      if (existing) await upgrade(api, alias, id, remove);
      else await connect(api, alias);
      return { ok: true };
    } catch {
      return {
        error: remove
          ? "Check machine status. Stop all rooms before removal. If the services are gone, disconnect the machine to release the slot."
          : id
            ? "Couldn’t confirm the update. Check the original SSH connection, sudo access and service status."
            : "Couldn’t confirm setup. Refresh My Servers before retrying. Check the SSH key, passwordless sudo, clean Ubuntu 24.04 x64 installation and at least 20 GiB free.",
      };
    } finally {
      busy = false;
    }
  };
}
module.exports = { choices, trustedInstaller };
