/*
 * Behaviour of the framed game and edition pages: the section tabs with their
 * More menu, and the actions, which sit in the summary on Overview and next
 * to the title everywhere else. Styles: gamePage.css.
 */

const CORE_TABS = ["overview", "editions", "mods", "controls", "achievements", "servers"];
const EDITION_TABS = ["overview","servers","install","controls","mods","achievements"];

function mountTitle(container, nav, detail, parent) {
  const page=container.querySelector(".game-studio");
  const heading=page?.querySelector(".game-heading");
  if(!heading)return;
  page.classList.add("play-desk");
  const edition=nav.id==="edition-detail-tabs";
  const mod=nav.id==="mod-detail-tabs";
  const source=parent?.screenshots?.[0]||detail.screenshots?.[0]||detail.heroImage||detail.coverImage||parent?.coverImage;
  if (source && mod) {
    const art=document.createElement("span");
    art.setAttribute("aria-hidden","true");
    art.className="desk-backdrop";
    art.style.backgroundImage="url("+JSON.stringify(String(source))+")";
    heading.append(art);
  }
  const meta=document.createElement("div");
  meta.className="desk-meta";
  const items=edition||mod?[edition?"Edition":"Mod", detail.developerName, parent?.title||detail.gameTitle]:
    [detail.developerName||detail.developer,detail.releaseYear,...(detail.genres||[]).slice(0,2)];
  for(const value of items.filter(Boolean)){
    const item=document.createElement("span");
    item.textContent=String(value);
    meta.append(item);
  }
  heading.querySelector("h1")?.after(meta);
  if (!mod) page.classList.add("pb-polished");
}

function refineSummary(summary) {
  const ratings=summary.querySelector("#detail-ratings-chip,#edition-ratings-chip");
  if(ratings){ratings.classList.add("desk-ratings");summary.prepend(ratings);}
  const tags=summary.querySelector(".chip-row");
  const features=summary.querySelector(".game-features");
  if(tags?.children.length||features){
    const fold=document.createElement("details");
    fold.className="desk-specs";
    const label=document.createElement("summary");
    label.textContent="Features & platforms";
    fold.append(label);
    if(tags)fold.append(tags);
    if(features)fold.append(features);
    summary.append(fold);
  }else tags?.remove();
}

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

export function mountGamePage(container,detail={},parent=null) {
  const nav = container.querySelector(".detail-tabs");
  const hero = container.querySelector(".detail-hero");
  const tools = container.querySelector(".game-heading-tools");
  const actions = hero?.querySelector(".detail-hero-actions");
  if (!nav || !hero || !tools || !actions) return;

  mountTitle(container,nav,detail,parent);
  const priority=nav.id==="edition-detail-tabs"?EDITION_TABS:CORE_TABS;
  const core = document.createElement("div");
  core.className = "game-tab-row";
  const extra = document.createElement("div");
  extra.className = "game-tab-menu";
  extra.popover = "auto";
  extra.id = `${nav.id}-more`;
  const tabs=[...nav.querySelectorAll(".detail-tab[data-tab]")];
  if(nav.id==="mod-detail-tabs")core.append(...tabs);
  else {
    for(const key of priority){
      const tab=tabs.find(t=>t.dataset.tab===key);
      if(tab)core.append(tab);
    }
    extra.append(...tabs.filter(t=>!priority.includes(t.dataset.tab)));
  }
  const soundtrack = container.querySelector("#detail-soundtrack");
  if (soundtrack) {
    const jump = document.createElement("button");
    jump.type = "button";
    jump.className = "detail-tab";
    jump.textContent = "Soundtrack";
    jump.onclick = () => {
      nav.querySelector('[data-tab="overview"]')?.click();
      soundtrack.tabIndex = -1;
      soundtrack.focus({preventScroll:true});
      soundtrack.scrollIntoView({block:"start"});
    };
    extra.append(jump);
  }
  const more = document.createElement("button");
  more.type = "button";
  more.className = "detail-tab game-tab-more";
  more.setAttribute("aria-controls", extra.id);
  more.popoverTargetElement = extra;
  if (extra.children.length) core.append(more);
  nav.replaceChildren(core, extra);

  const selectTab = tab => {
    const secondary = Boolean(tab && extra.contains(tab));
    more.textContent = secondary ? tab.textContent.trim() : "More";
    more.toggleAttribute("data-active", secondary);
    more.setAttribute("aria-label", secondary ? "More, " + more.textContent : "More");
    if (extra.matches(":popover-open")) {
      extra.hidePopover();
      if (secondary) more.focus({ preventScroll: true });
    }
  };
  extra.addEventListener("beforetoggle", event => {
    more.setAttribute("aria-expanded", String(event.newState === "open"));
  });
  more.setAttribute("aria-expanded", "false");
  more.addEventListener("keydown", event => {
    if (!["ArrowDown","ArrowUp"].includes(event.key)) return;
    event.preventDefault();
    extra.showPopover();
    (event.key === "ArrowDown" ? extra.firstElementChild : extra.lastElementChild)?.focus();
  });
  extra.addEventListener("keydown", event => {
    if (!["ArrowDown","ArrowUp","Home","End"].includes(event.key)) return;
    event.preventDefault();
    const items = [...extra.children];
    const index = items.indexOf(document.activeElement);
    const next = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 :
      (index + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
    items[next].focus();
  });

  // Keep the same media and action nodes alive while switching tabs.
  const main = container.querySelector(".detail-overview-main");
  const side = container.querySelector(".detail-overview-sidebar");
  const summary = hero.querySelector(".detail-hero-inner");
  if (main && side && summary) {
    if (nav.id === "mod-detail-tabs") {
      refineSummary(summary);
      side.prepend(summary);
      main.prepend(hero);
    } else {
      const lead = document.createElement("div");
      lead.className = "pb-lead";
      main.before(lead);
      lead.append(hero, summary);
      const ratings = summary.querySelector("#detail-ratings-chip,#edition-ratings-chip");
      if (ratings) {
        ratings.classList.add("desk-ratings");
        summary.querySelector(".detail-hero-actions")?.before(ratings);
      }
      const features = summary.querySelector(".game-features");
      const story = main.querySelector(".catalog-story");
      if (features) (story || main).append(features);
      if (story) {
        const shortcuts = document.createElement("div");
        shortcuts.className = "pb-story-links";
        const add = (label, action) => {
          const button = document.createElement("button");
          button.type = "button";
          button.textContent = label;
          button.onclick = action;
          shortcuts.append(button);
        };
        const jump = section => {
          section.tabIndex = -1;
          section.focus({preventScroll:true});
          section.scrollIntoView({block:"start"});
        };
        const specs = side.querySelector(".game-specs");
        if (specs) add("System requirements", () => jump(specs));
        for (const [key,label] of [["install","How to play"],["controls","Controls"]]) {
          const tab = tabs.find(t => t.dataset.tab === key);
          if (tab) add(label, () => {tab.click(); nav.scrollIntoView({block:"start"});});
        }
        if (soundtrack) add("Soundtrack", () => jump(soundtrack));
        story.append(shortcuts);
      }
    }
    hero.classList.add("inline-media");
    if (!hero.querySelector(".game-media")) hero.classList.add("desk-fallback");
    for(const section of main.querySelectorAll(".detail-about-card")) {
      const h = section.querySelector(":scope > h2");
      if (!h || !/key features/i.test(h.textContent)) continue;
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
  selectTab(active);
  arrange(active?.dataset.tab || "overview");
  nav.addEventListener("click", event => {
    const tab = event.target.closest(".detail-tab[data-tab]");
    if (!tab) return;
    selectTab(tab);
    arrange(tab.dataset.tab);
  });
}
