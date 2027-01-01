import { streamSetup } from "./streamSetup.js";
// Device setup stays in PlayBound. Pairing secrets never enter this renderer.
export function mountStreaming(root, pcs) {
  const panel = root.querySelector("#native-streaming");
  if (!panel) return;
  const request = (action, params) => window.playbound.nativeStreaming(action, params);
  panel.innerHTML = `<h2>Remote Play</h2>
    <p>To play here, choose Play remotely on any installed game on your other PC. We handle setup the first time.</p>
    <p role="status">Checking this PC…</p><div data-controls></div>`;
  const info = panel.querySelector("[role=status]");
  const controls = panel.querySelector("[data-controls]");
  const run = async (fn) => {
    try {
      return await fn();
    } catch (err) {
      info.textContent = err.message;
    }
  };
  const checked = async (action, params) => {
    const result = await request(action, params);
    if (!result.ok) throw Error(result.error || "Could not complete setup.");
    return result;
  };
  function button(parent, label, fn) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.className = "btn-secondary";
    b.onclick = async () => {
      b.disabled = true;
      try {
        await run(fn);
      } finally {
        b.disabled = false;
      }
    };
    parent.append(b);
    return b;
  }
  function section(label, detail) {
    const d = document.createElement("details");
    const s = document.createElement("summary");
    s.textContent = label;
    const text = document.createElement("p");
    text.textContent = detail;
    const actions = document.createElement("div");
    actions.className = "pb-kit-line";
    actions.style.flexWrap = "wrap";
    d.append(s, text, actions);
    controls.append(d);
    return actions;
  }
  function select(parent, label, options) {
    const el = document.createElement("select");
    el.setAttribute("aria-label", label);
    el.append(new Option(label, ""));
    for (const item of options) el.append(new Option(item.name, item.id));
    if (options.length === 1) el.selectedIndex = 1;
    parent.append(el);
    return el;
  }
  async function show() {
    const state = await checked("status");
    controls.replaceChildren();
    if (!state.supported) {
      info.textContent = "Sign in on Windows to link your computers.";
      return;
    }
    const others = pcs
      .filter((d) => d.platform?.toLowerCase() === "windows")
      .map((d) => ({ name: d.name, id: d.deviceId }));
    const name = (id) => others.find((d) => d.id === id)?.name || "paired PC";
    info.textContent =
      [
        state.host.length ? "Hosting for " + state.host.map(name).join(", ") : "",
        state.client.length ? "Play from " + state.client.map(name).join(", ") : "",
      ]
        .filter(Boolean)
        .join(" · ") || "Link two PCs signed in to the same PlayBound account.";
    if (state.hosting)
      button(controls, "Stop hosting", async () => {
        await checked("stopHost");
        await show();
      });
    if (state.playing) {
      const v = state.quality;
      if (v)
        info.textContent +=
          " · " +
          [
            v.codec,
            v.shownFps != null ? v.shownFps + " fps" : "",
            v.rttMs != null ? v.rttMs + " ms round trip" : "",
          ]
            .filter(Boolean)
            .join(" · ");
      button(controls, "Leave game running", async () => {
        await checked("leave");
        await show();
      });
      if (state.canEnd)
        button(controls, "End game on PC…", async () => {
          await checked("quit");
          await show();
        });
    }
    const title = document.createElement("h3");
    title.textContent = "Play games from this PC";
    const line = document.createElement("div");
    line.className = "pb-kit-line";
    line.style.flexWrap = "wrap";
    controls.append(title, line);
    const receiving = select(line, "Receiving PC", others);
    const controller = document.createElement("input");
    controller.type = "checkbox";
    const primary = button(line, "Set up hosting", async () => {
      if (!receiving.value) throw Error("Choose the computer you want to play on.");
      if (!(await streamSetup("setupHost", { deviceId: receiving.value, controller: controller.checked }, line)))
        return;
      await show();
      info.textContent =
        "Choose Play remotely on " +
        name(receiving.value) +
        ". Use the pairing PIN in Rubylight, then approve the first game here.";
    });
    primary.className = "btn-primary";
    if (!others.length) {
      primary.disabled = true;
      const note = document.createElement("p");
      note.textContent = "Sign in to PlayBound on your other Windows PC, then refresh your computers below.";
      controls.append(note);
    }
    if (state.hostRunning) button(line, "Open Rubylight", () => checked("console"));
    const host = section(
      "Advanced setup",
      "For custom installations, add a visible application called PlayBound in Rubylight. Paste this main command, run as your regular user and pair Nightjar. Choose a receiving PC above, then start the pairing test.",
    );
    const code = document.createElement("input");
    code.readOnly = true;
    code.value = state.command;
    code.setAttribute("aria-label", "Rubylight command");
    host.append(code);
    button(host, "Copy command", async () => {
      await window.playbound.clipboardWrite(state.command);
      info.textContent = "Command copied.";
    });
    if (!state.hostRunning) button(host, "Rubylight downloads", () => checked("hostDownload"));
    const label = document.createElement("label");
    label.append(
      controller,
      " Wait for an Xbox-compatible controller before launching. Press a button in Nightjar during the pairing test and each start.",
    );
    host.append(label);
    button(host, "Test pairing", async () => {
      if (!receiving.value) throw Error("Choose a receiving PC first.");
      info.textContent = "On the receiving PC, open PlayBound in Nightjar within 90 seconds.";
      const cancel = button(host, "Cancel test", () => checked("cancelPair"));
      try {
        await checked("enroll", { deviceId: receiving.value, controller: controller.checked });
        await show();
      } finally {
        cancel.remove();
      }
    });
    const client = host;
    if (!state.clientInstalled) button(client, "Nightjar downloads", () => checked("clientDownload"));
    const gaming = select(client, "Gaming PC", others);
    let pairing;
    button(client, "Find paired PCs", async () => {
      const { hosts } = await checked("discover");
      if (!hosts?.length) throw Error("No idle paired PC found. Check that Rubylight is running and paired.");
      pairing?.remove();
      pairing = document.createElement("div");
      pairing.className = "pb-kit-line";
      client.append(pairing);
      const paired = select(pairing, "Nightjar PC", hosts);
      button(pairing, "Connect", async () => {
        if (!gaming.value || !paired.value) throw Error("Select both computer names.");
        await checked("bind", { deviceId: gaming.value, host: paired.value });
        await show();
      });
    });
    const guest = section(
      "Play with friends",
      "Open Rubylight’s Stream in the browser page, then Guests → Open to guests. Share short-lived controller invitations privately. Guests need a direct connection to your PC.",
    );
    button(guest, state.hostRunning ? "Open Rubylight" : "Set up Rubylight", () =>
      streamSetup("guestHost", {}, guest),
    );
    button(guest, "Join with invite", openGuestStream);
    button(guest, "Guest setup", () => checked("guests"));
    for (const deviceId of new Set([...state.host, ...state.client]))
      button(controls, "Forget link to " + name(deviceId), async () => {
        if (
          !confirm(
            "Remove the PlayBound link? Revoke the device separately in Rubylight to stop independent access.",
          )
        )
          return;
        await checked("forget", { deviceId });
        await show();
      });
  }
  void run(show);
}

export async function openGuestStream() {
  if (document.getElementById("pb-guest-join")) return;
  const d = document.createElement("dialog");
  d.id = "pb-guest-join";
  d.className = "pb-kit-panel";
  d.style.cssText =
    "margin:auto;max-width:min(440px,90vw);color:inherit;background:var(--panel,#151925);padding:24px;border-radius:16px";
  d.innerHTML = `<form><h2>Join a Rubylight stream</h2><p>Paste the private guest link from your host. It opens in your browser. Check the host address before joining.</p>
  <input type="password" autocomplete="off" required placeholder="Guest link" aria-label="Guest link" style="width:100%"><p role="status"></p><div class="pb-kit-line"><button type="button">Cancel</button><button type="submit">Join stream</button></div></form>`;
  d.onclose = () => d.remove();
  d.querySelector("button").onclick = () => d.close();
  d.querySelector("form").onsubmit = async (e) => {
    e.preventDefault();
    const result = await window.playbound.nativeStreaming("guest", { url: d.querySelector("input").value.trim() });
    if (result.ok) d.close();
    else d.querySelector("[role=status]").textContent = result.error;
  };
  document.body.append(d);
  d.showModal();
}
