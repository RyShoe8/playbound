// Only use facts the listing already knows. Hovering never requests a detail page.
export function cardInfo(item) {
  const platforms = { windows: "Windows", linux: "Linux", mac: "macOS", macos: "macOS", android: "Android", ios: "iOS", web: "Browser" };
  const list = value => Array.isArray(value) ? value.filter(v => typeof v === "string" && v.trim()) : [];
  const facts = [
    item.parent,
    item.year > 0 && String(item.year),
    list(item.genres).slice(0, 2).join(" · "),
    list(item.platforms).map(os => platforms[os] || os).join(", "),
    item.playing > 0 && item.playing + " playing now",
    item.maxPlayers > 1 && "Up to " + item.maxPlayers + " players",
    list(item.features).slice(0, 3).join(" · "),
    ...list(item.details),
  ];
  const about = typeof item.about === "string" ? item.about.trim() : "";
  const summary = about.length > 260 ? about.slice(0, 257).trimEnd() + "…" : about;
  const labels = [...new Set(facts.filter(v => typeof v === "string" && v && v !== item.title && v !== item.kind))];
  if (!item.title || (!summary && !labels.length)) return "";
  return JSON.stringify([item.kind || "Game", item.title, summary, ...labels]);
}

// Share the explanations across the web sidebar and desktop navigation.
const sections = {
  editions: ["Editions", "Find a different way to play a game you know. An edition can add co-op, replace the engine or change the whole campaign."],
  mods: ["Mods", "Find add-ons for your game. Check which edition a mod works with before installing it."],
  multiplayer: ["Multiplayer", "See who’s playing, join an open party or schedule a game with friends."],
  events: ["Events", "Join a tournament or play through a campaign with your group."],
  library: ["Library", "Find games you’ve saved or installed, pick an edition and get back to playing."],
  deals: ["Game Deals", "Check current discounts, free offers and when they expire."],
};
export function sectionInfo(key) {
  const section = Object.hasOwn(sections, key) && sections[key];
  return section ? cardInfo({ kind: "PlayBound", title: section[0], about: section[1] }) : undefined;
}

// A single overlay outside the scrolling grids keeps card sizes and paging stable.
export function mountCardInfo() {
  const controller = new AbortController();
  const box = document.createElement("aside");
  box.id = "pb-card-info";
  box.hidden = true;
  box.setAttribute("role", "tooltip");
  document.body.append(box);
  let active, trigger, timer;
  const cardFor = target => target?.closest?.('[data-pb-info]:not([data-pb-info=""])');
  const listen = (type, fn, capture = false) => document.addEventListener(type, fn, { capture, signal: controller.signal });
  function close() {
    clearTimeout(timer);
    if (trigger) {
      const ids = (trigger.getAttribute("aria-describedby") || "").split(" ").filter(id => id && id !== box.id);
      if (ids.length) trigger.setAttribute("aria-describedby", ids.join(" "));
      else trigger.removeAttribute("aria-describedby");
      if (trigger.matches(".pb-info-button")) trigger.setAttribute("aria-expanded", "false");
    }
    box.hidden = true;
    active = trigger = null;
  }
  function open(card, source) {
    close();
    if (!card?.isConnected || !card.offsetWidth) return;
    let info;
    try { info = JSON.parse(card.dataset.pbInfo); } catch { return; }
    if (!Array.isArray(info)) return;
    const [kind, title, text, ...facts] = info;
    if (!title || (!text && !facts.length)) return;
    box.replaceChildren();
    const add = (tag, copy, parent = box) => {
      const el = document.createElement(tag);
      el.textContent = copy;
      parent.append(el);
      return el;
    };
    add("small", kind);
    add("strong", title);
    if (text) add("p", text);
    if (facts.length) {
      const list = add("ul", "");
      for (const fact of facts) add("li", fact, list);
    }
    active = card;
    trigger = source;
    source.setAttribute("aria-describedby", [source.getAttribute("aria-describedby"), box.id].filter(Boolean).join(" "));
    if (source.matches(".pb-info-button")) source.setAttribute("aria-expanded", "true");
    // Only a deliberately opened info button needs a scrollable surface.
    box.toggleAttribute("data-interactive", source.matches(".pb-info-button"));
    box.hidden = false;
    const r = card.getBoundingClientRect();
    const w = box.offsetWidth, h = box.offsetHeight;
    // Keep the rest of the row visible when there is vertical room.
    const above = r.top >= h + 20;
    const below = r.bottom + h + 20 <= window.innerHeight;
    const beside = !above && !below;
    const x = beside && r.right + w + 20 <= window.innerWidth ? r.right + 8
      : beside && r.left >= w + 20 ? r.left - w - 8 : r.left + (r.width - w) / 2;
    const y = above ? r.top - h - 8 : below ? r.bottom + 8 : r.top;
    box.style.left = Math.max(12, Math.min(x, window.innerWidth - w - 12)) + "px";
    box.style.top = Math.max(12, Math.min(y, window.innerHeight - h - 12)) + "px";
  }
  listen("pointerover", event => {
    if (event.pointerType === "touch") return;
    if (box.contains(event.target)) { clearTimeout(timer); return; }
    const card = cardFor(event.target);
    if (!card || card === cardFor(event.relatedTarget)) return;
    clearTimeout(timer);
    if (active !== card) {
      close();
      timer = setTimeout(() => { if (card.matches(":hover")) open(card, card); }, 400);
    }
  });
  listen("pointerout", event => {
    if (event.pointerType === "touch") return;
    const card = cardFor(event.target);
    if (!card && !box.contains(event.target)) return;
    if ((card && card.contains(event.relatedTarget)) || box.contains(event.relatedTarget)) return;
    clearTimeout(timer);
    if (box.hasAttribute("data-interactive")) timer = setTimeout(close, 170);
    else close();
  });
  listen("focusin", event => {
    const card = cardFor(event.target);
    if (card && event.target.matches(":focus-visible:not(.pb-info-button)")) open(card, event.target);
    else if (active && active !== card) close();
  });
  listen("focusout", event => { if (event.target === trigger) close(); });
  listen("click", event => {
    const button = event.target.closest?.(".pb-info-button");
    if (button) {
      event.preventDefault();
      event.stopPropagation();
      if (trigger === button) close();
      else open(cardFor(button), button);
    } else if (!box.contains(event.target)) close();
  }, true);
  listen("keydown", event => { if (event.key === "Escape") close(); });
  listen("visibilitychange", close);
  listen("scroll", event => { if (active && !box.contains(event.target)) close(); }, true);
  window.addEventListener("resize", close, { signal: controller.signal });
  return () => { controller.abort(); close(); box.remove(); };
}
