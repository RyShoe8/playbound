import { bindGamePartyButton } from "../gamePartyAction.js";
import { api, setStatus } from "../shared.js";
import { renderServerManager } from "./serverManager.js";
export async function mountLocalMachine(host, { escapeHtml, back }) {
  if (!(await window.playbound.localHostRequest?.({ op: "enabled" }))) return;
  const call = async (op, map) => {
    const result = await window.playbound.localHostRequest({ op, map });
    if (result?.error) throw Error(result.error);
    return result;
  };
  const panel = document.createElement("section");
  panel.className = "site-panel site-pad pb-host-setup";
  host.before(panel);
  panel.innerHTML =
    '<p class="site-eyebrow">PlayBound Forge · Local pilot</p><h2>OpenArena on this PC</h2><p role="status">Checking your machine…</p><div class="workspace-actions"><button class="btn-primary" disabled>Connect this PC</button></div>';
  const status = panel.querySelector("p[role=status]");
  const button = panel.querySelector("button");
  const { alias, native, cloud, forge } = await call("destination");
  if (forge)
    panel.querySelector(".site-eyebrow").textContent = "PlayBound Forge";
  if (native) panel.querySelector("h2").textContent = "OpenArena on Windows";
  if (alias) {
    panel.querySelector(".site-eyebrow").textContent =
      "PlayBound Forge · Private VPS pilot";
    panel.querySelector("h2").textContent = "OpenArena · " + alias;
  }
  const extras = document.createElement("div");
  extras.className = "workspace-actions";
  panel.append(extras);
  async function approve(label, detail) {
    const dialog = document.createElement("dialog");
    dialog.className = "site-panel site-pad pb-host-setup";
    const title = document.createElement("h2");
    title.id = "pb-host-confirm";
    title.textContent = label + "?";
    dialog.setAttribute("aria-labelledby", title.id);
    const message = document.createElement("p");
    message.textContent = detail;
    const actions = document.createElement("div");
    actions.className = "workspace-actions";
    for (const text of ["Cancel", label]) {
      const b = document.createElement("button");
      b.className = text === label ? "btn-primary" : "btn-secondary";
      b.textContent = text;
      b.onclick = () => dialog.close(text);
      actions.append(b);
    }
    dialog.append(title, message, actions);
    panel.append(dialog);
    return new Promise((resolve) => {
      dialog.onclose = () => {
        resolve(dialog.returnValue === label);
        dialog.remove();
      };
      dialog.showModal();
    });
  }
  function action(label, op, warning) {
    const item = document.createElement("button");
    item.className = "btn-secondary";
    item.textContent = label;
    extras.append(item);
    item.onclick = async () => {
      if (warning && !(await approve(label, warning))) return;
      panel
        .querySelectorAll("button")
        .forEach((node) => (node.disabled = true));
      status.textContent = label + "…";
      try {
        const result = await call(op);
        if (op === "party") {
          status.textContent =
            "Local test party ready · " +
            result.endpoint.host +
            ":" +
            result.endpoint.port +
            " · No invitations sent";
          item.remove();
          action("End test party", "endParty");
        } else await check();
      } catch (error) {
        status.textContent = error.message;
      } finally {
        panel
          .querySelectorAll("button")
          .forEach((node) => (node.disabled = false));
      }
    };
  }
  async function manage() {
    const container = panel.parentElement;
    if (!container) return;
    container.replaceChildren(panel);
    await renderServerManager(panel, "local-openarena", {
      back,
      escapeHtml,
      request: async (path, method, body) => {
        if (path.endsWith("/maps"))
          return body ? call("change", body.map) : call("maps");
        if (path.endsWith("/logs")) return call("logs");
        if (path.endsWith("/action")) return call(body.action);
        if (path.endsWith("/local-openarena") && !method)
          return call("overview");
        throw Error("Unavailable for this machine.");
      },
    });
  }
  if (cloud) {
    const { mountLightsail } = await import("./lightsail.js");
    await mountLightsail(panel, manage);
    return;
  }
  async function check() {
    button.disabled = true;
    extras.replaceChildren();
    try {
      const info = await call("overview");
      if (info.connected) {
        status.textContent = info.server.online
          ? "Running · " + info.server.host + ":" + info.server.port
          : info.control.status.error ||
            "Connected · " + info.control.status.status;
        button.textContent = "Manage OpenArena";
        if (!alias && !forge && info.server.online)
          action("Start test party", "party");
        if (alias && info.server.online) {
          const start = document.createElement("button");
          start.className = "btn-secondary";
          extras.append(start);
          bindGamePartyButton(start, {
            gameSlug: info.server.gameSlug,
            title: info.server.gameTitle,
            navigate: (view) => api.navigateTo(view),
            report: (text) => {
              status.textContent = text;
            },
            bridge: {
              createParty: async (opts) => {
                const result = await window.playbound.createParty({
                  ...opts,
                  hostMode: "public",
                  wantVoice: false,
                });
                if (result?.existing || result?.error || !result?.party?.id)
                  return result;
                if (result.party.hostMode !== "public")
                  throw Error("Open Friends to review the party connection.");
                const selected = await window.playbound.setPartyPublicServer(
                  result.party.id,
                  {
                    id: info.server.host + ":" + info.server.port,
                    host: info.server.host,
                    port: info.server.port,
                    name: info.server.name,
                    protected: false,
                  },
                );
                if (!selected?.party?.id)
                  throw Error(
                    selected?.error ||
                      "Party created. Check the selected server in Friends.",
                  );
                return selected;
              },
            },
          });
        }
        action(
          "Disconnect",
          "disconnect",
          forge
            ? "Remove this PC from My Servers? OpenArena and the service keep running."
            : alias
              ? "Revoke access to the VPS? OpenArena keeps running. You will need to pair again."
              : "Disconnect this pilot session? The server keeps running. Your test party will end.",
        );
        if (!alias)
          action(
            "Repair agent",
            "repair",
            native
              ? "Verify the Windows files and restart this service? This briefly interrupts the server. Your selected map will be restored."
              : "Repair and restart the Ubuntu agent? Connected players will be disconnected.",
          );
        if (!alias && info.control.status.status === "stopped")
          action(
            "Uninstall agent",
            "uninstall",
            native
              ? "Remove the Windows pilot service? Windows will ask for administrator approval. Installed engine and game files are removed. Local settings stay."
              : "Remove the PlayBound service? Ubuntu, game files and saved data will stay on disk.",
          );
        button.onclick = () =>
          manage().catch((error) => {
            status.textContent = error.message;
          });
      } else {
        status.textContent = forge
          ? "Install the signed PlayBound service on this PC and start OpenArena. Windows will ask for administrator approval. Downloads OpenArena, Teeworlds, OmegA, DDNet and seven OpenRA-based servers from SourceForge, GitHub and ddnet.org. Allow 15 GB for setup. SuperTuxKart uses UDP 2759, Luanti uses UDP 30000, OpenRCT2 uses TCP 11753 and RimWorld Together uses TCP 25590. Mindustry and YSoccer use private Java and TCP and UDP ports 6567 and 24500. Strategy lobbies use TCP 1234, 1255, 1275, 1295, 1315, 1335 or 1355 when started. The service starts at boot and uses UDP 27969 on all interfaces. Teeworlds uses UDP 8303 and DDNet uses UDP 28460 when started. No firewall rules change."
          : native
            ? "Install the native Windows service for this PC only. Approve PlayBoundPilot.exe (unsigned test build) in Windows. Starts automatically at boot. Downloads OpenArena, Teeworlds, DDNet, OmegA, SuperTuxKart, Luanti, OpenRCT2, RimWorld Together, YSoccer, Mindustry, private Java and seven OpenRA-based servers (allow 15 GB for setup) if needed. No firewall changes."
            : "Install Ubuntu 24.04 in a separate WSL instance on D: and start OpenArena. About 810 MB to download. No cloud charges.";
        button.textContent = "Install and start";
        if (alias) {
          status.textContent =
            "Install the PlayBound service, OpenArena, Teeworlds, Luanti (Minetest Game), OpenRA and its supported editions, OpenHV, OpenE2140, Hedgewars, Freeciv, FlightGear (built with CMake and G++), Hurry Curry!, Terraria, Factorio, Hypersomnia, Xonotic, Red Eclipse, AssaultCube, SuperTuxKart, The Battle for Wesnoth, YSoccer, Mindustry, BZFlag, OpenTTD and DDNet and Java 21 using Ubuntu, Debian and verified publisher downloads. Allow 20 GiB of free disk space. Start OpenArena on UDP 27960. Teeworlds uses UDP 8303, SuperTuxKart uses UDP 2759, Luanti uses UDP 30000, DDNet uses UDP 28460, AssaultCube uses UDP 28763, SuperTuxKart uses UDP 2759, Wesnoth uses TCP 15000, YSoccer and Mindustry use TCP and UDP 24500 and 6567, Hedgewars uses TCP 46631, Freeciv uses TCP 5556, and BZFlag and OpenTTD use TCP and UDP 5155 and 3979 respectively. Valheim, Palworld, Rust, Project Zomboid and 7 Days to Die download from Steam when you first start them. Installing SteamCMD accepts the Steam Subscriber Agreement at store.steampowered.com/subscriber_agreement. Check the selected room’s port before inviting friends. No firewall rules will be changed.";
          button.textContent = "Connect VPS and start OpenArena";
        }
        if (forge && !info.disconnected)
          action(
            "Update or repair service",
            "repair",
            "Reinstall the current signed service and verify game files? This may interrupt running games.",
          );
        if (info.disconnected) {
          if (forge)
            action(
              "Uninstall service",
              "uninstall",
              "Remove the Windows service after stopping all rooms? Installed engine and game files are removed. Local settings stay.",
            );
          status.textContent =
            "PlayBound is disconnected. Your game server can still be running.";
          button.textContent = "Reconnect";
          button.onclick = async () => {
            button.disabled = true;
            try {
              await call("reconnect");
              await check();
            } catch (error) {
              status.textContent = error.message;
            } finally {
              button.disabled = false;
            }
          };
          return;
        }
        button.onclick = async () => {
          if (!(await approve("Install and start", status.textContent))) return;
          button.disabled = true;
          panel.setAttribute("aria-busy", "true");
          status.textContent = "Preparing your server…";
          setStatus("Forge · Preparing OpenArena…");
          let preparing = true;
          const timer = setInterval(async () => {
            const info = await call("progress").catch(() => null);
            if (preparing && info?.progress) {
              status.textContent = info.progress;
              setStatus("Forge · " + info.progress);
            }
          }, 1000);
          try {
            await call("connect");
            preparing = false;
            setStatus("Forge · OpenArena is ready");
            await manage();
          } catch (error) {
            setStatus("Forge · " + error.message);
            status.textContent = error.message;
            button.disabled = false;
          } finally {
            preparing = false;
            panel.removeAttribute("aria-busy");
            clearInterval(timer);
          }
        };
      }
    } catch (error) {
      status.textContent = error.message;
      button.textContent = "Retry connection";
      if (forge)
        action(
          "Disconnect this PC",
          "disconnect",
          "Revoke PlayBound access to this service? Your game and files stay on this PC.",
        );
      if (forge)
        action(
          "Update or repair service",
          "repair",
          "Reinstall the current signed service and verify game files? This may interrupt running games.",
        );
      if (!alias && !forge)
        action(
          "Repair agent",
          "repair",
          "Reinstall the PlayBound service in its test instance? This may interrupt active games.",
        );
      button.onclick = check;
    } finally {
      button.disabled = false;
    }
  }
  await check();
}
