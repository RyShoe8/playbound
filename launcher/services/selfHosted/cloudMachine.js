"use strict";
const { cli, store, provision } = require("./lightsail");
const { remotePilot } = require("./remote");
const { join } = require("node:path");

function cloudMachine({ app, launcherJson, getApiBase, orbit }) {
  // A preview cannot turn into a paid operation based on IPC or UI state.
  const live =
    !!orbit ||
    (!app.isPackaged &&
      process.argv.includes("--lightsail-live") &&
      process.env.PLAYBOUND_LIGHTSAIL_LIVE === "1" &&
      !process.env.PLAYBOUND_SMOKE_ROOT);
  const send = async (...args) => {
    if (new URL(getApiBase()).origin !== "https://playbound.club")
      throw Error("Unexpected PlayBound origin.");
    const res = await launcherJson(...args);
    if (!res || res.error)
      throw Error(res?.error || "Self-Hosted access is unavailable.");
    return res;
  };
  const options = live
    ? {
        aws: orbit?.aws ?? cli(),
        probe: (ip, port) =>
          require("./arenaReachability").checkOpenArena(
            ip,
            undefined,
            3000,
            port,
          ),
        installExisting: require("./remote").installExisting,
        record:
          orbit?.record ??
          store(join(app.getPath("userData"), "lightsail-pilot.json")),
        api: (body) =>
          send("/api/hosting/self-hosted", { method: "POST", body }),
        release: orbit?.release ?? {
          digest: process.env.PB_HOST_SHA256,
          signer: process.env.PB_HOST_SIGNER,
          url: process.env.PB_HOST_URL,
        },
        run: remotePilot(send, "unused").run,
        async approve(d, port, next, previous, protocol, endpoints) {
          const { response } = await require("electron").dialog.showMessageBox({
            type: "warning",
            buttons: ["Cancel", "Apply access"],
            defaultId: 0,
            cancelId: 0,
            message:
              "Update Orbit game access for " + (endpoints || protocol + " " + port) + "?",
            detail:
              d.name +
              " · " +
              d.account +
              " · " +
              d.region +
              "\nCurrent IPs · " +
              (previous.join(", ") || "Closed") +
              "\nNew IPs · " +
              (next.join(", ") || "Closed") +
              "\nAnyone using these addresses can reach this game until removed, even after the party ends.",
          });
          return response === 1;
        },
        async confirm(d, remove = false, missing = false) {
          const action = d.imported
            ? remove
              ? "Disconnect existing instance"
              : "Install on existing instance"
            : missing
              ? "Release reservation"
              : remove
                ? "Delete instance"
                : "Deploy paid instance";
          const detail = d.imported
            ? remove
              ? "Only PlayBound access is removed. The instance, files, running games and AWS charges remain."
              : "Install OpenArena, Teeworlds, Luanti (Minetest Game), OpenRA and its supported editions, OpenHV, OpenE2140, Hedgewars, Freeciv, Hurry Curry!, FlightGear (built with CMake and G++), Terraria, Factorio, Red Eclipse, Xonotic, Hypersomnia, AssaultCube, SuperTuxKart, The Battle for Wesnoth, YSoccer, Mindustry, BZFlag, OpenTTD, DDNet and background services via your trusted Ubuntu SSH connection. Steam games such as Valheim, Rust and Satisfactory download from Steam when you first start them. Renegade X and Firestorm download from Totem Arts and GitHub, and Renegade X also uses DirectX files from Microsoft. Games made for Windows run through Wine. Installing SteamCMD accepts the Steam Subscriber Agreement at store.steampowered.com/subscriber_agreement. Choose a dedicated machine with no existing workloads. The firewall stays unchanged. Check UDP 27960 before inviting players."
            : missing
              ? "AWS returned no instance. Verify the console first. Releasing this reservation does not cancel AWS charges."
              : remove
                ? "This permanently deletes this machine and its local worlds. Export first. Snapshots and other AWS services may still be billed."
                : "AWS will bill this account until the instance is deleted, even if stopped. Additional charges may apply. " +
                  (d.os === "windows"
                    ? "Game ports on Windows. " + ["tcp","udp"].map(protocol=>protocol.toUpperCase()+" "+require("./windowsServers").endpoints.filter(rule=>rule.protocol===protocol).map(rule=>rule.port).join(", ")).join(". ")
                    : "OpenArena, Teeworlds, Luanti, OpenRA and its supported editions, OpenHV, OpenE2140, Hedgewars, Freeciv, Hurry Curry!, FlightGear (built with CMake and G++), Terraria, Factorio, Red Eclipse, Xonotic, Hypersomnia, AssaultCube, SuperTuxKart, The Battle for Wesnoth, YSoccer, Mindustry, BZFlag, OpenTTD and DDNet will be installed. Steam games such as Valheim, Rust and Satisfactory download from Steam when you first start them. Renegade X and Firestorm download from Totem Arts and GitHub, and Renegade X also uses DirectX files from Microsoft. Games made for Windows run through Wine. Installing SteamCMD accepts the Steam Subscriber Agreement at store.steampowered.com/subscriber_agreement. Initially only UDP 27960 is allowed") +
                  " from " +
                  d.ip +
                  ".";
          const answer = await require("electron").dialog.showMessageBox({
            type: "warning",
            buttons: ["Cancel", action],
            cancelId: 0,
            defaultId: 0,
            title: "PlayBound Self-Hosted",
            message: action + " on AWS account " + d.account + "?",
            detail: [
              d.name,
              d.image + " / " + d.zone,
              d.imported
                ? d.address + " / Existing AWS billing"
                : d.plan.ram + " GB RAM / US$" + d.plan.usd + " per month",
              detail,
            ].join("\n"),
          });
          if (answer.response !== 1) return false;
          if (orbit) await orbit.check();
          return true;
        },
      }
    : require("./cloudPreview").previewProvider();
  const provider = provision(options);
  return {
    remote: true,
    cloud: true,
    preview: !live,
    dispatch: provider.dispatch,
    async installed() {
      return (await options.record.read())?.stage === "connected";
    },
    async install() {
      throw Error("Finish connecting the instance first.");
    },
    async disconnect() {
      throw Error("Manage this machine through the Lightsail section.");
    },
    async command(action) {
      const d = await options.record.read();
      if (d?.stage !== "connected")
        throw Error("Refresh the deployment before managing this machine.");
      const result = await options.run(d.id, action);
      if (!result) throw Error("The machine did not return a game status.");
      return {
        ip: d.address,
        maps: Array.from({ length: 7 }, (_, i) => "oa_dm" + (i + 1)),
        rooms: result.online
          ? [{ ...result, state: "online", port: 27960, log: "" }]
          : [],
      };
    },
  };
}
module.exports = { cloudMachine };
