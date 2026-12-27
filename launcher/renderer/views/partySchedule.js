import { api, filterRelatedByDiscovery, state } from "../shared.js";

// Personal rows stay out of the shared events cache. Returning here issues a fresh request.
export function mountPartySchedule(host) {
  const owner = state.accountState?.userId;
  const current = () => host.isConnected && !host.hidden && owner === state.accountState?.userId;
  const rows = new Map();
  host.innerHTML = `<section class="site-panel site-pad">
    <div class="section-header"><h2 class="view-title">Scheduled parties</h2>
      <div class="pb-schedule-actions">
        <button class="btn-secondary btn-sm" data-events>All events</button>
        <button class="btn-primary btn-sm" data-time>Find a time</button>
      </div>
    </div>
    <div data-rows></div><div class="pb-schedule-actions" data-more aria-live="polite"></div>
  </section>`;
  const list = host.querySelector("[data-rows]");
  const actions = host.querySelector("[data-more]");
  host.querySelector("[data-events]").onclick = () => api.navigateTo("events", { filter: "all" });
  host.querySelector("[data-time]").onclick = () => api.navigateTo("friends", { availability: true });

  function action(label, after) {
    const button = document.createElement("button");
    button.className = "btn-secondary btn-sm";
    button.textContent = label;
    button.onclick = () => load(after);
    actions.append(button);
  }
  function paint() {
    list.replaceChildren();
    for (const mine of [true, false]) {
      const events = [...rows.values()].filter(event => Boolean(event.mine) === mine);
      if (!events.length) continue;
      const heading = document.createElement("h3");
      heading.textContent = mine ? "Your plans" : "Public parties";
      list.append(heading);
      for (const event of events) {
        const button = document.createElement("button");
        button.className = "btn-secondary pb-schedule-row";
        const title = document.createElement("strong");
        title.textContent = event.title;
        const time = document.createElement("time");
        time.dateTime = event.startsAt;
        const starts = new Date(event.startsAt);
        const mins = Math.ceil((starts.getTime() - Date.now()) / 60_000);
        const when = event.live || mins <= 0 ? "Live now · " : mins <= 15 ? "Starts in " + mins + " min · " : "";
        time.textContent = when + starts.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
        button.append(title, time);
        button.onclick = () => api.openEventDetail(event.id, "multiplayer");
        list.append(button);
      }
    }
  }
  async function load(after = "") {
    actions.textContent = "Checking the schedule…";
    try {
      const result = await window.playbound.getEvents({ scheduled: true, after });
      if (!current()) return;
      if (result?.error || !Array.isArray(result?.events)) throw Error();
      if (!after) rows.clear();
      // Older desktop bridges can return the general event feed.
      const parties = result.events.filter(e => (!e.eventType || e.eventType === "party") &&
        !["cancelled","completed","draft"].includes(e.status) &&
        (e.endsAt ? Date.parse(e.endsAt) : Date.parse(e.startsAt) + 7200000) > Date.now());
      for (const event of filterRelatedByDiscovery(parties, row => row.mine ? null : row.gameSlug)) rows.set(event.id, event);
      paint();
      actions.textContent = rows.size ? "" : result.next ? "No matches on this page." : "No upcoming parties. Find a time with friends.";
      if (result.next) action("Show more parties", result.next);
      action("Refresh");
    } catch {
      if (!current()) return;
      actions.textContent = "Couldn’t load parties.";
      action("Retry", after);
    }
  }
  void load();
}
