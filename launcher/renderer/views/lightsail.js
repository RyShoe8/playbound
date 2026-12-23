import { machineGames as hostGames } from "./hostGames.js";
// Keep all credentials and the final paid confirmation outside the renderer.
export async function mountLightsail(panel, manage, transport = null, cloudPlan = () => null) {
  const call = async (op, fields = {}) => {
    const result = await (transport || window.playbound.localHostRequest)({
      op,
      ...fields,
    });
    if (result?.error) throw Error(result.error);
    return result;
  };
  const { regions, preview, deployment, guided, account, signedWindows } =
    await call("cloudInfo");
  panel.replaceChildren();
  function element(parent, tag, text, css) {
    const node = document.createElement(tag);
    if (css) node.className = css;
    node.textContent = text;
    parent.append(node);
    return node;
  }
  element(
    panel,
    "p",
    preview
      ? "PlayBound Orbit · Offline preview"
      : "PlayBound Orbit · Private deployment",
    "site-eyebrow",
  );
  element(
    panel,
    "h2",
    guided
      ? "Game servers in your Lightsail account"
      : "OpenArena in your Lightsail account",
  );
  element(
    panel,
    "p",
    preview
      ? "Simulation only. Prices are examples. No AWS requests or charges."
      : "AWS bills your account separately until the instance is deleted. Stopping the game does not stop billing. Both systems install OpenArena, Teeworlds, DDNet, OpenRA and its supported editions, OpenHV, OpenE2140, Luanti, SuperTuxKart, OpenRCT2, RimWorld Together, Mindustry and YSoccer. Windows allows only your IPv4 on UDP 2759, 27960, 8303, 28460 and 30000 and TCP 1234, 1255, 1275, 1295, 1315, 1335, 1355, 11753 and 25590, plus TCP and UDP 6567 and 24500. Ubuntu adds Hedgewars, Freeciv, FlightGear (built with CMake and G++), Hurry Curry!, Terraria, Factorio, Hypersomnia, Red Eclipse, Xonotic, AssaultCube, The Battle for Wesnoth, BZFlag, and OpenTTD and initially allows only your IPv4 on UDP 27960. Steam games such as Valheim, Rust and Satisfactory download from Steam when you first start them. Renegade X and Firestorm download from Totem Arts and GitHub, and Renegade X also uses DirectX files from Microsoft. Games made for Windows run through Wine. Installing SteamCMD accepts the Steam Subscriber Agreement at store.steampowered.com/subscriber_agreement.",
  );
  const auth = element(panel, "div", "", "workspace-actions");
  const controls = element(panel, "div", "", "workspace-actions");
  const summary = element(panel, "p", "");
  const actions = element(panel, "div", "", "workspace-actions");
  const status = element(panel, "p", "");
  status.setAttribute("role", "status");
  let busy = false,
    timer;
  function button(parent, text, fn, primary = false) {
    const btn = element(
      parent,
      "button",
      text,
      primary ? "btn-primary" : "btn-secondary",
    );
    btn.type = "button";
    btn.onclick = () => perform(fn);
    return btn;
  }
  async function perform(fn) {
    if (busy) return;
    busy = true;
    clearTimeout(timer);
    const fields = panel.querySelectorAll("button,select,input");
    fields.forEach((f) => (f.disabled = true));
    try {
      status.textContent = "Working...";
      await fn();
    } catch (e) {
      status.textContent = e.message;
      const result = await call("cloudInfo").catch(() => null);
      if (guided && result && !result.account && account) {
        await mountLightsail(panel, manage, transport, cloudPlan);
        return;
      }
      if (result?.deployment && (!guided || result.account))
        showDeployment(result.deployment, false, e.message);
    } finally {
      fields.forEach((f) => (f.disabled = false));
      busy = false;
    }
  }
  function select(parent, title, choices) {
    const label = element(parent, "label", title + " ");
    const field = element(label, "select", "", "site-select");
    field.setAttribute("aria-label", title);
    for (const [value, text] of choices)
      field.add(new window.Option(text, value));
    return field;
  }
  function showDeployment(d, poll = true, error = "") {
    controls.replaceChildren();
    actions.replaceChildren();
    if (!d) {
      start();
      return;
    }
    summary.textContent = d.imported
      ? d.name +
        " · " +
        d.zone +
        " · Existing instance. Your AWS billing and firewall are unchanged."
      : d.name +
        " / " +
        d.zone +
        " / " +
        (d.os === "ubuntu" ? "Ubuntu 24.04" : "Windows Server 2022") +
        " / $" +
        d.plan.usd +
        " USD per month" +
        (preview ? " simulated" : "");
    status.textContent = error || d.stage;
    async function refresh() {
      const next = await call("cloudRefresh");
      if (!next) {
        if (guided) {
          await manage();
          return;
        }
        start();
        status.textContent = d.imported
          ? "Disconnected. Your AWS instance still exists."
          : "Instance removal confirmed. Machine reservation released.";
        return;
      }
      if (!guided && next.stage === "connected" && d.stage !== "connected") {
        status.textContent = "Starting OpenArena...";
        await call("connect");
      }
      showDeployment(next);
    }
    if (d.stage === "connected") {
      if (guided && !d.imported) {
        const access = element(controls, "details", "");
        element(
          access,
          "summary",
          d.os === "ubuntu" ? "Game access for friends" : "Game connections",
        );
        element(
          access,
          "p",
          d.os === "ubuntu"
            ? "Allow each friend’s public IPv4 address on the selected game’s public ports. Anyone on that address can connect until you remove it. Ending the party does not close the port."
            : "Windows limits game access to the original connection’s IPv4 address.",
        );
        const ports = [];
        const inGameOnly = new Set();
        for (const {
          title: game,
          port: base,
          tcp,
          both,
          rooms,
          access,
        } of Object.entries(hostGames).filter(([key, g]) => {
          if (d.installedGames && !d.installedGames.includes(key)) return false;
          if (d.os === "ubuntu")
            return !!d.installedGames || (!g.managed && !g.requiresData);
          return g.windows || (g.windowsPrepared && !!d.installedGames);
        }).map(([,g]) => g))
          for (let i = 0; i < (d.os === "ubuntu" ? (rooms ?? 10) : 1); i++) {
            if (access?.length === 0) inGameOnly.add(String(base + i));
            ports.push([
              String(base + i),
              game +
                " " +
                (i + 1) +
                (access?.length === 0 ? " · In-game connection" : access ? " · " + access.map(rule => {
                  const [protocol, offset] = rule.split("+");
                  return protocol.toUpperCase() + " " + (base + i + Number(offset || 0));
                }).join(", ") : (tcp ? " · TCP " : both ? " · TCP + UDP " : " · UDP ") + (base + i)),
            ]);
          }
        if (!ports.length) {
          element(access, "p", "No installed servers to check yet. Refresh after installing a game.");
        } else {
          const port = select(access, "Server", ports);
          const form = element(access, "div", "");
          let viewAccess;
          port.onchange = () => {
            form.replaceChildren();
            if (viewAccess) viewAccess.hidden = inGameOnly.has(port.value);
          };
          button(access, "Check connection", async () => {
            const target = Number(port.value);
            status.textContent = "Checking server and port " + target + "…";
            const check = await call("cloudCheck", { id: d.id, port: target });
            status.textContent = check.message;
          });
          if (d.os === "ubuntu")
            viewAccess = button(access, "View access", async () => {
              const target = Number(port.value);
              const data = await call("cloudGuests", { id: d.id, port: target });
              if (Number(port.value) !== target) return;
              form.replaceChildren();
              status.textContent =
                "Access loaded. Review changes before applying.";
              element(
                form,
                "p",
                (data.enabled ? "Allowed" : "Closed") + " · Owner " + data.owner,
              );
              const label = element(
                form,
                "label",
                "Guest addresses (separate with commas) ",
              );
              const guests = element(label, "input", "");
              guests.placeholder = "IPv4 addresses";
              guests.maxLength = 300;
              guests.value = data.guests.join(", ");
              if (data.reviewUnavailable)
                element(
                  form,
                  "p",
                  "Couldn’t check party requests. Reopen View access to retry.",
                );
              for (const ip of data.requests ?? []) {
                if (data.guests.includes(ip) || ip === data.owner) continue;
                button(form, "Add party request · " + ip, async () => {
                  guests.value = [
                    ...new Set([
                      ...guests.value.split(/[,\s]+/).filter(Boolean),
                      ip,
                    ]),
                  ].join(", ");
                  status.textContent =
                    "Added for review. No firewall changes yet.";
                });
              }
              const apply = async (enabled) => {
                const addresses = enabled
                  ? guests.value.split(/[,\s]+/).filter(Boolean)
                  : [];
                const res = await call("cloudAccess", {
                  id: d.id,
                  port: target,
                  enabled,
                  guests: addresses,
                  requested: addresses.filter(
                    (ip) =>
                      data.requests?.includes(ip) && !data.guests.includes(ip),
                  ),
                });
                status.textContent = res.message;
                form.replaceChildren();
              };
              button(
                form,
                data.enabled ? "Review changes" : "Review and open port",
                () => apply(true),
              );
              if (target !== 27960 && data.enabled)
                button(form, "Close game access", () => apply(false));
            });
          port.onchange();
        }
      }
      button(
        actions,
        preview
          ? "Manage simulated server"
          : guided
            ? "Manage game servers"
            : "Manage OpenArena",
        manage,
        true,
      );
    } else if (poll && !/check aws/i.test(d.stage)) {
      timer = setTimeout(
        () => {
          if (panel.isConnected && status.isConnected) void perform(refresh);
        },
        preview ? 300 : 10000,
      );
    }
    button(actions, "Refresh deployment", refresh);
    if (!preview && !guided)
      button(actions, "Reconnect AWS account", async () => {
        await call("cloudLogin");
        await refresh();
      });
    if (d.imported) {
      button(actions, "Disconnect from PlayBound", async () => {
        await call("cloudDetach", { id: d.id });
        if (guided) {
          await manage();
          return;
        }
        showDeployment(null);
        status.textContent =
          "Disconnected. The instance, files and AWS charges remain.";
      });
    } else if (!d.deleting)
      button(
        actions,
        preview ? "Reset simulation" : "Delete AWS instance",
        async () => {
          const next = await call("cloudDelete", { id: d.id });
          if (preview && next)
            showDeployment(await call("cloudDelete", { id: d.id }));
          else if (guided && !next) await manage();
          else showDeployment(next, true);
        },
      );
  }
  function start() {
    controls.replaceChildren();
    actions.replaceChildren();
    summary.textContent = "";
    status.textContent = preview
      ? "Choose a region and operating system."
      : guided
        ? "Check for a server you already own before renting one."
        : "Use AWS CLI v2 browser login with the playbound-hosting profile.";
    if (!preview && !guided)
      button(controls, "Connect AWS account", async () => {
        await call("cloudLogin");
        status.textContent = "AWS sign-in complete.";
      });
    const location = select(
      controls,
      "Region",
      regions.map((id, i) => [
        id,
        ["Virginia", "Ohio", "Oregon", "London", "Frankfurt", "Sydney"][i],
      ]),
    );
    const region = cloudPlan()?.region;
    if (regions.includes(region)) location.value = region;
    const os = select(controls, "System", [
      ["ubuntu", "Ubuntu 24.04"],
      ...(!guided || signedWindows ? [["windows", "Windows Server 2022"]] : []),
    ]);
    location.onchange = os.onchange = () => {
      summary.textContent = "";
      actions.replaceChildren();
      status.textContent = "Refresh the available plans.";
    };
    button(controls, "Use existing Ubuntu server", async () => {
      actions.replaceChildren();
      const found = await call("cloudDiscover", { region: location.value });
      summary.textContent =
        (preview ? "Simulation" : "Account " + found.account) +
        " · Ubuntu 24.04 · No new instance";
      if (!found.hosts.length) {
        status.textContent =
          "No compatible running Ubuntu servers with a public IPv4 address and at least 4 GB of memory found here.";
        return;
      }
      const pick = select(
        actions,
        "Existing server",
        found.hosts.map((h) => [
          h.name,
          h.name + " · " + h.zone + " · " + h.ram + " GB",
        ]),
      );
      status.textContent =
        "Use a dedicated server already trusted by this PC over SSH. PlayBound installs game services and leaves firewall settings unchanged.";
      button(
        actions,
        preview ? "Simulate connection" : "Review installation",
        async () => {
          status.textContent =
            "Checking the machine and installing PlayBound services…";
          showDeployment(await call("cloudImport", { name: pick.value }));
        },
        true,
      );
    });
    button(
      controls,
      "Show plans",
      async () => {
        actions.replaceChildren();
        const q = await call("cloudQuote", {
          region: location.value,
          os: os.value,
        });
        summary.textContent = preview
          ? "Example monthly AWS prices"
          : "Account " +
            q.account +
            " / " +
            q.zone +
            " / Game access from " +
            q.ip;
        const needs = os.value === "ubuntu" && cloudPlan();
        const eligible = needs ? q.plans.filter((p) =>
          p.ram >= needs.ram && (!needs.cores || p.cpu >= needs.cores) && (!needs.disk || p.ssd >= needs.disk)
        ) : q.plans;
        if (!eligible.length) {
          status.textContent = "No plan here meets the known requirements for your games. Try another region or change your picks.";
          return;
        }
        const options = select(
          actions,
          "Server",
          eligible.map((p) => [
            p.id,
            p.ram +
              " GB RAM / " +
              p.cpu +
              " vCPU / " +
              p.ssd +
              " GB SSD / $" +
              p.usd +
              " USD per month",
          ]),
        );
        status.textContent = preview
          ? "Try the full setup without creating a server."
          : "Review the cost before confirming. Transfer overages and taxes may apply.";
        if (needs) status.textContent += needs.exact
          ? " Showing plans that meet your Orbit estimate."
          : " Showing plans that meet known requirements. Some measurements are missing or out of date.";
        button(
          actions,
          preview ? "Simulate deployment" : "Review and deploy",
          async () =>
            showDeployment(
              await call("cloudCreate", { bundle: options.value }),
            ),
          true,
        );
      },
      true,
    );
  }
  if (guided) {
    if (!account) {
      if (deployment)
        summary.textContent =
          deployment.name +
          " · " +
          deployment.region +
          " · Reconnect the owning AWS account to manage this deployment. AWS billing continues.";
      element(
        auth,
        "p",
        "Use your AWS IAM Identity Center access portal. Choose the account and role in PlayBound after browser approval. Temporary access lasts until sign-out or expiry. No AWS keys are saved.",
      );
      const portal = element(
        element(auth, "label", "AWS access portal "),
        "input",
        "",
        "site-select",
      );
      portal.type = "url";
      portal.placeholder = "https://example.awsapps.com/start";
      portal.autocomplete = "off";
      const region = element(
        element(auth, "label", "Identity Center home region "),
        "input",
        "",
        "site-select",
      );
      region.placeholder = "us-east-1";
      region.autocomplete = "off";
      button(
        auth,
        "Connect AWS account",
        async () => {
          status.textContent =
            "Approve sign-in in the AWS browser window, then choose your account and role.";
          await call("cloudLogin", {
            startUrl: portal.value.trim(),
            homeRegion: region.value.trim(),
          });
          await mountLightsail(panel, manage, transport, cloudPlan);
        },
        true,
      );
      return;
    }
    element(auth, "span", "AWS account " + account);
    button(auth, "Disconnect AWS sign-in", async () => {
      await call("signOut");
      panel.replaceChildren();
      element(
        panel,
        "p",
        "AWS session cleared. Running servers and charges continue. Reopen Orbit to reconnect.",
      );
    });
  }
  showDeployment(deployment);
}

export async function mountOrbit(host, refresh, cloudPlan) {
  const send = (body) => window.playbound.hostingOrbit(body);
  const inventory = await send({ op: "inventory" });
  if (!inventory?.available && !inventory?.entries?.length) return;
  const details = document.createElement("details");
  details.className = "site-panel site-pad pb-host-setup";
  const title = document.createElement("summary");
  title.textContent =
    "Orbit · Amazon Lightsail" +
    (inventory.entries.length ? " (" + inventory.entries.length + ")" : "");
  const panel = document.createElement("div");
  details.append(title, panel);
  host.prepend(details);
  const picker = document.createElement("select");
  picker.className = "site-select";
  picker.setAttribute("aria-label", "Orbit deployment");
  picker.add(new window.Option("Choose a deployment", ""));
  for (const d of inventory.entries)
    picker.add(
      new window.Option(
        d.name +
          " · " +
          d.region +
          " · " +
          (d.imported ? "Existing server" : "$" + d.usd + "/month") +
          " · " +
          d.stage,
        d.id,
      ),
    );
  if (inventory.available)
    picker.add(new window.Option("Connect or create a server", "new"));
  details.insertBefore(picker, panel);
  picker.onchange = async () => {
    panel.replaceChildren();
    if (!picker.value) return;
    picker.disabled = true;
    try {
      const result = await send({
        op: "select",
        id: picker.value === "new" ? null : picker.value,
      });
      if (!result.ok) throw Error(result.error);
      await mountLightsail(panel, refresh, send, cloudPlan);
    } catch (error) {
      panel.textContent = error.message;
    } finally {
      picker.disabled = false;
    }
  };
  if (!inventory.entries.length) {
    picker.hidden = true;
    details.ontoggle = () => {
      if (details.open && !picker.value) {
        picker.value = "new";
        void picker.onchange();
      }
    };
  }
}
