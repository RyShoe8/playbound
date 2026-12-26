/*
 * Behaviour of the framed game and edition pages: the section tabs with their
 * More row, and the actions, which sit in the summary on Overview and next
 * to the title everywhere else. Styles: gamePage.css.
 */
import { uiIcon } from "./uiIcons.js";

const CORE_TABS = ["overview", "editions", "mods", "controls", "achievements", "servers"];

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

  // Two independent stacks. The media and actions remain live while moving
  // between tabs, and either column can grow without pushing down the other.
  const main = container.querySelector(".detail-overview-main");
  const side = container.querySelector(".detail-overview-sidebar");
  const summary = hero.querySelector(".detail-hero-inner");
  if (main && side && summary) {
    side.prepend(summary);
    main.prepend(hero);
    hero.classList.add("inline-media");
    if (!hero.querySelector(".game-media")) hero.style.display = "none";
    for(const section of main.querySelectorAll(".detail-about-card")) {
      const h = section.querySelector(":scope > h2");
      if (!h || !/long read|about |system requirements|who it|key features/i.test(h.textContent)) continue;
      const fold = document.createElement("details");
      const heading = document.createElement("summary");
      heading.className = h.className;
      heading.textContent = h.textContent;
      h.remove();
      fold.append(heading,...section.childNodes);
      section.append(fold);
    }
  }
  const home = document.createComment("actions");
  actions.before(home);
  let showing = true;
  const arrange = tab => {
    const show = tab === "overview";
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
