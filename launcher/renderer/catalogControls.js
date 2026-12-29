import { enhanceSelect, state } from "./shared.js";

// Source checkouts use the website file. Packaging copies that exact module.
export const controls = await import("./library-owned/catalogControls.mjs")
  .catch(() => import("../../platform/public/library-owned/catalogControls.mjs"));

export function attachPerformanceFilter(container, mode, apply) {
  const group = document.createElement("div");
  group.className = "games-filter-group catalog-performance";
  const label = document.createElement("label");
  label.className = "games-filter-label";
  label.textContent = mode === "editions" ? "Performance" : controls.performanceLabel;
  const select = document.createElement("select");
  select.id = mode + "-performance";
  label.htmlFor = select.id;
  select.setAttribute("aria-label", controls.performanceLabel);
  select.className = "input-text games-filter-select";
  for (const [value, text] of controls.performanceOptions) select.add(new Option(text, value));
  const status = document.createElement("span");
  status.className = "catalog-performance-status";
  status.setAttribute("role", "status");
  group.append(label, select);
  // Outside the group, so a message never pushes the picker off its row.
  // Keep the picker with the other filters when the quick actions wrap.
  container.insertBefore(group, container.querySelector(".catalog-quick"));
  container.append(status);
  enhanceSelect(select);
  group.querySelector(".premium-select-btn")?.setAttribute("aria-label", controls.performanceLabel);

  let ratings, pending, owner;
  const account = () => state.accountState?.userId;
  function currentRatings() {
    if (owner !== account()) {
      ratings = null;
      pending = null;
      owner = account();
      clear();
    }
    return ratings;
  }
  owner = account();
  function clear() {
    select.value = "";
    select._syncCustomSelect?.();
    status.textContent = "";
  }
  select.addEventListener("change", async () => {
    status.textContent = "";
    if (owner !== account()) {
      owner = account();
      pending = ratings = null;
    }
    if (select.value && !ratings) {
      status.textContent = "Checking your PC…";
      if (pending) return;
      pending = window.playbound.getCatalogRatings(mode).catch(() => null);
      const request = pending;
      apply();
      const data = await request;
      if (pending !== request || owner !== account()) {
        currentRatings();
        return;
      }
      pending = null;
      if (!group.isConnected || !select.value) return;
      if (!data?.ratings) {
        clear();
        status.textContent = data?.hasProfile === false ? controls.profileHint : controls.ratingError;
        apply();
        return;
      }
      ratings = data.ratings;
      status.textContent = "";
    }
    apply();
  });
  return {
    clear,
    get loading() { return !!pending && !!select.value; },
    get active() { return !!currentRatings() && !!select.value; },
    matches(row) { return !currentRatings() || controls.matchesPerformance(select.value, ratings[row.slug]); },
  };
}
