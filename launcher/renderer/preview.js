export const areas = ["navigation", "catalog", "library", "party", "hosting"];
export const enabled = area => areas.includes(area) && (window.playbound?.redesign === true ||
  (window.playbound?.preview === true && localStorage.getItem("pb.preview." + area) !== "off"));

export function setUpPreview() {
  if (!window.playbound?.preview && !window.playbound?.redesign) return;
  document.documentElement.dataset.pb = areas.filter(enabled).join(" ");
  const stylesheet = document.createElement("link");
  stylesheet.rel = "stylesheet";
  stylesheet.href = new URL("./library-owned/preview.css", import.meta.url).href;
  stylesheet.onerror = () => {
    stylesheet.onerror = null;
    stylesheet.href = new URL("../../platform/public/library-owned/preview.css", import.meta.url).href;
  };
  const profileStyle = document.createElement("link");
  profileStyle.rel = "stylesheet";
  profileStyle.href = new URL("./library-owned/profile.css", import.meta.url).href;
  profileStyle.onerror = () => {
    profileStyle.onerror = null;
    profileStyle.href = new URL("../../platform/public/library-owned/profile.css", import.meta.url).href;
  };
  document.head.append(profileStyle);
  const layout = document.createElement("link");
  layout.rel = "stylesheet";
  layout.href = new URL("./release.css", import.meta.url).href;
  document.head.append(stylesheet,layout);
  if (window.playbound.preview) {
    document.title = "PlayBound Preview";
    const prefs = document.createElement("details");
    prefs.className = "preview-switches";
    prefs.innerHTML = '<summary>Preview settings</summary><p>Choose which screens to try. Reopen the launcher to apply changes.</p>';
    for (const area of areas) {
      const label = document.createElement("label");
      const box = document.createElement("input");
      box.type = "checkbox";
      box.checked = enabled(area);
      box.onchange = () => localStorage.setItem("pb.preview." + area, box.checked ? "on" : "off");
      label.append(box, area);
      prefs.append(label);
    }
    document.querySelector(".sidebar-scroll").append(prefs);
  }
  if (enabled("catalog")) {
    const options = document.querySelector("#sidebar-discovery .sidebar-compat-options");
    options.prepend(options.lastElementChild);
    document.querySelector('#sidebar-compat input[value="compatible"]').parentNode.lastChild.textContent = "This machine";
  }
  if (!enabled("navigation")) return;
  const nav = document.querySelector(".sidebar-nav");
  const workspace = document.querySelector(".site-workspace");
  const play = nav.querySelector('[data-view="multiplayer"]');
  play.lastChild.textContent = "Play together";
  play.before(nav.querySelector(".library-nav-group"));
  workspace.querySelector(".site-workspace-label").after(nav.querySelector('[data-view="friends"]'));
  const games = nav.querySelector(".nav-group .nav-sub");
  for (const name of ["mods", "deals"]) {
    const item = nav.querySelector('[data-view="' + name + '"]');
    item.classList.add("sub-nav-btn");
    games.append(item);
  }
  const editions = document.getElementById("nav-editions");
  editions.hidden = false;
  editions.removeAttribute("aria-hidden");
  // Signed-in users open settings from their profile. Keep the guest menu usable.
  const profile = document.getElementById("site-account");
  profile.title = "My profile and settings";
  document.querySelector("#statusbar [data-control-center]")?.remove();
  const preferences = document.querySelector(".site-preferences");
  preferences.open = true;
  nav.after(preferences);
  const inbox = document.getElementById("notif-bell-btn");
  inbox.setAttribute("aria-label", "Inbox");
  inbox.title = "Inbox";
  const title = document.querySelector(".notif-panel-head strong");
  if (title) title.textContent = "Inbox";
  const selector = document.createElement("div");
  selector.className = "preview-scope";
  const showFilters = () => {
    const wide = document.documentElement.clientWidth >= 1070 && !document.querySelector(".friend-size");
    if (wide && !selector.isConnected) {
      document.querySelector("#notif-bell-wrap").before(selector);
      selector.append(document.querySelector("#sidebar-discovery"),document.querySelector("#sidebar-compat"));
      preferences.hidden = true;
    } else if (!wide && selector.isConnected) {
      preferences.append(...selector.children);
      selector.remove();
      preferences.hidden = false;
    }
  };
  showFilters();
  window.addEventListener("resize", showFilters);
}
