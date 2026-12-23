/*
 * Behaviour of the framed game and edition pages: the section tabs with their
 * More row, and the actions, which sit in the summary on Overview and Media and
 * next to the title everywhere else. Styles: gamePage.css.
 */
import { uiIcon } from "./uiIcons.js";

const CORE_TABS = ["overview", "editions", "mods", "media", "controls", "achievements", "servers"];
const SHOWCASE_TABS = ["overview", "media"];

/** A hidden trailer must not keep playing or downloading. */
function pauseTrailer(hero) {
  for (const video of hero.querySelectorAll("video")) {
    video.autoplay = false;
    video.pause();
  }
  for (const frame of hero.querySelectorAll("iframe[src]")) {
    frame.dataset.heroSrc = frame.src;
    frame.removeAttribute("src");
  }
}

function resumeTrailer(hero) {
  for (const video of hero.querySelectorAll("video")) {
    video.autoplay = true;
    void video.play()?.catch(() => {});
  }
  for (const frame of hero.querySelectorAll("iframe[data-hero-src]")) {
    frame.src = frame.dataset.heroSrc;
    delete frame.dataset.heroSrc;
  }
}

export function mountGamePage(container) {
  const nav = container.querySelector(".detail-tabs");
  const hero = container.querySelector(".detail-hero");
  const tools = container.querySelector(".game-heading-tools");
  const actions = hero?.querySelector(".detail-hero-actions");
  if (!nav || !hero || !tools || !actions) return;

  const core = document.createElement("div");
  core.className = "game-tab-row";
  const extra = document.createElement("div");
  extra.className = "game-tab-row";
  extra.id = `${nav.id}-more`;
  for (const tab of [...nav.querySelectorAll(".detail-tab[data-tab]")]) {
    (CORE_TABS.includes(tab.dataset.tab) ? core : extra).append(tab);
  }
  const more = document.createElement("button");
  more.type = "button";
  more.className = "detail-tab game-tab-more";
  more.setAttribute("aria-controls", extra.id);
  more.innerHTML = `${uiIcon("ellipsis")}<span>More</span>${uiIcon("chevronDown")}`;
  if (extra.children.length) core.append(more);
  nav.replaceChildren(core, extra);

  const openMore = open => {
    extra.hidden = !open;
    more.setAttribute("aria-expanded", String(open));
  };
  more.addEventListener("click", () => openMore(extra.hidden));

  const home = document.createComment("actions");
  actions.before(home);
  let showing = true;
  const arrange = tab => {
    const show = SHOWCASE_TABS.includes(tab);
    if (show === showing) return;
    showing = show;
    if (show) {
      home.after(actions);
      hero.hidden = false;
      resumeTrailer(hero);
    } else {
      tools.prepend(actions);
      hero.hidden = true;
      pauseTrailer(hero);
    }
  };
  const active = nav.querySelector(".detail-tab.active[data-tab]");
  openMore(Boolean(active && extra.contains(active)));
  arrange(active?.dataset.tab || "overview");
  nav.addEventListener("click", event => {
    const tab = event.target.closest(".detail-tab[data-tab]");
    if (!tab) return;
    openMore(extra.contains(tab));
    arrange(tab.dataset.tab);
  });
}
