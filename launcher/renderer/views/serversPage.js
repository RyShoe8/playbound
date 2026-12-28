// My Servers for someone with a plan, on the website and in the launcher.
// Keep both copies identical.
import { describeInstall } from "./installText.js";
import { PARK_LIMIT, PARK_TYPES, parkExtension } from "./park.js";
import { rentalCredential } from "./rentalCredential.js";

function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null) continue;
    if (key === "class") node.className = value;
    else if (key.startsWith("on") || typeof value === "boolean" || key === "value") node[key] = value;
    else node.setAttribute(key, value);
  }
  if (tag === "button" && !props.type) node.type = "button";
  node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false && c !== ""));
  return node;
}
const plural = (n, word) => n + " " + word + (n === 1 ? "" : "s");
const price = (p) => (p.currency === "usd" || !p.currency ? "$" : p.currency.toUpperCase() + " ") + (p.priceCents / 100).toFixed(2);
const day = (at) => new Date(at).toLocaleDateString();
const VISIBILITY = { public: "Public", unlisted: "Unlisted", private: "Hidden" };
const ROLES = { administrator: "Administrator", moderator: "Moderator" };

export function editionName(game) {
  const name = game.editionTitle || game.editionSlug?.replace(/-/g, " ") || "Base game";
  const prefix = game.gameTitle + " — ";
  return name.startsWith(prefix) ? name.slice(prefix.length) : name;
}

export function serverStatus(s) {
  if (!s.online) return s.runtimeState === "failed" ? ["Start failed", "bad"] : ["Offline", "off"];
  if (s.runtimeState === "running") return ["Online", "on"];
  if (s.runtimeState === "failed") return ["Start failed", "bad"];
  return ["Starting", "wait"];
}

/** Slots, servers and buttons for the plan as it stands. */
export function planState(me) {
  const sub = me.subscription;
  const usable = Math.min(sub.slotCapacity, sub.scheduledChange?.targetSlots || sub.slotCapacity);
  const used = sub.allocatedSlots || 0;
  const billed = sub.source === "stripe";
  const settled = billed && sub.status === "active" && !sub.cancelAtPeriodEnd && !sub.scheduledChange && !me.pendingUpgradeSlots;
  return {
    used,
    free: Math.max(0, usable - used),
    running: sub.runningServers || 0,
    most: Math.ceil(usable / 8),
    full: Boolean(me.limits && (me.servers || []).length >= me.limits.maxSavedServers),
    cancel: billed && ["active", "past_due"].includes(sub.status),
    sizes: settled ? (me.packages || []).filter((p) => p.slots !== sub.slotCapacity) : [],
  };
}

/** One section that is only redrawn when what it shows has changed. */
function section(draw) {
  const node = h("section", { class: "sv-part" });
  let last;
  return {
    node,
    paint(...data) {
      const next = JSON.stringify(data);
      if (next === last) return;
      last = next;
      const focus = node.contains(document.activeElement) && document.activeElement.dataset.focus;
      const drawn = draw(...data);
      node.hidden = !drawn;
      node.replaceChildren(...(drawn ? [drawn].flat() : []));
      if (focus) node.querySelector('[data-focus="' + CSS.escape(focus) + '"]')?.focus({ preventScroll: true });
    },
  };
}

/**
 * Draw the page and keep it up to date.
 *
 * `config.request(path, method, body)` talks to PlayBound. The rest of the
 * config opens other screens: openServer, openParty, createParty, openGame,
 * openParties, comparePlans, openDiscord, tryPanel, mountPlanner, and
 * `covers` (game slug to picture), `icon` (name to SVG) and `badge` (a name's
 * subscriber badge).
 * @returns {{reload: () => Promise<void>, destroy: () => void}}
 */
export function mountServers(root, first, config) {
  let me = first, busy = false, timer, gone = false;
  const { request } = config;
  const icon = (name) => {
    const node = h("span", { class: "sv-icon", "aria-hidden": "true" });
    node.innerHTML = config.icon(name);
    return node;
  };
  const cover = (slug) => {
    const src = config.covers?.[slug];
    return h("span", { class: "sv-cover" }, src && h("img", { src, alt: "", loading: "lazy", decoding: "async" }));
  };
  const note = h("p", { class: "sv-note", role: "status", hidden: true });
  const say = (text, bad = false) => {
    note.hidden = !text;
    note.textContent = text;
    note.toggleAttribute("data-bad", bad);
  };

  async function reload() {
    clearTimeout(timer);
    try {
      const next = await request("/api/hosting/me");
      if (gone) return;
      if (next?.subscription) me = next;
      paint();
    } catch {
      /* Keep the last good view. */
    }
    again();
  }
  function again() {
    clearTimeout(timer);
    if (gone) return;
    const starting = (me.servers || []).some((s) => s.online && s.runtimeState === "pending");
    timer = setTimeout(() => (!root.isConnected ? destroy() : document.hidden || !root.getClientRects().length ? again() : void reload()), starting ? 4000 : 10000);
  }
  /** Run one change at a time, then show the result. */
  async function run(work, done = "") {
    if (busy) return false;
    busy = true;
    root.toggleAttribute("data-busy", true);
    say("");
    let ok = false;
    try {
      const text = await work();
      ok = true;
      say(typeof text === "string" ? text : done);
    } catch (error) {
      say(error?.message || "Something went wrong. Please try again.", true);
    }
    busy = false;
    root.toggleAttribute("data-busy", false);
    if (ok) await reload();
    return ok;
  }
  const act = (work, done) => () => void run(work, done);
  const billing = (method, body, ask, done) => () => {
    if (ask && !confirm(ask)) return;
    void run(() => request("/api/hosting/subscription", method, body), done);
  };

  const plan = section((sub, packages, pending, limits, servers) => {
    const now = planState({ subscription: sub, packages, pendingUpgradeSlots: pending, limits, servers });
    const name = sub.tierName || "PlayBound Dedicated";
    const sizeButton = (p) => {
      const up = p.slots > sub.slotCapacity;
      const small = !up && now.used > p.slots;
      return h("button", {
        class: "sv-size", disabled: small, title: small ? "Stop some servers first. This size has fewer slots than you’re using." : undefined,
        onclick: up
          ? billing("POST", { slots: p.slots }, `Upgrade to ${p.slots} slots for ${price(p)} per month? Stripe may charge a prorated amount now.`, "Plan upgraded.")
          : billing("PUT", { slots: p.slots }, `Schedule ${p.slots} slots for ${price(p)} per month, starting next billing period? New server starts will be limited to ${p.slots} slots now.`, "Downgrade scheduled for the next billing period."),
      }, h("strong", {}, plural(p.slots, "slot")), h("span", {}, price(p) + " a month"), h("small", {}, up ? "Starts now" : "Starts next period"));
    };
    return h("div", { class: "sv-plan" },
      h("div", { class: "sv-plan-top" },
        icon("arena"),
        h("div", {}, h("p", { class: "sv-eyebrow" }, "Your plan"), h("h2", {}, name), h("p", {}, [sub.regionLabel, sub.status !== "active" && sub.status.replace("_", " ")].filter(Boolean).join(" · "))),
      ),
      h("div", { class: "sv-meters" },
        meter("Player slots in use", now.used, sub.slotCapacity),
        meter("Servers running", now.running, now.most),
      ),
      sub.cancelAtPeriodEnd && h("p", { class: "sv-warn" }, `Your plan ends ${sub.currentPeriodEnd ? "on " + day(sub.currentPeriodEnd) : "after the paid period"}. Your servers stay available until then.`),
      sub.scheduledChange && h("p", { class: "sv-warn" }, `${sub.scheduledChange.targetSlots} slots from ${day(sub.scheduledChange.effectiveAt)}${sub.scheduledChange.state === "preparing" ? ". Billing is still being updated" : ""}. New server starts are limited to ${sub.scheduledChange.targetSlots} slots now.`),
      pending && h("p", { class: "sv-warn" }, `Your upgrade to ${pending} slots is still being confirmed. The extra slots are held for you. Contact hosting support if this doesn’t clear.`),
      limits?.startsDisabled && h("p", { class: "sv-warn" }, "Server starts are paused for now."),
      (now.sizes.length > 0 || now.cancel) && h("details", { class: "sv-change" }, h("summary", {}, "Change or cancel your plan"),
        now.sizes.length > 0 && h("div", { class: "sv-sizes" }, now.sizes.map(sizeButton)),
        now.cancel && h("button", {
          class: "sv-text",
          onclick: billing("PATCH", { cancelAtPeriodEnd: !sub.cancelAtPeriodEnd }, sub.cancelAtPeriodEnd ? "" : `End your ${name} plan after the current paid period? Your servers stay available until then.`, sub.cancelAtPeriodEnd ? "Your plan will renew as before." : "Your plan will end after the paid period."),
        }, sub.cancelAtPeriodEnd ? "Keep my plan" : "Cancel at the end of this period")),
    );
  });
  function meter(label, value, most) {
    const bar = h("span", { class: "sv-bar" }, h("i", {}));
    bar.style.setProperty("--fill", Math.min(100, most ? (value / most) * 100 : 0) + "%");
    return h("div", { class: "sv-meter" }, h("span", {}, label), h("strong", {}, value + " of " + most), bar);
  }

  function serverCard(s, free) {
    const [label, tone] = serverStatus(s);
    const mine = !s.role;
    const fits = s.slots <= free;
    const power = (action) => act(() => request("/api/hosting/servers/" + s.id + "/action", "POST", { action }));
    const install = s.online && s.runtimeState === "pending" && s.install ? describeInstall(s.install) : null;
    return h("li", { class: "sv-server", "data-tone": tone },
      cover(s.gameSlug),
      h("div", { class: "sv-server-copy" },
        h("h3", {}, h("button", { class: "sv-name", "data-focus": "name-" + s.id, onclick: () => config.openServer(s.id) }, s.name)),
        h("p", {}, [s.gameTitle, s.editionSlug?.replace(/-/g, " "), plural(s.slots, "slot"), VISIBILITY[s.visibility], ROLES[s.role]].filter(Boolean).join(" · ")),
        h("p", { class: "sv-status" }, h("i", {}), label + (s.online && s.runtimeState === "running" && s.players !== null && s.players !== undefined ? " · " + s.players + " of " + s.slots + " players" : "")),
        install && h("div", { class: "sv-install" },
          h("span", {}, install.title), h("span", {}, install.percent === null ? "" : install.percent + "%"),
          progress(install), h("small", {}, install.ready)),
        s.runtimeState === "failed" && s.statusReason && h("p", { class: "sv-reason" }, s.statusReason),
      ),
      h("div", { class: "sv-actions" },
        mine && (s.online
          ? h("button", { class: "sv-second", "data-focus": "power-" + s.id, onclick: power("stop") }, "Stop")
          : h("button", { class: "sv-primary", "data-focus": "power-" + s.id, disabled: !fits, title: fits ? undefined : `Needs ${s.slots} free slots. You have ${free}.`, onclick: power("start") }, "Start")),
        h("button", { class: mine && !s.online ? "sv-second" : "sv-primary", "data-focus": "manage-" + s.id, "aria-label": "Manage " + s.name, onclick: () => config.openServer(s.id) }, "Manage"),
      ),
    );
  }
  function progress({ title, ready, percent }) {
    const bar = h("span", { class: "sv-bar", role: "progressbar", "aria-label": title, "aria-valuetext": title + ". " + ready }, h("i", {}));
    if (percent === null) bar.toggleAttribute("data-unknown", true);
    else {
      bar.setAttribute("aria-valuemin", "0");
      bar.setAttribute("aria-valuemax", "100");
      bar.setAttribute("aria-valuenow", String(percent));
      bar.style.setProperty("--fill", Math.max(2, percent) + "%");
    }
    return bar;
  }

  const servers = section((list, free) => [
    h("h2", {}, "Your servers"),
    list.length
      ? h("ul", { class: "sv-servers" }, list.map((s) => serverCard(s, free)))
      : h("div", { class: "sv-empty" }, icon("servers"), h("p", {}, "No saved servers yet."), h("small", {}, "Create one below. It keeps its world and settings when it’s off.")),
  ]);
  const shared = section((list) => list.length > 0 && [h("h2", {}, "Shared with you"), h("ul", { class: "sv-servers" }, list.map((s) => serverCard(s, 0)))]);
  const parties = section((list, boost) => (list.length > 0 || boost?.enabled) && [
    h("h2", {}, "Parties"),
    list.length > 0 && h("ul", { class: "sv-servers" }, list.map((p) => h("li", { class: "sv-server" }, p.gameSlug ? cover(p.gameSlug) : h("span", { class: "sv-cover" }, icon("friends")),
      h("div", { class: "sv-server-copy" }, h("h3", {}, p.name), h("p", {}, plural(p.slots, "slot") + " · " + plural(p.members, "player") + ". The slots come back when the party ends.")),
      h("div", { class: "sv-actions" }, h("button", { class: "sv-second", onclick: () => config.openParty(p.id) }, "Open party"))))),
    boost?.enabled && h("p", { class: "sv-crew" }, h("img", {src:config.crewIcon || "/crew.svg", alt:"", width:30, height:30}), boost.inUse
      ? h("span", {}, "Crew is active in " + boost.inUse.holderUsername + "’s party. ", h("button", { class: "sv-text", onclick: () => config.openParty(boost.inUse.partyId) }, "Open the party"))
      : h("span", {}, `Crew is ready. You or an admin can bring up to ${boost.seats} more friends into a party when community slots are free.`)),
  ].filter(Boolean));

  // Creating a server and starting a party. These keep what someone has typed
  // while the rest of the page refreshes.
  const make = h("section", { class: "sv-part sv-make", id: "create-server" });
  let form = null;
  const starter = h("div", { class: "sv-start" });
  let partySizes = "";
  function paintStarter() {
    const { free, full } = planState(me);
    const sizes = [4, 8, 12, 16, 20, 24, 28, 32].filter((n) => n <= free);
    const key = sizes.join() + full + (me.limits?.maxSavedServers || "") + Boolean(form);
    if (key === partySizes) return;
    partySizes = key;
    const chosen = starter.querySelector("select")?.value;
    const picker = h("select", { "aria-label": "Party slots" }, sizes.map((n) => h("option", { value: String(n) }, n + " slots")));
    if (sizes.length) picker.value = String(sizes.includes(Number(chosen)) ? chosen : sizes.includes(8) ? 8 : sizes.at(-1));
    starter.replaceChildren(
      h("button", { class: "sv-card", disabled: full || !me.games?.length, onclick: () => openForm() }, icon("servers"), h("span", {}, h("strong", {}, "Create a server"), h("small", {}, full ? `You’ve saved ${me.limits.maxSavedServers} servers, the most a plan can keep. Delete one to create another.` : me.games?.length ? "Pick a game, name it and start it." : "No games are available for new servers right now."))),
      h("div", { class: "sv-card" }, icon("friends"), h("span", {}, h("strong", {}, "Start a party on your plan"),
        sizes.length
          ? h("span", { class: "sv-party" }, picker, h("button", { class: "sv-second", onclick: () => void run(async () => config.openParty((await config.createParty({ subscriptionSlots: Number(picker.value), visibility: "friends" })).id)) }, "Start a party"))
          : h("small", {}, "No free slots right now. Stop a server first."))),
    );
  }
  function openForm(preset) {
    form = createForm(preset);
    make.replaceChildren(form);
    paintStarter();
    form.elements.game.focus({ preventScroll: true });
    make.scrollIntoView({ block: "start" });
  }
  function closeForm() {
    form = null;
    make.replaceChildren(starter);
    paintStarter();
  }
  function createForm(preset) {
    const games = me.games.filter((g) => !g.blocked && g.sizes?.length).sort((a, b) => a.gameTitle.localeCompare(b.gameTitle) || editionName(a).localeCompare(editionName(b)));
    const titles = [...new Map(games.map((g) => [g.gameSlug, g.gameTitle]))];
    const select = (name, options) => h("select", { name }, options.map(([value, text]) => h("option", { value: String(value) }, text)));
    const field = (label, control, hint) => h("label", { class: "sv-field" }, h("span", {}, label), control, hint);
    const game = select("game", titles);
    const edition = select("profileKey", []);
    const slots = select("slots", []);
    const editionField = field("Edition", edition);
    const slotLabel = h("span", {});
    const slotHint = h("small", {});
    const extra = h("div", { class: "sv-extra" });
    const save = h("button", { type: "submit", class: "sv-second", value: "save" }, "Save setup");
    const start = h("button", { type: "submit", class: "sv-primary", value: "start" }, "Create and start");
    let park = "";
    const current = () => games.find((g) => g.profileKey === edition.value);
    const fill = (node, options, value) => {
      node.replaceChildren(...options.map(([v, text]) => h("option", { value: String(v) }, text)));
      if (value !== undefined && options.some(([v]) => String(v) === String(value))) node.value = String(value);
      node._syncCustomSelect?.();
    };
    const setEditions = (key) => {
      const list = games.filter((g) => g.gameSlug === game.value);
      fill(edition, list.map((g) => [g.profileKey, editionName(g)]), key);
      editionField.hidden = list.length < 2;
      setGame();
    };
    const setGame = (size) => {
      const g = current();
      const capped = g?.capEnforced !== false;
      const sizes = (g?.sizes || []).filter((n) => n >= 2 && n <= me.subscription.slotCapacity);
      fill(slots, sizes.map((n) => [n, capped ? n + " players" : n + " slots"]), size ?? slots.value);
      slotLabel.textContent = capped ? "Players" : "Slots";
      slotHint.textContent = capped ? "" : "This game can’t stop extra people from joining. The server uses the slots you pick.";
      park = "";
      extra.innerHTML = rentalCredential(g?.gameSlug);
      if (g?.profileKey === "rollercoaster-tycoon:openrct2") extra.append(parkPicker((data) => { park = data; ready(); }));
      ready();
    };
    const ready = () => {
      const missing = !slots.value || (current()?.profileKey === "rollercoaster-tycoon:openrct2" && !park);
      const { free } = planState(me);
      save.disabled = missing;
      start.disabled = missing || Number(slots.value) > free || Boolean(me.limits?.startsDisabled);
      start.title = !missing && Number(slots.value) > free ? `Needs ${slots.value} free slots. You have ${free}.` : "";
    };
    game.onchange = () => setEditions();
    edition.onchange = () => setGame();
    slots.onchange = ready;
    const node = h("form", { class: "sv-form", onsubmit: (event) => {
      event.preventDefault();
      const starting = event.submitter !== save;
      const el = node.elements;
      const body = { profileKey: edition.value, slots: Number(slots.value), name: el.name.value, description: el.description.value, visibility: el.visibility.value, ...(el.token ? { token: el.token.value } : {}), ...(park ? { park } : {}) };
      void run(async () => {
        const made = await request("/api/hosting/servers", "POST", body);
        if (el.token) el.token.value = "";
        closeForm();
        if (starting && made?.server?.id) await request("/api/hosting/servers/" + made.server.id + "/action", "POST", { action: "start" });
      }, starting ? "Server created. It’s starting now." : "Server saved.");
    } },
      h("h2", {}, "Create a server"),
      field("Game", game), editionField,
      h("label", { class: "sv-field" }, slotLabel, slots, slotHint),
      field("Server name", h("input", { name: "name", maxlength: "60", placeholder: "Friday Night Red Alert" })),
      field("Description", h("input", { name: "description", maxlength: "300", placeholder: "Casual games. Everyone welcome." })),
      field("Who can find it", select("visibility", [["public", "Public, listed in Multiplayer"], ["unlisted", "Unlisted, join by link or invite"], ["private", "Hidden, no public page"]])),
      extra,
      h("div", { class: "sv-actions" }, start, save, h("button", { class: "sv-text", onclick: closeForm }, "Cancel")),
    );
    const from = games.find((g) => g.profileKey === preset?.key);
    if (from) game.value = from.gameSlug;
    setEditions(preset?.key);
    if (preset?.size) setGame(preset.size);
    node.refresh = ready;
    return node;
  }

  // Tools that load when they are opened.
  const tool = (art, title, copy, load) => {
    const body = h("div", { class: "sv-tool-body" });
    const box = h("details", { class: "sv-tool" }, h("summary", {}, icon(art), h("span", {}, h("strong", {}, title), copy)), body);
    box.ontoggle = () => {
      if (!box.open || box.dataset.loaded) return;
      box.dataset.loaded = "1";
      Promise.resolve(load(body)).catch((error) => {
        delete box.dataset.loaded;
        body.replaceChildren(h("p", {}, (error?.message || "This didn’t load.") + " Close and open it to try again."));
      });
    };
    return box;
  };
  const gamesCopy = h("small", {});
  const gamesTool = tool("games", "Games on your plan", gamesCopy, (body) => {
    const search = h("input", { type: "search", placeholder: "Search games and editions", "aria-label": "Search games on your plan" });
    const list = h("ul", { class: "sv-games" });
    const none = h("p", { hidden: true }, "No matches. Try another name.");
    const rows = (me.games || []).filter((g) => g.sizes?.length).map((g) => {
      const row = h("li", {}, h("button", { onclick: () => config.openGame(g.gameSlug) }, cover(g.gameSlug), h("span", {}, h("strong", {}, g.gameTitle), h("small", {}, editionName(g) + " · " + (g.sizes[0] === g.sizes.at(-1) ? g.sizes[0] : g.sizes[0] + " to " + g.sizes.at(-1)) + " slots"))));
      row.words = [g.gameTitle, editionName(g), g.gameSlug].join(" ").toLowerCase();
      return row;
    });
    list.append(...rows);
    search.oninput = () => {
      const term = search.value.trim().toLowerCase();
      for (const row of rows) row.hidden = !row.words.includes(term);
      none.hidden = rows.some((row) => !row.hidden);
    };
    body.replaceChildren(search, list, none, h("div", { class: "sv-actions" }, h("button", { class: "sv-second", onclick: config.comparePlans }, "Compare plans"), h("button", { class: "sv-second", onclick: config.openParties }, "See all party games")));
  });
  let refreshPlanner = null;
  const planner = config.mountPlanner && tool("sliders", "Plan another server", h("small", {}, "Check what fits beside the servers you have"), async (body) => {
    body.replaceChildren(h("p", {}, "Checking game options…"));
    const box = h("div", { class: "pb-planner" });
    const refresh = await config.mountPlanner(box, me, (key, size) => {
      if (planState(me).full) return say("Delete a saved server before you create another.", true);
      openForm({ key, size });
    });
    refreshPlanner = refresh;
    body.replaceChildren(box);
  });
  const adminTool = tool("shieldCheck", "Administrators", h("small", {}, "Up to three people who can manage every server on your plan"), (body) => drawAdmins(body));
  async function drawAdmins(body, text = "") {
    const { admins = [], invites = [] } = await request("/api/hosting/admins");
    const change = (method, data, done) => async () => {
      if (busy) return;
      busy = true;
      try {
        const reply = await request("/api/hosting/admins", method, data());
        busy = false;
        await drawAdmins(body, reply?.invited ? "Invitation sent. They get access once they sign up and confirm their email." : done);
      } catch (error) {
        busy = false;
        body.querySelector("[role=status]").textContent = error?.message || "Could not update administrators.";
      }
    };
    const add = (label, type, key, action) => {
      const input = h("input", { type, required: true, placeholder: label, "aria-label": label });
      return h("form", { class: "sv-inline", onsubmit: (event) => { event.preventDefault(); void change("POST", () => ({ [key]: input.value }), "Administrator added.")(); } }, input, h("button", { type: "submit", class: "sv-second" }, action));
    };
    const badge = (name) => config.badge?.(name);
    body.replaceChildren(
      h("p", {}, "They can manage every server on this plan, including new ones. Only you can change billing or delete servers."),
      h("div", { class: "sv-pair" }, add("PlayBound name", "text", "username", "Add"), add("Email address", "email", "email", "Invite")),
      h("p", { role: "status" }, text),
      h("ul", { class: "sv-rows" },
        admins.map((a) => h("li", {}, h("span", {}, h("strong", {}, a.username), badge(a.username), h("small", {}, a.email)), h("button", { class: "sv-text", onclick: change("DELETE", () => ({ userId: a.userId }), "Administrator removed.") }, "Remove"))),
        invites.map((i) => h("li", {}, h("span", {}, h("strong", {}, i.email), h("small", {}, "Invitation sent")), h("button", { class: "sv-text", onclick: change("DELETE", () => ({ inviteId: i.id }), "Invitation canceled.") }, "Cancel"))),
      ),
    );
  }
  const practice = config.tryPanel && h("button", { class: "sv-tool sv-tool-link", onclick: () => config.tryPanel() }, icon("monitorPlay"), h("span", {}, h("strong", {}, "Practice server"), h("small", {}, "Try the control panel with sample data")));
  const support = h("div", {});
  const tools = h("section", { class: "sv-part" }, h("h2", {}, "Plan tools"), h("div", { class: "sv-tools" }, gamesTool, planner, adminTool, practice));

  root.classList.add("sv");
  closeForm();
  root.replaceChildren(note, servers.node, shared.node, plan.node, make, parties.node, tools, support);
  mountSupport(support, () => me.servers || [], config);

  function paint() {
    const { free } = planState(me);
    plan.paint(me.subscription, me.packages, me.pendingUpgradeSlots, me.limits, (me.servers || []).map((s) => s.id));
    servers.paint(me.servers || [], free);
    parties.paint(me.parties || [], me.boost);
    shared.paint(me.shared || []);
    paintStarter();
    form?.refresh();
    const slugs = new Set((me.games || []).map((g) => g.gameSlug));
    gamesCopy.textContent = slugs.size ? plural(slugs.size, "game") + ", " + plural(me.games.length, "server option") : "The list isn’t available right now";
    refreshPlanner?.(me);
  }
  function destroy() {
    gone = true;
    clearTimeout(timer);
  }
  paint();
  again();
  return { reload, destroy };
}

/** Servers other people share with someone who has no plan of their own. */
export function mountShared(root, list, config) {
  root.classList.add("sv");
  root.replaceChildren(
    h("section", { class: "sv-part" }, h("h2", {}, "Shared with you"), h("ul", { class: "sv-servers" }, list.map((s) => {
      const [label, tone] = serverStatus(s);
      const src = config.covers?.[s.gameSlug];
      return h("li", { class: "sv-server", "data-tone": tone }, h("span", { class: "sv-cover" }, src && h("img", { src, alt: "", loading: "lazy" })),
        h("div", { class: "sv-server-copy" }, h("h3", {}, s.name), h("p", {}, [s.gameTitle, plural(s.slots, "slot"), ROLES[s.role]].filter(Boolean).join(" · ")), h("p", { class: "sv-status" }, h("i", {}), label)),
        h("div", { class: "sv-actions" }, h("button", { class: "sv-primary", "aria-label": "Manage " + s.name, onclick: () => config.openServer(s.id) }, "Manage")));
    }))),
  );
}

/** Support requests and their replies. */
export function mountSupport(root, servers, config) {
  const { request } = config;
  const path = "/api/hosting/support";
  const status = h("p", { role: "status" });
  const list = h("div", { class: "sv-tickets" });
  const option = (value, text) => h("option", { value }, text);
  const related = h("select", { name: "serverId" });
  const listServers = () => {
    const known = servers();
    const chosen = related.value;
    related.replaceChildren(option("", "No specific server"), ...known.map((s) => option(s.id, s.name)));
    related.value = known.some((s) => s.id === chosen) ? chosen : "";
    related._syncCustomSelect?.();
  };
  let busy = false;
  const send = async (to, body) => {
    if (busy) return false;
    busy = true;
    status.textContent = "Sending…";
    try {
      await request(to, "POST", body);
      status.textContent = "Sent. Replies appear here.";
      await load();
      return true;
    } catch (error) {
      status.textContent = error?.message || "That didn’t send. Please try again.";
      return false;
    } finally {
      busy = false;
    }
  };
  async function load() {
    const { tickets = [] } = await request(path);
    const open = new Set([...list.querySelectorAll("details[open]")].map((d) => d.dataset.id));
    list.replaceChildren(...tickets.map((t) => {
      const reply = h("input", { required: true, maxlength: "4000", placeholder: "Write a reply", "aria-label": "Reply to " + t.subject });
      return h("details", { class: "sv-ticket", "data-id": t.id, open: open.has(t.id) },
        h("summary", {}, h("strong", {}, t.subject), h("small", {}, t.status.replaceAll("_", " ") + " · " + new Date(t.lastMessageAt).toLocaleString())),
        t.messages.map((m) => h("div", { class: "sv-message", "data-from": m.authorRole }, h("small", {}, (m.authorRole === "admin" ? "PlayBound" : "You") + " · " + new Date(m.createdAt).toLocaleString()), h("p", {}, m.body))),
        h("form", { class: "sv-inline", onsubmit: (event) => { event.preventDefault(); void send(path + "/" + t.id, { body: reply.value }); } }, reply, h("button", { type: "submit", class: "sv-second" }, "Reply")));
    }));
  }
  const form = h("form", { class: "sv-form", onsubmit: async (event) => {
    event.preventDefault();
    const el = form.elements;
    if (await send(path, { category: el.category.value, subject: el.subject.value, body: el.body.value, serverId: el.serverId.value || null })) {
      el.subject.value = "";
      el.body.value = "";
    }
  } },
    h("label", { class: "sv-field" }, h("span", {}, "What is it about?"), h("select", { name: "category" }, option("server", "A server"), option("game", "A game"), option("billing", "Billing"), option("other", "Something else"))),
    h("label", { class: "sv-field" }, h("span", {}, "Which server?"), related),
    h("label", { class: "sv-field sv-wide" }, h("span", {}, "Subject"), h("input", { name: "subject", required: true, maxlength: "120", placeholder: "What can we help with?" })),
    h("label", { class: "sv-field sv-wide" }, h("span", {}, "Message"), h("textarea", { name: "body", required: true, maxlength: "4000", rows: "3", placeholder: "Tell us what happened" })),
    h("div", { class: "sv-actions" }, h("button", { type: "submit", class: "sv-primary" }, "Send request"), h("button", { class: "sv-second", onclick: () => config.openDiscord() }, "Ask on Discord")),
  );
  related.onfocus = related.onpointerdown = listServers;
  listServers();
  root.replaceChildren(h("section", { class: "sv-part", id: "hosting-support" }, h("h2", {}, "Hosting support"), h("p", {}, "Ask us about your servers or billing."), form, status, list));
  void load().catch(() => { status.textContent = "Your earlier requests didn’t load. You can still send a new one."; });
}

/** Choose the park an OpenRCT2 server starts with. Only the chosen file uploads. */
function parkPicker(onChange) {
  const status = h("p", { role: "status" });
  const list = h("select", { "aria-label": "Choose starting park", hidden: true });
  let parks = [], turn = 0;
  const label = (file) => file.webkitRelativePath || file.name;
  const choose = async (value) => {
    const current = ++turn;
    onChange("");
    status.textContent = "";
    if (value === "") return;
    const file = parks[Number(value)];
    const ext = parkExtension(file.name);
    if (!ext || !file.size || file.size > PARK_LIMIT) return void (status.textContent = "Choose a compatible park up to 3 MiB.");
    status.textContent = "Reading park…";
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (turn !== current) return;
      let text = "";
      for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
      onChange(ext + "." + window.btoa(text));
      status.textContent = "Ready to upload with this server.";
    } catch {
      if (turn === current) status.textContent = "Couldn’t read that park. Try another file.";
    }
  };
  const scan = (files) => {
    parks = [...(files || [])].filter((f) => parkExtension(f.name)).sort((a, b) => label(a).localeCompare(label(b)));
    list.hidden = !parks.length;
    list.replaceChildren(h("option", { value: "" }, "Select from " + plural(parks.length, "park")), ...parks.map((f, i) => h("option", { value: String(i), disabled: !f.size || f.size > PARK_LIMIT }, label(f) + (f.size > PARK_LIMIT ? " (over 3 MiB)" : ""))));
    if (parks.length === 1) list.value = "0";
    list._syncCustomSelect?.();
    void choose(parks.length === 1 ? "0" : "");
    if (!parks.length) status.textContent = "No supported parks found there.";
  };
  const pick = (text, folder) => {
    const input = h("input", { type: "file", multiple: folder, ...(folder ? {} : { accept: PARK_TYPES.map((t) => "." + t).join(",") }) });
    if (folder) input.webkitdirectory = true;
    input.onchange = () => { scan(input.files); input.value = ""; };
    return h("label", { class: "sv-second sv-file" }, text, input);
  };
  list.onchange = () => void choose(list.value);
  return h("fieldset", { class: "sv-park" }, h("legend", {}, "Starting park"),
    h("p", {}, "Choose your RollerCoaster Tycoon folder to see its parks and scenarios, or one saved park. Only the park you pick uploads. Players need the matching game."),
    h("div", { class: "sv-actions" }, pick("Choose folder", true), pick("Choose file", false)), list, status);
}
