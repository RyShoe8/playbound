import { machineGames as hostGames, catalogId } from "./hostGames.js";
import { mountNeeds, testedLine } from "./gameNeeds.js";
/** Lock a game key so that only the machine with the matching private key can read it. */
export async function lockKey(publicKey, value) {
  const algorithm = { name: "RSA-OAEP", hash: "SHA-256" };
  const bytes = Uint8Array.from(globalThis.atob(publicKey), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("spki", bytes, algorithm, false, ["encrypt"]);
  const locked = await crypto.subtle.encrypt(algorithm, key, new TextEncoder().encode(value));
  return globalThis.btoa(String.fromCharCode(...new Uint8Array(locked)));
}
const size = (gb) => gb.toFixed(gb < 100 ? 1 : 0);
/** What a machine last reported, as rows for the panel. `used` is 0 to 1, or null when it can't be worked out. */
export function machineUsage(caps) {
  const row = (label, free, total) => {
    if (free == null) return null;
    if (!total) return { label, used: null, text: size(free) + " GB free" };
    const taken = Math.max(0, total - free);
    return {
      label,
      used: Math.min(1, taken / total),
      text: size(taken) + " of " + size(total) + " GB used",
    };
  };
  const cores = caps.cores;
  const count = cores + (cores === 1 ? " core" : " cores");
  const busy = cores && caps.idleCores != null
    ? Math.min(1, Math.max(0, 1 - caps.idleCores / cores)) : null;
  return [
    row("Disk", caps.free / 1073741824, caps.diskTotal / 1073741824),
    row("Memory", caps.availableMB == null ? null : caps.availableMB / 1024, caps.totalMB / 1024),
    cores
      ? { label: "CPU", used: busy, text: busy == null ? count : Math.round(busy * 100) + "% of " + count + " in use" }
      : null,
  ].filter(Boolean);
}
function showUsage(box, machine) {
  const caps = machine.capabilities;
  const add = (parent, type, name, copy = "") => {
    const node = document.createElement(type);
    node.className = name;
    node.textContent = copy;
    parent.append(node);
    return node;
  };
  box.replaceChildren();
  if (!caps) return;
  const list = add(box, "ul", "pbp-usage");
  for (const { label, used, text } of machineUsage(caps)) {
    const item = add(list, "li", used >= 0.9 ? "pbp-usage-high" : "");
    add(item, "strong", "", label);
    add(item, "span", "", text);
    if (used == null) continue;
    const bar = add(item, "span", "pbp-usage-bar");
    bar.setAttribute("aria-hidden", "true");
    add(bar, "span", "").style.width = Math.round(used * 100) + "%";
  }
  const notes = [];
  // Agents check in every few seconds, so a long gap means these are old numbers.
  if (machine.lastSeen && Date.now() - new Date(machine.lastSeen).getTime() > 90000)
    notes.push("This machine isn’t reporting right now. These are its last figures.");
  if (!machine.cloud && (!caps.diskTotal || !caps.totalMB))
    notes.push("Update Forge on this machine to see how much of its total is in use.");
  if (notes.length) add(box, "p", "", notes.join(" "));
}
const contact = (machine) =>
  (machine.capabilities ? "" : "OpenArena · ") +
  (machine.lastSeen
    ? "Last contact " + new Date(machine.lastSeen).toLocaleString()
    : "Waiting for the first connection");
// Authenticated owner actions only. The gateway validates each action and map.
/** @param {null|((id:string)=>Promise<boolean>)} [disconnect]
 * @param {null|((body:object)=>Promise<void>)} [party] */
export function mountMachines(
  host,
  account,
  request,
  pin = null,
  disconnect = null,
  connect = null,
  join = null,
  party = null,
) {
  const tag = (parent, type, copy) => {
    const node = document.createElement(type);
    node.textContent = copy;
    parent.append(node);
    return node;
  };
  host.replaceChildren();
  if (!account?.limit) return;
  tag(host, "h2", account.machines.some((m) => m.cloud) || account.orbitEnrollment ? "Forge and Orbit" : "PlayBound Forge");
  tag(
    host,
    "p",
    account.machines.length +
      " / " +
      account.limit +
      " machines connected or reserved",
  );
  if (!connect) {
    const links = tag(host, "div", "");
    const open = tag(links, "a", "Open My Servers in PlayBound");
    open.href = "playbound://hosting";
    tag(links, "span", " · ");
    tag(links, "a", "Get the launcher").href = "/launcher";
    tag(
      host,
      "p",
      "Sign in with the same account in the launcher. Choose a machine there and review the installation before it starts.",
    );
  }
  if (
    !connect &&
    account.forgeEnrollment &&
    account.machines.length < account.limit
  ) {
    const manual = tag(host, "details", "");
    tag(
      manual,
      "summary",
      "Advanced · Ubuntu setup without a saved SSH connection",
    );
    tag(
      manual,
      "p",
      "Use a clean Ubuntu 24.04 x64 server you control with at least 20 GiB free. This installs OpenArena, Teeworlds, Luanti (Minetest Game), OpenRA and its supported editions, OpenHV, OpenE2140, Hedgewars, Freeciv, Hurry Curry!, FlightGear (built with CMake and G++), Terraria, Factorio, Red Eclipse, Xonotic, Hypersomnia, AssaultCube, SuperTuxKart, The Battle for Wesnoth, YSoccer, Mindustry, BZFlag, OpenTTD, DDNet, ET: Legacy, Freedoom with Zandronum and Java 21 using Ubuntu, Debian and checked publisher and GitHub downloads plus two PlayBound services and service accounts. Steam games such as Valheim, Rust and Satisfactory download from Steam when you first start them. Renegade X and Firestorm download from Totem Arts and GitHub, and Renegade X also uses DirectX files from Microsoft. Games made for Windows run through Wine. Installing SteamCMD accepts the Steam Subscriber Agreement at store.steampowered.com/subscriber_agreement. No firewall rules change.",
    );
    const generate = tag(manual, "button", "Create 15-minute download link");
    generate.type = "button";
    const download = tag(manual, "div", "");
    generate.onclick = async () => {
      generate.disabled = true;
      try {
        const reply = await request({ op: "setupDownload" });
        download.replaceChildren();
        const url = new URL(reply.url, location.origin);
        if (
          url.origin !== location.origin ||
          url.pathname !== "/api/hosting/self-hosted/ubuntu"
        )
          throw Error();
        const link = tag(download, "a", "Download playbound-forge.sh");
        link.href = url.href;
        link.download = "playbound-forge.sh";
        const copy = tag(download, "button", "Copy download link");
        copy.type = "button";
        copy.onclick = () =>
          navigator.clipboard.writeText(url.href).then(
            () => (copy.textContent = "Copied"),
            () => (copy.textContent = "Copy the link above manually"),
          );
        tag(
          download,
          "p",
          "Transfer the file to your server and compare the SHA-256 checksum before running it.",
        );
        tag(download, "code", reply.sha256).style.overflowWrap = "anywhere";
        tag(
          download,
          "pre",
          "sha256sum playbound-forge.sh\nsudo bash playbound-forge.sh",
        );
      } catch {
        download.textContent =
          "Check enrollment and available machine slots, then try again.";
      } finally {
        generate.disabled = false;
      }
    };
    tag(
      manual,
      "p",
      "After setup, run the following on that server. Enter the code at the hidden prompt. The service stays running when you close PlayBound.",
    );
    tag(
      manual,
      "pre",
      "sudo -u pbconnector /usr/local/bin/playbound-connector pair && sudo systemctl enable --now playbound-connector.service",
    ).style.whiteSpace = "pre-wrap";
    const issue = tag(manual, "button", "Get pairing code");
    issue.type = "button";
    const result = tag(manual, "div", "");
    let timer;
    issue.onclick = async () => {
      issue.disabled = true;
      clearTimeout(timer);
      result.replaceChildren();
      try {
        const code = await request({ op: "issue" });
        tag(
          result,
          "p",
          "Expires in five minutes. Keep this code private. Refresh My Servers after pairing.",
        );
        const secret = tag(result, "input", "");
        secret.readOnly = true;
        secret.setAttribute("aria-label", "One-time pairing code");
        secret.value = code.token;
        secret.onclick = () => secret.select();
        timer = setTimeout(() => result.replaceChildren(), 300000);
      } catch {
        result.textContent =
          "Check your available machine slots and try again.";
      } finally {
        issue.disabled = false;
      }
    };
    manual.ontoggle = () => {
      if (!manual.open) result.replaceChildren();
    };
  }
  if (
    account.forgeEnrollment &&
    connect &&
    account.machines.length < account.limit
  ) {
    const add = tag(host, "button", "Connect an Ubuntu server");
    add.type = "button";
    const notice = tag(
      host,
      "p",
      "Choose a saved SSH connection. You’ll review changes before installation.",
    );
    notice.setAttribute("role", "status");
    add.onclick = async () => {
      add.disabled = true;
      try {
        notice.textContent =
          "Choose your server and approve setup. OpenArena and Teeworlds install first. Other games download in the background.";
        const result = await connect();
        if (result.ok)
          mountMachines(
            host,
            await request({ op: "list" }),
            request,
            pin,
            disconnect,
            connect,
            join,
            party,
          );
        else
          notice.textContent = result.cancelled
            ? "Setup cancelled."
            : result.error;
      } catch {
        notice.textContent =
          "Refresh My Servers to check the connection before retrying.";
      } finally {
        add.disabled = false;
      }
    };
  } else if (connect && !account.machines.length)
    tag(host, "p", "New machine connections are currently closed.");
  const live = new Map();
  for (const machine of account.machines) {
    const panel = tag(host, "article", "");
    tag(
      panel,
      "small",
      machine.cloud
        ? "Orbit · Lightsail · " + machine.cloud
        : "Forge · Your server",
    );
    tag(panel, "h3", machine.name);
    if (!machine.pairedAt) {
      tag(
        panel,
        "p",
        "Waiting for setup. Check the deployment in the launcher before retrying.",
      );
      continue;
    }
    const seen = tag(panel, "p", contact(machine));
    const resources = tag(panel, "section", "");
    resources.setAttribute("aria-label", "Resources on " + machine.name);
    showUsage(resources, machine);
    live.set(machine.id, (current) => {
      seen.textContent = contact(current);
      showUsage(resources, current);
    });
    const phase = machine.capabilities?.gameInstall;
    if (phase) {
      const count = machine.capabilities.games.length;
      const status = tag(panel, "p", count + (count === 1 ? " game option available. " : " game options available. ") +
        (phase === "installing" ? "More games are installing on your server. You can close PlayBound or start an available game now."
        : phase === "ready" ? "Installation complete."
        : "Some downloads failed. Available games still work. Retry from Ubuntu maintenance in the launcher."));
      status.setAttribute("role", "status");
      const refresh = tag(panel, "button", "Refresh games");
      refresh.type = "button";
      refresh.onclick = async () => {
        refresh.disabled = true;
        try {
          const current = await request({op:"list"});
          if (panel.isConnected) mountMachines(host, current, request, pin, disconnect, connect, join, party);
        } catch {
          status.textContent = "Couldn’t refresh the game list. Try again.";
        } finally {
          refresh.disabled = false;
        }
      };
    }
    if (connect && !machine.cloud && machine.capabilities?.basePort !== 27969 && phase !== "installing") {
      const update = tag(panel, "button", "Update Ubuntu agent");
      const maintenance = tag(panel, "details", "");
      tag(maintenance, "summary", "Ubuntu maintenance");
      maintenance.append(update);
      const remove = tag(maintenance, "button", "Uninstall Ubuntu agent");
      remove.type = update.type = "button";
      remove.onclick = async () => {
        remove.disabled = update.disabled = true;
        try {
          const reply = await connect(machine.id, true);
          if (reply?.ok) {
            const current = await request({ op: "list" });
            mountMachines(
              host,
              current,
              request,
              pin,
              disconnect,
              connect,
              join,
              party,
            );
          } else
            note.textContent = reply?.cancelled
              ? "Removal cancelled."
              : reply?.error || "Check machine status.";
        } catch {
          note.textContent = "Refresh the machine list before retrying.";
        } finally {
          remove.disabled = update.disabled = false;
        }
      };
      const note = tag(panel, "p", "");
      note.setAttribute("role", "status");
      update.onclick = async () => {
        update.disabled = true;
        note.textContent =
          "Choose the original SSH connection and review the restart.";
        try {
          const reply = await connect(machine.id);
          note.textContent = reply?.ok
            ? "Agent updated. Refresh My Servers after the next connection."
            : reply?.cancelled
              ? "Update cancelled."
              : reply?.error || "Check machine status.";
        } catch {
          note.textContent =
            "Couldn’t confirm the update. Check machine status.";
        } finally {
          update.disabled = false;
        }
      };
    }
    if (disconnect) {
      const details = tag(panel, "details", "");
      tag(details, "summary", "Disconnect machine");
      tag(
        details,
        "p",
        "You’ll lose control of these servers. This keeps your files, doesn’t stop games and won’t cancel billing." +
          (machine.cloud
            ? " Delete rented hardware separately in your cloud account to end provider charges."
            : ""),
      );
      const button = tag(details, "button", "Disconnect " + machine.name);
      button.type = "button";
      const status = tag(details, "p", "");
      status.setAttribute("role", "status");
      button.onclick = async () => {
        button.disabled = true;
        try {
          if (!(await disconnect(machine.id))) return;
          mountMachines(
            host,
            {
              ...account,
              machines: account.machines.filter((x) => x.id !== machine.id),
            },
            request,
            pin,
            disconnect,
            connect,
            join,
            party,
          );
        } catch {
          status.textContent =
            "Couldn’t confirm disconnection. Refresh My Servers to check.";
        } finally {
          button.disabled = false;
        }
      };
    }
    const caps = machine.capabilities;
    const titles = Object.fromEntries(
      Object.entries(hostGames).map(([key, g]) => [key, g.title]),
    );
    const games = (caps?.games ?? ["openarena"]).filter((key) =>
      Object.hasOwn(hostGames, key) && (caps?.system === "windows"
        ? hostGames[key].windows || hostGames[key].windowsPrepared
        : !hostGames[key].managed || caps?.system === "ubuntu"),
    );
    if (!games.length) {
      tag(panel, "p", "Update PlayBound to manage this agent’s games.");
      continue;
    }
    const roomMaps = () => {
      const spec = hostGames[game.value];
      // Imported Windows servers choose their own map.
      if (caps?.system === "windows" && (spec.windowsMaps || spec.ownerFolder)) return spec.windowsMaps ?? [];
      return spec.maps;
    };
    const noMaps = () => !roomMaps().length;
    const mapLabel = (id) => game.value === "aneurism-iv"
      ? ({ aneurismiv: "Nightmare", misery: "Misery" }[id] ?? id) : id;
    const world = () => !!hostGames[game.value].world;
    const download = () => hostGames[game.value === "team-fortress-2:open-fortress" ? "team-fortress-2" : game.value].steam;
    const source = () => (hostGames[game.value].steam?.totem ? "Totem Arts" : "Steam");
    const base = (slug) =>
      slug === "openarena"
        ? (caps?.basePort ?? hostGames[slug].port)
        : caps?.system === "windows" && hostGames[slug].windowsPort
          ? hostGames[slug].windowsPort : hostGames[slug].port;
    const game = tag(panel, "select", "");
    game.setAttribute("aria-label", "Game on " + machine.name);
    for (const slug of games) game.add(new window.Option(titles[slug], slug));
    game.hidden = games.length === 1;
    const room = tag(panel, "select", "");
    room.setAttribute("aria-label", "Server on " + machine.name);
    function setRooms() {
      const count = Math.min(
        hostGames[game.value].rooms ?? 10,
        caps?.rooms ?? 1,
      );
      const selected = Math.min(count, Number(room.value) || 1);
      room.replaceChildren();
      for (let i = 1; i <= count; i++)
        room.add(new window.Option("Server " + i, String(i)));
      room.value = String(selected);
      room.hidden = count === 1;
      room._syncCustomSelect?.();
    }
    const network = tag(panel, "small", "");
    const tested = tag(panel, "small", "");
    const larger = caps?.system === "ubuntu"
      ? Object.keys(hostGames).filter((key) => hostGames[key].steam && !games.includes(key))
      : [];
    if (larger.length)
      tag(
        panel,
        "p",
        larger.length + (larger.length === 1 ? " larger game isn’t" : " larger games aren’t") +
          " available on this machine. The table below shows the memory each one needs. If this machine has enough, update Forge on it.",
      );
    mountNeeds(panel, caps);
    const state = tag(panel, "p", "Check status to view game controls.");
    state.setAttribute("role", "status");
    const actions = tag(panel, "div", "");
    const status = tag(actions, "button", "Check status");
    const run = tag(actions, "button", "Start");
    const select = tag(actions, "select", "");
    select.setAttribute("aria-label", "OpenArena map");
    for (let i = 1; i <= 7; i++)
      select.add(new window.Option("oa_dm" + i, "oa_dm" + i));
    const restart = tag(actions, "button", "Restart");
    restart.type = "button";
    const change = tag(actions, "button", "Change map");
    for (const btn of [status, run, change]) btn.type = "button";
    run.hidden = change.hidden = select.hidden = true;
    if (pin) {
      const use = tag(panel, "button", "Use in game overlay");
      use.type = "button";
      const note = tag(panel, "p", "");
      note.setAttribute("role", "status");
      use.onclick = async () => {
        use.disabled = true;
        const selected = game.value;
        const index = Number(room.value);
        try {
          const reply = await pin({
            id: machine.id,
            game: selected,
            room: index,
          });
          if (!reply?.ok) throw Error();
          for (const old of host.querySelectorAll("[data-overlay-note]"))
            old.textContent = "";
          note.textContent =
            titles[selected] +
            " · Server " +
            index +
            " selected. Press " +
            (/Mac/.test(navigator.platform) ? "Command" : "Ctrl") +
            " + P while playing.";
        } catch {
          note.textContent = "Check your connection and try again.";
        } finally {
          use.disabled = false;
        }
      };
      note.dataset.overlayNote = "";
    }
    const enter = tag(actions, "button", "Join game");
    enter.type = "button";
    enter.hidden = true;
    const invite = tag(actions, "button", "Start a party");
    invite.type = "button";
    invite.hidden = true;
    const keyBox = tag(panel, "details", "");
    keyBox.hidden = true;
    const keyFor = () => (caps?.publicKey && caps.system === "ubuntu" ? hostGames[game.value].steam?.key : null);
    function showKey(status, refused) {
      const spec = keyFor();
      keyBox.hidden = !spec || !status;
      if (keyBox.hidden) return;
      const saved = status === "saved";
      keyBox.replaceChildren();
      keyBox.open = !saved || refused;
      tag(keyBox, "summary", saved ? "Replace the " + spec.name : "Add your " + spec.name);
      tag(keyBox, "p", titles[game.value] + " needs a " + spec.name + " before friends can join. It’s free and takes about two minutes.");
      const steps = tag(keyBox, "ol", "");
      for (const step of spec.steps) tag(steps, "li", step);
      const page = tag(keyBox, "a", spec.link + " ↗");
      page.href = spec.url;
      page.target = "_blank";
      page.rel = "noopener noreferrer";
      page.onclick = (event) => {
        if (!window.playbound?.openExternal) return;
        event.preventDefault();
        void window.playbound.openExternal(spec.url, { skipUtm: true });
      };
      const form = tag(keyBox, "form", "");
      form.noValidate = true;
      const inputs = spec.fields.map((field) => {
        const label = tag(form, "label", field.label + " ");
        label.style.display = "block";
        const input = tag(label, "input", "");
        input.type = field.show ? "text" : "password";
        input.autocomplete = "off";
        input.spellcheck = false;
        return input;
      });
      const save = tag(form, "button", "Save key");
      save.type = "submit";
      const note = tag(form, "p", "");
      note.setAttribute("role", "alert");
      tag(
        keyBox,
        "p",
        "Your key is encrypted on this device and only " + machine.name + " can open it. PlayBound can’t read it. Never enter your account password here." +
          (saved ? " If friends can’t find or join the server, create a new token and replace this one." : ""),
      );
      form.onsubmit = async (event) => {
        event.preventDefault();
        if (busy || save.disabled) return;
        const values = inputs.map((input) => input.value.trim());
        const wrong = spec.fields.findIndex((field, i) => !new RegExp("^(?:" + field.pattern + ")$").test(values[i]));
        if (wrong >= 0) {
          note.textContent = "Check the " + spec.fields[wrong].label + ". Copy all of it, without spaces.";
          inputs[wrong].focus();
          return;
        }
        save.disabled = true;
        try {
          const secret = await lockKey(caps.publicKey, values.join(":"));
          for (const input of inputs) input.value = "";
          await send({ action: "key", secret });
        } catch {
          note.textContent = "Couldn’t save the key. Try again.";
        } finally {
          save.disabled = false;
        }
      };
    }
    const tools = tag(panel, "div", "");
    tools.hidden = true;
    const players = tag(panel, "div", "");
    const lobby = tag(panel, "div", "");
    function showLobby(frame) {
      lobby.replaceChildren();
      lobby.hidden = false;
      const input = (command) => send({ action: "rvgl", input: command });
      const controls = tag(lobby, "div", "");
      const refresh = tag(controls, "button", frame ? "Refresh lobby" : "View host lobby");
      refresh.type = "button";
      refresh.onclick = () => input({ type: "preview" });
      if (!frame) return;
      const hide = tag(controls, "button", "Hide lobby");
      hide.type = "button";
      hide.onclick = () => showLobby();
      tag(lobby, "p", "Click the preview or use the buttons to choose a track. In the waiting room, refresh to check who’s ready, then select Start race.");
      const preview = tag(lobby, "img", "");
      preview.alt = "RVGL host lobby";
      preview.draggable = false;
      preview.style.cssText = "display:block;width:100%;max-width:640px;height:auto;cursor:pointer";
      preview.src = "data:image/jpeg;base64," + frame;
      preview.onclick = (event) => {
        const rect = preview.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const x = Math.floor((event.clientX - rect.left) * 640 / rect.width);
        const y = Math.floor((event.clientY - rect.top) * 480 / rect.height);
        if (x >= 0 && x < 640 && y >= 0 && y < 480) input({ type: "click", x, y });
      };
      const keys = tag(lobby, "div", "");
      for (const [key, label] of Object.entries({
        Left: "Left", Up: "Up", Down: "Down", Right: "Right", Return: "Select",
        Escape: "Back", space: "Space", Tab: "Start race (Tab)", BackSpace: "Backspace",
      })) {
        const button = tag(keys, "button", label);
        button.type = "button";
        button.onclick = () => input({ type: "key", key });
      }
    }

    // Free mods from the game's own library. The machine downloads and checks them itself.
    const mods = tag(panel, "section", "");
    mods.className = "hp-mods";
    mods.hidden = true;
    const modErrors = {
      download: "The download didn’t finish. Try again.",
      size: "That mod is too large to install here.",
      version: "That mod has no version for the Luanti release on this machine.",
      unsafe: "That mod’s files couldn’t be installed safely.",
      needs: "That mod needs another mod that isn’t in the library.",
      limit: "This world already has the most mods it can hold. Remove one first.",
      clash: "Another mod already uses that name in this world.",
      disk: "This machine needs more free disk space.",
    };
    let modWords = "";
    function showMods(result) {
      mods.replaceChildren();
      mods.hidden = !caps?.modsV1 || !hostGames[game.value].mods || !result.mods;
      if (mods.hidden) return;
      tag(mods, "h4", "Mods");
      const installed = new Set(result.mods.map((mod) => mod.id));
      if (result.modError) {
        const warning = tag(mods, "p", modErrors[result.modError]);
        warning.setAttribute("role", "alert");
      }
      if (!result.mods.length) tag(mods, "p", "No mods yet. Players don’t install anything: Luanti sends them what they need when they join.");
      const list = tag(mods, "ul", "");
      for (const mod of result.mods) {
        const item = tag(list, "li", "");
        const text = tag(item, "span", "");
        tag(text, "strong", mod.title);
        if (mod.needed) tag(text, "small", "Another mod needs this one");
        if (online || mod.needed) continue;
        const remove = tag(item, "button", "Remove");
        remove.type = "button";
        remove.setAttribute("aria-label", "Remove " + mod.title);
        remove.onclick = () =>
          review(
            { action: "remove-mod", mod: mod.id },
            "Remove " + mod.title + "? Anything built with its blocks shows as unknown until you add it again. Back up the world first if you might want it back.",
          );
      }
      if (online || !result.worldReady) {
        tag(mods, "p", online ? "Stop the game to add or remove mods." : "Start the game once to create your world, then add mods.");
        return;
      }
      const form = tag(mods, "form", "");
      const words = tag(form, "input", "");
      words.type = "search";
      words.maxLength = 60;
      words.value = modWords;
      words.placeholder = "Search free Luanti mods";
      words.setAttribute("aria-label", "Search free Luanti mods");
      const find = tag(form, "button", "Find mods");
      find.type = "submit";
      const note = tag(mods, "p", "");
      note.setAttribute("role", "status");
      const results = tag(mods, "ul", "");
      form.onsubmit = async (event) => {
        event.preventDefault();
        if (find.disabled) return;
        modWords = words.value.trim();
        find.disabled = true;
        note.textContent = "Searching…";
        results.replaceChildren();
        try {
          const { found } = await request({ op: "mods", words: modWords });
          note.textContent = found.length ? "" : "No mods match those words.";
          for (const mod of found) {
            const item = tag(results, "li", "");
            const text = tag(item, "span", "");
            tag(text, "strong", mod.title);
            tag(text, "small", mod.about);
            const add = tag(item, "button", installed.has(mod.id) ? "Update" : "Add");
            add.type = "button";
            add.setAttribute("aria-label", add.textContent + " " + mod.title);
            add.onclick = () => send({ action: "add-mod", mod: mod.id });
          }
        } catch {
          note.textContent = "The mod library isn’t answering. Try again in a minute.";
        } finally {
          find.disabled = false;
        }
      };
    }

    // A copy goes on by itself once it has started, so this only starts and follows it.
    const copyBox = tag(panel, "section", "");
    copyBox.className = "hp-mods";
    copyBox.hidden = true;
    const copyErrors = {
      world: "There is no saved world to copy yet.",
      files: "This world has files that can’t be copied.",
      size: "This world is too large to copy. The limit is 2 GB once compressed.",
      disk: "One of the machines needs more free disk space.",
      network: "The transfer didn’t finish. Try again.",
      damaged: "The copy arrived damaged and was discarded. Try again.",
      stopped: "A machine stopped the copy. Check that the game is stopped on both, then try again.",
      offline: "This machine isn’t answering. Check that it’s on, then try again.",
      late: "The copy ran out of time. Check that both machines are on, then try again.",
    };
    let copyTurn = 0;
    const movable = () =>
      world() && caps?.worldsV1 && account.worldCopy !== undefined && !hostGames[game.value].steam?.adminPassword;
    const targets = () =>
      account.machines.filter(
        (other) =>
          other.id !== machine.id &&
          other.pairedAt &&
          other.capabilities?.worldsV1 &&
          other.capabilities.games?.includes(game.value),
      );
    const nameOf = (id) => account.machines.find((other) => other.id === id)?.name ?? "the other machine";
    function showCopy(ready) {
      copyTurn++;
      copyBox.replaceChildren();
      const last = account.worldCopy;
      const others = movable() ? targets() : [];
      const mine = last && last.game === game.value && last.from === machine.id && last.fromRoom === Number(room.value);
      const active = last && !["done", "failed"].includes(last.state);
      copyBox.hidden = !movable() || (!others.length && !mine);
      if (copyBox.hidden) return;
      tag(copyBox, "h4", "Copy this world to another machine");
      const note = tag(copyBox, "p", "");
      note.setAttribute("role", "status");
      if (mine || active) {
        const step = {
          packing: "Step 1 of 3: packing the world on " + nameOf(last.from),
          sending: "Step 2 of 3: sending " + ((last.bytes ?? 0) / 1048576).toFixed(1) + " MB",
          arriving: "Step 3 of 3: " + nameOf(last.to) + " is receiving it",
        }[last.state];
        note.textContent =
          last.state === "done"
            ? "Copied to " + nameOf(last.to) + ", server " + last.toRoom + ". Start it there when you’re ready. The world here hasn’t changed."
            : last.state === "failed"
              ? (copyErrors[last.error] ?? "The copy didn’t finish. Try again.")
              : (mine ? "" : "Copying a " + titles[last.game] + " world. ") + step + "… You can close PlayBound and it will finish.";
      }
      if (active) return void followCopy();
      if (!others.length) return;
      if (!ready) {
        if (!note.textContent) note.textContent = online ? "Stop the game to copy its world." : "Start the game once to create a world.";
        return;
      }
      const form = tag(copyBox, "form", "");
      const where = tag(form, "select", "");
      where.setAttribute("aria-label", "Copy to machine");
      for (const other of others) where.add(new window.Option(other.name, other.id));
      const slot = tag(form, "select", "");
      slot.setAttribute("aria-label", "Server number on that machine");
      const slots = () => {
        slot.replaceChildren();
        const other = others.find((item) => item.id === where.value);
        const most = Math.min(other?.capabilities.rooms ?? 1, hostGames[game.value].rooms ?? 10);
        for (let i = 1; i <= most; i++) slot.add(new window.Option("Server " + i, String(i)));
        slot._syncCustomSelect?.();
      };
      where.onchange = slots;
      slots();
      const go = tag(form, "button", "Copy world");
      go.type = "submit";
      form.onsubmit = (event) => {
        event.preventDefault();
        if (busy) return;
        const body = {
          op: "copyWorld",
          game: game.value,
          from: machine.id,
          fromRoom: Number(room.value),
          to: where.value,
          toRoom: Number(slot.value),
        };
        ask(
          "Copy this world to " + nameOf(body.to) + ", server " + body.toRoom +
            "? Stop that server first. The world here stays as it is. If that server already has a world, it becomes the snapshot there and replaces the older one.",
          async () => {
            prompt.hidden = true;
            go.disabled = true;
            note.textContent = "Starting…";
            try {
              account.worldCopy = (await request(body)).copy;
              if (!copyBox.hidden) showCopy(true);
            } catch {
              go.disabled = false;
              note.textContent = "Couldn’t start the copy. Another one may still be running.";
            }
          },
        );
      };
    }
    async function followCopy() {
      const turn = copyTurn;
      const waiting = () => host.isConnected && turn === copyTurn && !copyBox.hidden;
      while (waiting()) {
        await new Promise((resolve) => setTimeout(resolve, 4000));
        if (!waiting()) return;
        const next = await request({ op: "worldCopy" }).catch(() => null);
        if (!next || !waiting() || next.copy?.state === account.worldCopy?.state) continue;
        account.worldCopy = next.copy;
        showCopy(!online);
      }
    }

    const usage = tag(panel, "p", "");
    const limit = tag(tools, "select", "");
    limit.setAttribute("aria-label", "Player limit");
    function updateLimits() {
      limit.replaceChildren();
      for (
        let i = hostGames[game.value].min ?? 1;
        i <= (hostGames[game.value].max ?? 16);
        i++
      )
        limit.add(
          new window.Option(i + " player" + (i === 1 ? "" : "s"), String(i)),
        );
      limit._syncCustomSelect?.();
    }
    const configure = tag(tools, "button", "Save player limit");
    const backup = tag(tools, "button", "Back up settings");
    const restore = tag(tools, "button", "Restore settings");
    for (const b of [configure, backup, restore]) b.type = "button";
    const hint = tag(tools, "p", "");
    configure.onclick = () =>
      send({ action: "configure", limit: Number(limit.value) });
    backup.onclick = () =>
      review(
        { action: "backup" },
        world()
          ? "Back up the stopped game save on this machine? This replaces the last snapshot."
          : "Save the current server settings on this machine? This replaces the previous settings backup.",
      );
    restore.onclick = () =>
      review(
        { action: "restore" },
        world()
          ? "Replace this game save with the saved snapshot? The previous world is retained until the next restore."
          : "Replace this server’s settings with the saved settings?",
      );
    const connection = tag(panel, "p", "");
    enter.onclick = async () => {
      if (!online || !join || busy || !machine.joinAddress) return;
      const slug = game.value;
      const port = base(slug) + Number(room.value) - 1;
      enter.disabled = true;
      try {
        await join(slug, machine.joinAddress, port);
      } catch {
        state.textContent =
          "Couldn’t join. Check your game installation and network access.";
      } finally {
        enter.disabled = false;
      }
    };
    let machineJob;
    invite.title =
      "Start a friends party and share this server’s address. Guests still need network access.";
    invite.onclick = async () => {
      if (!online || busy || !party || !machine.joinAddress || invite.hidden)
        return;
      if (
        !window.confirm(
          "Share " +
            machine.joinAddress +
            " and this game port with your friends party? Check that guests can reach it first. Your firewall and port forwarding will not change.",
        )
      )
        return;
      invite.disabled = true;
      try {
        const [gameSlug, editionSlug] = catalogId(game.value).split(":");
        await party({
          gameSlug,
          editionSlug,
          machineJob,
          visibility: "friends",
          hostMode: "public",
          wantVoice: false,
        });
      } catch (error) {
        state.textContent = error.message || "Couldn’t start a party.";
      } finally {
        invite.disabled = false;
      }
    };
    const prompt = tag(panel, "div", "");
    prompt.hidden = true;
    let online = false,
      stopOnly = false,
      busy = false;
    function choose() {
      lobby.hidden = true;
      lobby.replaceChildren();
      stopOnly = false;
      keyBox.hidden = true;
      setRooms();
      updateLimits();
      invite.hidden = tools.hidden = enter.hidden = mods.hidden = copyBox.hidden = true;
      usage.textContent = "";
      players.replaceChildren();
      connection.textContent = "";
      backup.textContent = world() ? "Back up world" : "Back up settings";
      restore.textContent = world() ? "Restore world" : "Restore settings";
      const port = base(game.value) + Number(room.value) - 1;
      const access = hostGames[game.value].access;
      const ports = access?.map(rule => {
        const [protocol, offset] = rule.split("+");
        return protocol.toUpperCase() + " " + (port + Number(offset || 0));
      }).join(", ");
      tested.textContent = testedLine(game.value, caps?.system ?? "ubuntu");
      network.textContent = titles[game.value] + " · " +
        (access ? ports || "Join through the game service" :
          (hostGames[game.value].tcp ? "TCP " : hostGames[game.value].both ? "TCP + UDP " : "UDP ") + port) +
        (port === 27960 || access?.length === 0 ? "" : " · Check network access before inviting friends") +
        (download() && caps?.system !== "windows" ? " · Downloads " +
          (game.value === "team-fortress-2:open-fortress" ? "Team Fortress 2 files " : "") +
          "from " + source() + " on first start. Allow " + download().diskGB + " GB of disk space" : "");
      if (caps?.system === "ubuntu") {
        if (game.value === "triplea") network.textContent += " · Public TripleA lobby. No password. Allow inbound TCP 3303 before starting.";
        if (game.value === "trackmania")
          network.textContent += " · LAN only. Join from the same network.";
        if (["goldeneye-source","team-fortress-2:open-fortress"].includes(game.value))
          network.textContent += " · No join password. Restrict access to trusted players.";
        if (game.value === "arma-3") network.textContent += " · Base game, Stratis co-op. No password. Restrict access to trusted players.";
      }
      if (caps?.system === "windows") {
        const spec = hostGames[game.value];
        if (game.value === "rust" || ["openmerc","fdfmod","csla","firestorm","renx","rvgl","mohaa","trackmania","bf42"].includes(spec.ownerSource)) network.textContent += " · No join password. Restrict access to trusted players on your network.";
        else if (spec.ownerSource === "triplea")
          network.textContent += " · Public TripleA lobby. No password. Allow inbound TCP 3303.";
        else if (spec.ownerSource === "steam-lan" || spec.ownerSource === "ges")
          network.textContent += " · LAN only. Join from the same network.";
        else if (["deus-ex-goty-edition:hx-coop", "unreal-tournament", "ark-survival-evolved", "7-days-to-die"].includes(game.value))
          network.textContent += " · Copy the join password in Forge on the host PC.";
      }
      prompt.hidden =
        restart.hidden =
        run.hidden =
        change.hidden =
        select.hidden =
          true;
      select.replaceChildren();
      select.setAttribute("aria-label", titles[game.value] + " map");
      for (const map of roomMaps()) {
        select.add(new window.Option(mapLabel(map), map));
      }
      select._syncCustomSelect?.();
      state.textContent = "Check status to view game controls.";
      online = false;
    }
    choose();
    game.onchange = room.onchange = choose;
    async function send(action) {
      if (busy) return;
      busy = true;
      const viewing = action.action === "rvgl";
      if (!viewing) {
        lobby.hidden = true;
        lobby.replaceChildren();
      }
      prompt.hidden = keyBox.hidden = true;
      if (!viewing) {
        invite.hidden = tools.hidden = enter.hidden = mods.hidden = copyBox.hidden = true;
        usage.textContent = "";
        players.replaceChildren();
        connection.textContent = "";
      }
      const fields = [run, change, status, select, restart, game, room];
      if (viewing) fields.push(...lobby.querySelectorAll("button"));
      if (caps)
        action = { ...action, game: game.value, room: Number(room.value) };
      fields.forEach((btn) => (btn.disabled = true));
      const id = machine.id;
      let key = crypto.randomUUID();
      state.textContent = "Waiting for the host…";
      try {
        await request({ op: "enqueue", key, id, action });
        for (let i = 0; i < 60 && host.isConnected; i++) {
          await new Promise((resolve) => setTimeout(resolve, 2000));
          if (!host.isConnected) return;
          const job = await request({ op: "result", key, id });
          if (["queued", "leased"].includes(job.state)) continue;
          if (job.state !== "done" || !job.output) break;
          const result = job.output;
          if (viewing) {
            if (!result.frame || result.port !== base(game.value)) break;
            showLobby(result.frame);
            state.textContent = "Running · Host lobby updated";
            return;
          }
          stopOnly = result.phase === "blocked";
          if (stopOnly) {
            online = false;
            run.hidden = false;
            run.textContent = "Stop game";
            restart.hidden = change.hidden = select.hidden = true;
            state.textContent = "Host files or approval changed. Stop the game and recheck the installation before playing.";
            return;
          }
          if (result.detail === "downloading" && i >= 8) {
            // A first download can take an hour. Free the panel and allow a cancel.
            stopOnly = true;
            online = false;
            run.hidden = false;
            run.textContent = "Cancel download";
            restart.hidden = change.hidden = select.hidden = true;
            state.textContent =
              "Downloading " + (game.value === "team-fortress-2:open-fortress" ? "Team Fortress 2 for Open Fortress" : titles[game.value]) +
              " from " + source() + ". The game starts by itself when this finishes. You can close PlayBound and check status later.";
            return;
          }
          if (result.phase === "starting" || result.phase === "stopping" || result.installing) {
            state.textContent = result.installing ? "Installing " + result.installing.split("/")[1] + " and anything it needs…" : result.detail === "downloading"
              ? "Checking " + source() + " for " + titles[game.value] + "…"
              : "Updating " +
                titles[game.value] +
                "… Waiting for the server.";
            if (i < 52) {
              key = crypto.randomUUID();
              await request({
                op: "enqueue",
                key,
                id,
                action: {
                  action: "status",
                  game: game.value,
                  room: Number(room.value),
                },
              });
              continue;
            }
            online = false;
            run.hidden = restart.hidden = change.hidden = select.hidden = true;
            state.textContent = result.installing
              ? "Still installing the mod. Check status again shortly."
              : result.phase === "stopping"
              ? "Still stopping. Check status again shortly."
              : "Still starting. Check status again shortly.";
            return;
          }
          online = result.online;
          const port = base(game.value) + Number(room.value) - 1;
          if (online && hostGames[game.value].access?.length !== 0 && machine.joinAddress && result.port === port) {
            connection.textContent =
              "Game address · " +
              (game.value === "hurry-curry" ? "ws://" : "") +
              machine.joinAddress +
              ":" +
              port +
              (machine.cloud
                ? " · Allow guests in Orbit before inviting them."
                : " · Observed internet address. Check port forwarding and your firewall before inviting friends.") +
              (result.joinPassword ? " · Password: " + result.joinPassword : "") +
              (result.adminPassword ? " · Admin password (keep private): " + result.adminPassword : "");
            enter.hidden = !join;
            machineJob = key;
            invite.hidden = !party || result.limit === 1;
          }
          if (online && caps?.rvglLobbyV1 && game.value === "re-volt-rvgl:rvgl-online") showLobby();
          if (online && caps?.rosterV1 && game.value === "openarena") {
            for (const player of result.roster ?? []) {
              const item = tag(players, "div", "");
              tag(item, "span", player.name + " ");
              const kick = tag(item, "button", "Kick");
              kick.type = "button";
              kick.onclick = () =>
                review(
                  { action: "kick", player: player.id },
                  "Remove " +
                    player.name +
                    " from this round? They can rejoin.",
                );
            }
          }
          if (result.rssMB != null)
            usage.textContent =
              result.rssMB +
              " MB RAM · " +
              result.cpuCores +
              " CPU cores on average since start";
          if (caps?.settingsV1 && result.limit && !(caps.system === "windows" && hostGames[game.value].ownerFolder)) {
            tools.hidden = false;
            limit.value = String(result.limit);
            limit._syncCustomSelect?.();
            limit.disabled = configure.disabled = online;
            limit.hidden = configure.hidden = Boolean(hostGames[game.value].fixed);
            backup.disabled = world() && (online || !result.worldReady);
            restore.disabled = online || !result.backup;
            hint.textContent = world()
              ? (online ? "Stop the game to back up or restore. " : "") +
                (result.backup
                  ? "Local world snapshot available."
                  : result.worldReady
                    ? "No world snapshot yet."
                    : "Start the game once to create your world.")
              : (online
                  ? "Stop the game to change capacity or restore settings. "
                  : "") +
                (result.backup
                  ? "Server settings backed up on this machine."
                  : "No settings backup yet.");
            if (!online && result.savedMap) {
              select.value = result.savedMap;
              select._syncCustomSelect?.();
            }
          }
          showMods(result);
          showCopy(!online && result.worldReady);
          const needsKey = result.key === "missing";
          if (!online) showKey(result.key, result.detail === "key");
          run.hidden = needsKey;
          restart.hidden = !online;
          change.hidden = noMaps() || !online;
          select.hidden = needsKey || noMaps() || (!caps && !online);
          run.textContent = online ? "Stop game" : "Start game";
          if (result.map) {
            select.value = result.map;
            select._syncCustomSelect?.();
          }
          state.textContent = online
            ? "Running · " +
              (noMaps()
                ? hostGames[game.value].mode
                : mapLabel(result.map) || "Map unavailable") +
              " · " +
              (result.players ?? "Unknown") +
              " players"
            : needsKey
              ? "Add your " + keyFor()?.name + " to start " + titles[game.value] + "."
            : result.phase === "failed"
              ? result.detail === "key"
                ? titles[game.value] + " didn’t accept the saved key. Create a new one, replace it below and start the game again."
                : result.detail === "disk"
                ? "This machine needs more free disk space. Allow " + download().diskGB + " GB for " + titles[game.value] + ", then start it again."
                : result.detail === "download"
                  ? "The download from " + source() + " didn’t finish. Start the game again to resume it."
                  : "The server exited. Check the host before starting again."
              : "Game stopped" +
                (machine.cloud
                  ? ". Your provider may still charge for this instance."
                  : ".");
          return;
        }
        throw Error("No response");
      } catch {
        if (viewing) {
          showLobby();
          state.textContent = "Lobby unavailable. Refresh the preview before sending another command.";
          return;
        }
        state.textContent =
          "Could not confirm the game state. Check status before retrying.";
        restart.hidden = run.hidden = change.hidden = select.hidden = true;
      } finally {
        busy = false;
        fields.forEach((btn) => (btn.disabled = false));
      }
    }
    const review = (action, description) => ask(description, () => send(action));
    function ask(description, accept) {
      prompt.replaceChildren();
      prompt.hidden = false;
      tag(prompt, "p", description);
      const cancel = tag(prompt, "button", "Cancel");
      cancel.type = "button";
      cancel.onclick = () => {
        prompt.hidden = true;
      };
      const ok = tag(prompt, "button", "Confirm");
      ok.type = "button";
      ok.onclick = accept;
      cancel.focus();
    }
    restart.onclick = () =>
      review(
        noMaps()
          ? { action: "restart" }
          : { action: "restart", map: select.value },
        "Restart " +
          titles[game.value] +
          (noMaps() ? "" : " on " + select.value) +
          " and disconnect players?",
      );
    status.onclick = () => send({ action: "status" });
    run.onclick = () =>
      online || stopOnly
        ? review(
            { action: "stop" },
            "Stop " +
              titles[game.value] +
              " and disconnect all players? This does not stop the machine.",
          )
        : send(
            caps && !noMaps()
              ? { action: "start", map: select.value }
              : { action: "start" },
          );
    change.onclick = () =>
      review(
        { action: "map", map: select.value },
        (game.value === "teeworlds" ||
        game.value === "teeworlds:ddnet" ||
        caps?.system === "windows" ||
        caps?.basePort === 27969 ||
        machine.cloud === "windows"
          ? "Restart the server and switch to "
          : "End the current round and switch to ") +
          select.value +
          "?",
      );
  }
  // Keep the usage figures current while this list is on screen. Drawing the list again replaces it.
  const first = host.querySelector("article");
  if (!live.size) return;
  const refresh = async () => {
    if (!first.isConnected) return;
    if (!document.hidden) {
      try {
        const current = await request({ op: "list" });
        for (const machine of current.machines) live.get(machine.id)?.(machine);
      } catch {
        // The figures stay as they are. The next try can succeed.
      }
    }
    setTimeout(refresh, 15000);
  };
  setTimeout(refresh, 15000);
}
