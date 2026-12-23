// The control panel showcase, the questions and the help box on /hosting, the
// website's My Servers and the launcher's My Servers. Keep both copies identical.
import { gameList } from "./hostingPlan.js";

const escape = (text) => String(text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** Controls that depend on the game. The keys match `panel` in plannerData.ts. */
export const GAME_CONTROLS = [
  ["maps", "Maps", "map"],
  ["players", "Players and console", "user"],
  ["live", "Live settings", "zap"],
  ["bots", "Bots", "bot"],
  ["world", "World backups", "archive"],
];

/** The film's chapters, in seconds. They match public/hosting/control-panel.mp4. */
export const CHAPTERS = [
  { at: 0, icon: "monitor", name: "Overview", copy: "Address, players and load at a glance" },
  { at: 4.2, icon: "map", name: "Maps", copy: "Change the map in two clicks" },
  { at: 10.7, icon: "user", name: "Players", copy: "See who’s on, kick or ban" },
  { at: 15.23, icon: "sliders", name: "Settings", copy: "Set limits, modes and rules" },
  { at: 20.83, icon: "archive", name: "Backups", copy: "Save a point to go back to" },
  { at: 26.87, icon: "terminal", name: "Console", copy: "Commands without the manual" },
  { at: 33.77, icon: "shieldCheck", name: "Team access", copy: "Share the work with friends" },
];

// The last value names the control it needs, or "all" when every game has it.
const FEATURES = [
  ["map", "Maps and rotation", "Change the map, line up the next one or set the whole rotation for the night.", "maps"],
  ["user", "Players", "See who’s on and how they’re connected. Kick or ban without typing a command.", "players"],
  ["sliders", "Game settings", "Set limits, modes and rules with real controls. The panel tells you which ones need a restart."],
  ["archive", "Backups", "Save a restore point before you experiment. Go back when it doesn’t work out.", "all"],
  ["terminal", "Console and logs", "Pick a ready-made command or write your own, and follow the output live.", "players"],
  ["shieldCheck", "Share the work", "Give friends moderator or administrator access, and see who changed what.", "all"],
  ["clock", "Maintenance", "Choose the days and the hour for restarts or backups. They run on their own.", "all"],
  ["party", "Works with your party", "Start a party on your plan and bring everyone to the server together."],
];

/** Games you can rent, with the controls every rentable edition has. */
export function supportedGames(data) {
  const byKey = new Map(data.games.map((g) => [g.key, g]));
  return gameList(data, "arena").map((game) => {
    const editions = game.choices.map((c) => byKey.get(c.key).panel || []);
    return { slug: game.slug, title: game.title, cover: game.cover, controls: GAME_CONTROLS.map(([key]) => key).filter((key) => editions.every((panel) => panel.includes(key))) };
  });
}

/**
 * @param {{games?: any[]}} data
 * @param {{icon: (name: string) => string, image?: (src: string) => string, video?: {src: string, poster: string}}} options
 */
export function showcaseHtml(data, { icon, image = (src) => src, video }) {
  const games = data.games?.length ? supportedGames(data) : [];
  const count = (key) => games.filter((g) => g.controls.includes(key)).length;
  const chip = (key, label, n, on = false) => `<button type="button" data-control="${key}" aria-pressed="${on}">${label} <span>${n}</span></button>`;
  return `<section class="ps" id="panel-tour" data-showcase>
    <header class="ps-head">
      <div><p class="ps-eyebrow">Control panel</p>
        <h2>Run your whole server from one screen</h2>
        <p>Every Arena server comes with this panel, on the website and in the PlayBound app. Watch it work, then try it yourself on a practice server.</p></div>
      <div class="ps-try"><button type="button" class="ps-primary" data-open-panel>Try the control panel</button><small>Sample data. Nothing you do there is real.</small></div>
    </header>
    ${video ? `<div class="ps-stage">
      <div class="ps-film"><video muted loop playsinline preload="none" poster="${escape(video.poster)}" data-src="${escape(video.src)}" aria-label="A tour of the control panel on a practice server, without sound"></video>
        <button type="button" class="ps-play" data-play aria-label="Play the tour">${icon("play")}</button></div>
      <ol class="ps-chapters" aria-label="Parts of the tour">${CHAPTERS.map((c, i) => `<li><button type="button" data-at="${c.at}" ${i ? "" : 'aria-current="true"'}>${icon(c.icon)}<span><strong>${c.name}</strong><small>${c.copy}</small></span><i></i></button></li>`).join("")}</ol>
    </div>` : ""}
    <ul class="ps-features">${FEATURES.map(([art, name, copy, need]) => `<li>${icon(art)}<h3>${name}</h3><p>${copy}</p>${games.length && need ? `<small>${need === "all" ? "Every game" : count(need) + " games"}</small>` : ""}</li>`).join("")}</ul>
    ${games.length ? `<div class="ps-games">
      <h3>What you control in each game</h3>
      <p>All ${games.length} games can be started, stopped, scheduled and shared from the panel. Pick a control to see which games have it.</p>
      <div class="ps-filters" role="group" aria-label="Filter games by control">${chip("", "All games", games.length, true)}${GAME_CONTROLS.map(([key, label]) => (count(key) ? chip(key, label, count(key)) : "")).join("")}</div>
      <ul class="ps-shelf">${games.map((g) => `<li data-controls="${g.controls.join(" ")}"><span class="ps-cover">${g.cover ? `<img src="${escape(image(g.cover))}" alt="" loading="lazy" decoding="async">` : ""}</span><span><strong>${escape(g.title)}</strong><span class="ps-has">${GAME_CONTROLS.filter(([key]) => g.controls.includes(key)).map(([, label, art]) => `<span title="${label}">${icon(art)}<span class="ps-sr">${label}</span></span>`).join("") || "<small>Start, stop and schedule</small>"}</span></span></li>`).join("")}</ul>
      <button type="button" class="ps-second" data-more hidden></button>
    </div>` : ""}
  </section>`;
}

const FIRST = 12;

/** Make a rendered showcase work. `open` shows the practice server. Returns a cleanup. */
export function wireShowcase(root, { open }) {
  const section = root.querySelector("[data-showcase]");
  if (!section) return () => {};
  const off = new AbortController();
  const on = (node, event, run) => node?.addEventListener(event, run, { signal: off.signal });
  on(section.querySelector("[data-open-panel]"), "click", () => open());

  const video = section.querySelector("video");
  let watcher;
  if (video) {
    const play = section.querySelector("[data-play]");
    const chapters = [...section.querySelectorAll("[data-at]")];
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let stopped = still;
    const start = () => {
      if (!video.src) video.src = video.dataset.src;
      return video.play().catch(() => {});
    };
    const paint = () => {
      const at = chapters.findLastIndex((c) => Number(c.dataset.at) <= video.currentTime + 0.05);
      chapters.forEach((c, i) => {
        if (i === at) c.setAttribute("aria-current", "true");
        else c.removeAttribute("aria-current");
        const from = Number(c.dataset.at);
        const to = Number(chapters[i + 1]?.dataset.at ?? (video.duration || from + 1));
        c.style.setProperty("--done", String(i === at ? Math.min(1, Math.max(0, (video.currentTime - from) / (to - from))) : 0));
      });
    };
    const label = () => {
      play.setAttribute("aria-label", video.paused ? "Play the tour" : "Pause the tour");
      section.querySelector(".ps-film").toggleAttribute("data-playing", !video.paused);
    };
    on(play, "click", () => {
      stopped = !video.paused;
      if (stopped) video.pause();
      else void start();
    });
    for (const c of chapters)
      on(c, "click", () => {
        stopped = false;
        const jump = () => {
          video.currentTime = Number(c.dataset.at);
          void video.play().catch(() => {});
        };
        if (video.readyState) return jump();
        video.addEventListener("loadedmetadata", jump, { once: true, signal: off.signal });
        void start();
      });
    on(video, "timeupdate", paint);
    on(video, "play", label);
    on(video, "pause", label);
    // The film only loads and plays while someone can see it.
    watcher = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) video.pause();
      else if (!stopped) void start();
    }, { threshold: 0.35 });
    watcher.observe(video);
  }

  const shelf = section.querySelector(".ps-shelf");
  if (shelf) {
    const more = section.querySelector("[data-more]");
    const filters = [...section.querySelectorAll("[data-control]")];
    let control = "", all = false;
    const draw = () => {
      const fits = [...shelf.children].filter((tile) => !control || tile.dataset.controls.split(" ").includes(control));
      for (const tile of shelf.children) tile.hidden = !fits.includes(tile) || (!all && fits.indexOf(tile) >= FIRST);
      more.hidden = all || fits.length <= FIRST;
      more.textContent = "Show all " + fits.length + " games";
      for (const f of filters) f.setAttribute("aria-pressed", String(f.dataset.control === control));
    };
    for (const f of filters) on(f, "click", () => { control = f.dataset.control; all = false; draw(); });
    on(more, "click", () => { all = true; draw(); });
    draw();
  }
  return () => { off.abort(); watcher?.disconnect(); };
}

/** @param {{name: string, items: string[][]}[]} groups */
export function questionsHtml(groups) {
  return `<section class="ps-questions" id="help"><h2>Questions</h2>${groups.map((g) => `<details><summary>About ${escape(g.name)}</summary><div>${g.items.map(([q, a]) => `<h3>${escape(q)}</h3><p>${escape(a)}</p>`).join("")}</div></details>`).join("")}</section>`;
}

/** @param {{servers?: string, discord: string}} links Leave `servers` out on My Servers itself. */
export function helpHtml({ servers, discord }) {
  return `<section class="ps-help"><div><h2>Need a hand?</h2><p>${servers ? "Open a support request in My Servers" : "Send us a support request below"} or ask in the hosting support room on Discord.</p></div>
    <div>${servers ? `<a class="ps-second" href="${escape(servers)}">My Servers and support</a>` : ""}<a class="ps-primary" data-discord href="${escape(discord)}" target="_blank" rel="noopener noreferrer">Discord support</a></div></section>`;
}
