import { navIconSvg } from "./navIcons.js";
import { api, state, views } from "./shared.js";

// Keep the Friends renderer mounted independently so party, voice and invite
// handlers survive trips to the server browser and back.
export function playNavigation(active) {
  const bar = document.createElement("nav");
  bar.className = "pb-tablist pb-play-navigation";
  bar.setAttribute("aria-label", "Play together");
  function action(id, name, icon, run) {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.playView = id;
    button.innerHTML = navIconSvg(icon) + name;
    button.setAttribute("aria-pressed", String(active === id));
    button.onclick = run;
    bar.append(button);
  }
  action("parties", "Open parties", "multiplayer", () => active === "parties"
    ? views.multiplayer.querySelector(".site-multiplayer-main")?.scrollIntoView({block:"start"})
    : api.navigateTo("multiplayer"));
  action("servers", "Public servers", "servers", () => active === "parties"
    ? views.multiplayer.querySelector("#mp-overview-servers-sec")?.scrollIntoView({block:"start"})
    : api.navigateTo("multiplayer", {tab:"servers"}));
  action("friends", "Friends", "friends", () => api.navigateTo("friends", {section:"roster"}));
  action("schedule", "Scheduled", "events", () => api.navigateTo("events", {filter:"party"}));
  action("availability", "Availability", "multiplayer", () => api.navigateTo("friends", {availability:true}));
  if (state.accountState?.entitlements?.multiPassPublic) {
    action("pass", "Multi Pass", "multiPass", () => document.querySelector('.site-account-menu [title="Manage Multi Pass"]')?.click());
  }
  return bar;
}
