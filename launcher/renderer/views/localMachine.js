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
  host.after(panel);
  panel.innerHTML =
    '<p class="site-eyebrow">PlayBound Forge · Local pilot</p><h2>OpenArena on this PC</h2><p role="status">Checking your machine…</p><div class="workspace-actions"><button class="btn-primary" disabled>Connect this PC</button></div>';
  const status = panel.querySelector("p[role=status]");
  const button = panel.querySelector("button");
  const { alias, native, cloud, forge, setup } = await call("destination");
  if (forge) panel.querySelector(".site-eyebrow").textContent = "PlayBound Forge";
  const space = setup ? "Allow " + setup.space + " for setup." : "";
  const canStage = !forge || setup?.currentRelease === true;
  const repairWarning =
    "Verify the game files and update the Windows service? Stop all rooms first. " +
    space + " Windows will ask for administrator approval.";
  function packageDetails() {
    const details = document.createElement("details");
    const summary = document.createElement("summary");
    summary.textContent = "Included in setup · " + setup.gameCount + " games · " + setup.titles.length + " configurations";
    const runtime = document.createElement("p");
    runtime.textContent = "PlayBound verifies downloads and uses a private archive reader. Games that need Java, .NET, Python or Microsoft XNA get private runtime files. The service starts with Windows. No firewall rules change.";
    const games = document.createElement("p");
    games.textContent = setup.titles.join(" · ");
    details.append(summary, runtime, games);
    return details;
  }
  if (native) panel.querySelector("h2").textContent = forge ? "Host on this Windows PC" : "OpenArena on Windows";
  if (alias) {
    panel.querySelector(".site-eyebrow").textContent =
      "PlayBound Forge · Private VPS pilot";
    panel.querySelector("h2").textContent = "OpenArena · " + alias;
  }
  const extras = document.createElement("div");
  extras.className = "workspace-actions";
  panel.append(extras);
  async function approve(label, detail, showPackages = false) {
    const dialog = document.createElement("dialog");
    dialog.style.maxHeight = "85vh";
    dialog.style.overflowY = "auto";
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
    dialog.append(title, message);
    if (showPackages && setup) dialog.append(packageDetails());
    dialog.append(actions);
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
      if (forge && op === "repair") {
        try { await call("checkSetup"); }
        catch (error) { status.textContent = error.message; return; }
      }
      if (warning && !(await approve(label, warning, op === "repair"))) return;
      panel
        .querySelectorAll("button")
        .forEach((node) => (node.disabled = true));
      status.textContent = label + "…";
      try {
        const result = op === "repair" ? await prepare(op) : await call(op);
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
  function showOwnerImport() {
    if (!forge || !setup?.ownerGames?.length) return;
    const picker = document.createElement("select");
    picker.className = "site-input";
    picker.setAttribute("aria-label", "Installed game to import");
    picker.add(new window.Option("Choose a local game…", ""));
    for (const game of setup.ownerGames) picker.add(new window.Option(game.title, game.id));
    const add = document.createElement("button");
    add.className = "btn-secondary";
    add.textContent = "Import game";
    add.disabled = true;
    const copy = document.createElement("button");
    copy.className = "btn-secondary";
    copy.textContent = "Copy join password";
    copy.hidden = true;
    copy.onclick = async () => {
      try {
        await prepare("copyJoinPassword",picker.value);
        status.textContent = "Join password copied. Share it only with invited players.";
      } catch (error) { status.textContent = error.message; }
    };
    const admin = document.createElement("button");
    admin.className = "btn-secondary";
    admin.textContent = "Copy admin password";
    admin.hidden = true;
    admin.onclick = async () => {
      try {
        await prepare("copyAdminPassword",picker.value);
        status.textContent = "Admin password copied. Keep it private. Use the join password for guests.";
      } catch (error) { status.textContent = error.message; }
    };
    picker.onchange = () => {
      admin.hidden = !["project-zomboid","satisfactory"].includes(picker.value);
      add.disabled = !picker.value;
      copy.hidden = !["deus-ex-goty-edition:hx-coop","valheim","ark-survival-evolved","project-zomboid","enshrouded","palworld","satisfactory","unreal-tournament","7-days-to-die"].includes(picker.value);
    };
    extras.append(picker, add, copy, admin);
    add.onclick = async () => {
      const game = setup.ownerGames.find(g => g.id === picker.value);
      if (!game) return;
      const source = game.source === "openmerc" ? "openMERC 0.2.2" :
        game.source === "fdfmod" ? "FDF Mod 1.35" :
        game.source === "csla" ? "CSLA II 2.2" :
        game.source === "firestorm" ? "Firestorm dedicated server" :
        game.source === "hx" ? "Deus Ex with HX 0.9.89.4" :
        game.source === "mohaa" ? "OpenMoHAA 0.82.1 Windows x64 with retail Pak0–6 in main" :
        game.source === "rvgl" ? "RVGL Online full Windows x64" :
        game.source === "oldunreal" ? "OldUnreal" : game.source === "ges" ? "GoldenEye: Source" :
        game.source === "vintage" ? "Vintage Story" : game.source === "gog" ? "GOG" : "Steam";
      const scope = ["openmerc","fdfmod","csla","firestorm","renx","rvgl","mohaa","trackmania","bf42"].includes(game.source) ? " No join password. Restrict access to trusted players on your network."
        : game.source === "steam-lan" ? " LAN only. This server will not appear in Steam’s public list."
        : game.source === "ges" ? " Use Steam app 310 with the GoldenEye 5.0.6 Windows server files in gesource. LAN only."
        : game.source === "oldunreal" ? " Use the UT99 469b server data with the OldUnreal 469f RC8 Windows x86 patch. Copy the join password here after import."
        : game.id === "ark-survival-evolved" ? " Private eight-player server on The Island. Allow at least 6 GiB free for setup. Copy the password in Forge. Users with access to the server process or its logs may see this password."
        : game.id === "7-days-to-die" ? " Steam and LAN only. Cross-platform play is disabled. Other users on this PC can access the local server console. Copy the join password here after import."
        : game.id === "rust" ? " This server has no join password. Anyone who can reach it can join. Restrict network access before starting it."
        : game.source === "vintage" ? " Use the Windows x64 server package for version 1.22.7 with .NET 10."
        : game.id === "project-zomboid" ? " Start the client in No Steam mode. Copy the join password here after import."
        : game.id === "satisfactory" ? " Forge claims the server privately. Use the admin password in Server Manager to create or load a world."
        : !copy.hidden ? " Copy the join password here after import."
        : game.id === "quake-ii-enhanced:original" ? " Use the original release with baseq2, not Enhanced." : "";
      const instructions = game.source === "openfortress"
        ? "Select three folders in order. First choose Source SDK 2013 Dedicated Server (Steam 244310, previous2021 branch), then Team Fortress 2 Dedicated Server (Steam 232250), then the open_fortress mod folder. Forge hosts Deathmatch on dm_2fort for up to 16 players on your LAN. There is no join password."
        : game.id === "team-fortress-2:tf2-classified"
        ? "Select the Classified server folder (Steam 3557020), then the Team Fortress 2 dedicated server folder (Steam 232250). Forge copies the required game data."
        : game.source === "openmerc"
        ? "Select the installed openMERC edition containing openMerc-ded.exe, openmerc and the original Platinum base folder."
        : game.source === "fdfmod"
        ? "Select the FDF edition folder containing PoseidonServer.exe and mods/finmod."
        : game.source === "csla"
        ? "Select the CSLA II edition folder containing PoseidonServer.exe and mods/@CSLA."
        : game.source === "firestorm"
        ? "Select the Firestorm dedicated server folder containing Binaries, Engine and UDKGame. Forge hosts CQ-Rift for eight players with remote administration off."
        : game.source === "renx"
        ? "Select the Renegade X game folder containing Binaries, Engine and UDKGame. Forge runs CNC-Canyon on your LAN with remote administration off."
        : game.source === "triplea"
        ? "Select the extracted TripleA game-headless 2026-10.16.15815 folder, then the Temurin 25.0.5.1+2 Windows x64 JRE folder. Testing and running this bot lists it publicly with no password. TripleA must reach TCP port 3303."
        : game.source === "bf42"
        ? "Select the folder containing BF1942_w32ded.exe v1.61b and the original Mods/bf1942 files. Forge hosts Berlin in Conquest mode for up to 16 players on your LAN."
        : game.source === "trackmania"
        ? "Extract the entire Ubisoft dedicated server ZIP. Select the folder containing TrackmaniaServer.exe, Packs and UserData. Forge hosts 25 training tracks on your LAN."
        : "Select the " + game.folder + " folder from your " + source + " installation.";
      if (!(await approve("Import " + game.title, instructions + scope +
          " Stop all rooms first. Forge copies and tests the files on this PC. Windows will ask to update the service."))) return;
      const controls = [...panel.querySelectorAll("button,select")].filter(el => !el.disabled);
      controls.forEach(el => { el.disabled = true; });
      try {
        const result = await prepare("importGame", game.id);
        await check();
        if (result.imported) status.textContent = game.title + " imported. Refresh My Servers after Forge checks in.";
      } catch (error) { status.textContent = error.message; }
      finally { controls.forEach(el => { el.disabled = false; }); }
    };
  }
  async function prepare(op, game) {
    let pending = true;
    const timer = setInterval(async () => {
      const info = await call("progress").catch(() => null);
      if (pending && info?.progress) {
        status.textContent = info.progress;
        setStatus("Forge · " + info.progress);
      }
    }, 1000);
    try {
      if (game) {
        const result = await window.playbound.localHostRequest({ op, game });
        if (result?.error) throw Error(result.error);
        return result;
      }
      return await call(op);
    } finally {
      pending = false;
      clearInterval(timer);
    }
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
        if (!alias && canStage) showOwnerImport();
        if (!alias && canStage)
          action(
            forge ? "Update or repair service" : "Repair agent",
            "repair",
            native
              ? repairWarning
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
        if (!canStage && !info.disconnected && !info.pilot && !info.relink) {
          status.textContent = "Check for a launcher update before setting up Forge. The signed Windows service needs to match the available games.";
          button.textContent = "Check again";
          button.onclick = check;
          return;
        }
        if (info.pilot && !info.pilot.upgradeAvailable) {
          status.textContent = "This PC runs the Windows test service. Check for a launcher update with Forge upgrade support. Your current service can stay installed.";
          button.textContent = "Check again";
          button.onclick = check;
          return;
        }
        if (info.pilot && !info.pilot.idle) {
          status.textContent = "Stop all servers in the Windows test service before upgrading to Forge. Your current installation stays in place.";
          button.textContent = "Check again";
          button.onclick = check;
          return;
        }
        if (forge && !info.relink && !info.disconnected) {
          try { await call("checkSetup"); }
          catch (error) {
            status.textContent = error.message;
            button.textContent = "Check again";
            button.onclick = check;
            return;
          }
        }
        status.textContent = info.relink
          ? "Forge is installed. Link this PC to your PlayBound account. Your rooms and settings stay on this PC."
          : info.pilot
          ? "Upgrade the local test service to Forge and link this PC to your account. Your worlds and settings stay here. The service starts at boot and can host network games. Windows will ask for approval. " + space
          : native
          ? (forge ? "Install PlayBound Forge on this PC. " : "Install the unsigned Windows test service. ") +
            "Windows will ask for administrator approval. OpenArena starts on UDP 27969. Other game servers start when you choose them. " + space
            : "Install Ubuntu 24.04 in a separate WSL instance on D: and start OpenArena. About 810 MB to download. No cloud charges.";
        button.textContent = info.relink ? "Link this PC" : info.pilot ? "Upgrade to Forge" : "Install and start";
        if (alias) {
          status.textContent =
            "Install the PlayBound service, OpenArena, Teeworlds, Luanti (Minetest Game), OpenRA and its supported editions, OpenHV, OpenE2140, Hedgewars, Freeciv, FlightGear (built with CMake and G++), Hurry Curry!, Terraria, Factorio, Hypersomnia, Xonotic, Red Eclipse, AssaultCube, SuperTuxKart, The Battle for Wesnoth, YSoccer, Mindustry, BZFlag, OpenTTD and DDNet and Java 21 using Ubuntu, Debian and verified publisher downloads. Allow 20 GiB of free disk space. Start OpenArena on UDP 27960. Teeworlds uses UDP 8303, SuperTuxKart uses UDP 2759, Luanti uses UDP 30000, DDNet uses UDP 28460, AssaultCube uses UDP 28763, SuperTuxKart uses UDP 2759, Wesnoth uses TCP 15000, YSoccer and Mindustry use TCP and UDP 24500 and 6567, Hedgewars uses TCP 46631, Freeciv uses TCP 5556, and BZFlag and OpenTTD use TCP and UDP 5155 and 3979 respectively. Steam games such as Valheim, Rust and Satisfactory download from Steam when you first start them. Renegade X and Firestorm download from Totem Arts and GitHub, and Renegade X also uses DirectX files from Microsoft. Games made for Windows run through Wine. Installing SteamCMD accepts the Steam Subscriber Agreement at store.steampowered.com/subscriber_agreement. Check the selected room’s port before inviting friends. No firewall rules will be changed.";
          button.textContent = "Connect VPS and start OpenArena";
        }
        if (forge && canStage && !info.disconnected && !info.pilot)
          action(
            "Update or repair service",
            "repair",
            repairWarning,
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
        const consent = status.textContent;
        button.onclick = async () => {
          if (!(await approve(button.textContent, consent, native && !info.relink))) return;
          panel.querySelectorAll("button").forEach(node => (node.disabled = true));
          panel.setAttribute("aria-busy", "true");
          status.textContent = "Preparing your server…";
          setStatus("Forge · Preparing your server…");
          try {
            await prepare(info.pilot ? "upgradeForge" : info.relink ? "reconnect" : "connect");
            if (info.pilot || info.relink) {
              setStatus("Forge · Windows service connected");
              await check();
            } else {
              setStatus("Forge · OpenArena is ready");
              await manage();
            }
          } catch (error) {
            setStatus("Forge · " + error.message);
            status.textContent = error.message;
            button.textContent = "Check setup";
            button.onclick = check;
          } finally {
            panel.removeAttribute("aria-busy");
            panel.querySelectorAll("button").forEach(node => (node.disabled = false));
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
      if (forge && canStage)
        action(
          "Update or repair service",
          "repair",
          repairWarning,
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
  if (forge && native && !cloud && !alias) {
    // Never start setup checks from the sales page. Keep the pilot idle
    // requirement in check() and only expose it inside the upgrade flow.
    panel.classList.add("pb-forge-entry");
    status.textContent = "Use this computer for local hosting or manage an existing service.";
    button.disabled = false;
    button.textContent = "Manage Forge on this PC";
    button.onclick = check;
    return;
  }
  await check();
}
