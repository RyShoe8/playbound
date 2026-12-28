// Both clients pass their already-filtered, ordered results. A pick is a
// suggestion for review, never evidence that everyone owns a copy.
export const groupSizes = [2, 3, 4, 5, 6, 8];

export function fitsGroup(game, size) {
  if (!size) return true;
  return (
    groupSizes.includes(size) &&
    game.partyLaunchable === true &&
    Number.isInteger(game.maxPlayers) &&
    game.maxPlayers >= size
  );
}

// Keep IDs only. Re-read the row on every repaint so a removed build can
// never return through Undo, even if a live update changed the list.
export function pickHistory(random = Math.random) {
  let rows = new Map(),
    history = [],
    scope;
  const seen = new Set();
  function reset() {
    history = [];
    seen.clear();
  }
  function current() {
    return rows.get(history.at(-1));
  }
  return {
    update(list, key) {
      rows = new Map();
      for (const item of list) {
        if (!item?.slug || !item.title || rows.has(item.slug) || item.pending || item.testing) continue;
        if (item.status && item.status !== "published") continue;
        if (!/^[a-z0-9][a-z0-9_-]*(?:\/editions\/[a-z0-9][a-z0-9_-]*)?$/i.test(item.slug)) continue;
        if (item.editionSlug && item.slug !== item.parentGameSlug + "/editions/" + item.editionSlug) continue;
        rows.set(item.slug, item);
      }
      if (scope !== key || !current()) reset();
      scope = key;
      history = history.filter((id) => rows.has(id));
      for (const id of seen) if (!rows.has(id)) seen.delete(id);
    },
    next() {
      if (!rows.size) return;
      if (current()) seen.add(current().slug);
      if (seen.size === rows.size) {
        seen.clear();
        if (rows.size > 1 && current()) seen.add(current().slug);
      }
      // Rotate through the front of the existing ranking before going deeper.
      const pool = [];
      for (const id of rows.keys()) {
        if (!seen.has(id)) pool.push(id);
        if (pool.length === 6) break;
      }
      const id = pool[Math.floor(random() * pool.length)];
      if (!id || id === current()?.slug) return;
      seen.add(id);
      history.push(id);
      if (history.length > 24) history.shift();
    },
    undo() {
      if (history.length > 1) history.pop();
    },
    reset,
    current,
    get count() {
      return rows.size;
    },
    get canUndo() {
      return history.length > 1;
    },
  };
}

function element(tag, cls, text) {
  const node = document.createElement(tag);
  node.className = cls;
  if (text) node.textContent = text;
  return node;
}
function action(label, run, style = "") {
  const button = element("button", "pb-pick-action " + style, label);
  button.type = "button";
  button.onclick = run;
  return button;
}

export function mountDiscoveryPick(root, options) {
  const choices = pickHistory();
  const toggle = action(
    "Pick for us",
    () => {
      choices.next();
      paint();
      if (!next.hidden) next.focus({ preventScroll: true });
      else view.focus({ preventScroll: true });
    },
    "pb-pick-start",
  );
  toggle.setAttribute("aria-label", "Pick for us");
  const panel = element("div", "pb-pick-panel");
  const art = element("div", "pb-pick-art");
  const info = element("div", "pb-pick-copy");
  const eyebrow = element("span", "pb-pick-eyebrow");
  const title = element("strong", "pb-pick-title");
  const reason = element("span", "pb-pick-reason");
  info.setAttribute("role", "status");
  info.setAttribute("aria-atomic", "true");
  info.append(eyebrow, title, reason);
  const actions = element("div", "pb-pick-actions");
  const view = action(
    "View game",
    () => {
      const row = choices.current();
      if (row) options.open(row);
    },
    "pb-pick-primary",
  );
  const next = action("Pick another", () => {
    choices.next();
    paint();
  });
  const undo = action("Undo", () => {
    choices.undo();
    paint();
    if (undo.hidden) next.focus({ preventScroll: true });
  });
  const close = action("Dismiss", () => {
    choices.reset();
    paint();
    toggle.focus({ preventScroll: true });
  });
  actions.append(view, next, undo, close);
  panel.append(art, info, actions);
  root.append(toggle, panel);
  let artKey,
    generation = 0;
  function paint() {
    const row = choices.current();
    const restore = panel.contains(document.activeElement);
    root.hidden = !choices.count;
    panel.hidden = !row;
    toggle.hidden = !!row;
    if (!row) {
      artKey = undefined;
      art.replaceChildren();
      if (restore && !root.hidden) toggle.focus({ preventScroll: true });
      return;
    }
    const changed = (node, value) => {
      if (node.textContent !== value) node.textContent = value;
    };
    changed(eyebrow, row.parentGameTitle || (row.editionSlug ? "Edition pick" : "Game pick"));
    changed(title, row.title);
    changed(reason, options.reason(row));
    changed(view, row.editionSlug ? "View edition" : "View game");
    next.hidden = choices.count < 2;
    undo.hidden = !choices.canUndo;
    if ((next.hidden && document.activeElement === next) || (undo.hidden && document.activeElement === undo))
      view.focus({ preventScroll: true });
    const sources = [
      ...new Set(
        options.art(row).filter((src) => typeof src === "string" && /^(https:\/\/|\/(?!\/))/i.test(src)),
      ),
    ];
    const key = JSON.stringify([row.slug, ...sources]);
    if (key === artKey) return;
    artKey = key;
    const request = ++generation;
    art.replaceChildren();
    function load() {
      if (request !== generation || key !== artKey || !sources.length) return;
      const image = element("img", "pb-pick-cover");
      image.alt = "";
      image.referrerPolicy = "no-referrer";
      image.decoding = "async";
      image.onload = () => {
        if (request !== generation || key !== artKey) return;
        image.classList.toggle("pb-fit", image.naturalWidth / image.naturalHeight < 1.22);
        art.replaceChildren(image);
      };
      image.onerror = load;
      image.src = sources.shift();
    }
    load();
  }
  return {
    update(rows, key) {
      choices.update(rows, key);
      paint();
    },
    destroy() {
      artKey = undefined;
      root.replaceChildren();
    },
  };
}

export function pickReason(row, { groupSize, controller, playing, access, local } = {}) {
  return (
    [
      row.genres?.[0],
      groupSize && fitsGroup(row, groupSize) ? "Fits " + groupSize + " players" : null,
      controller && "Controller support",
      local && "Installed on this PC",
      playing > 0 && playing.toLocaleString() + " playing",
      row.multiPassExclusive ? "MultiPass exclusive" : access,
    ]
      .filter(Boolean)
      .join(" · ") || "From your current results"
  );
}
