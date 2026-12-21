// Library bookmarks are not evidence of ownership. Private games require
// a fresh account entitlement even when their files remain installed.
export function partyAllowed(game, account, installed = false, edition = null) {
  if (!game?.slug) return false;
  if (game.multiPassExclusive || edition?.multiPassExclusive)
    return ["owned", "included"].includes(exclusiveAccess(game.slug, account));
  const rights = account?.connected ? account.entitlements : null;
  if (
    !["steam", "gog", "epic"].includes(edition?.installMethod) &&
    edition?.isStandalone &&
    !edition.requiresBaseGame &&
    !edition.virtual &&
    !["base", "official", "__base__"].includes(
      edition.editionSlug || edition.slug,
    ) &&
    edition.type !== "official" &&
    edition.editionType !== "official"
  )
    return true;
  const hasBaseInstall = installed || game.installed || edition?.isInstalled;
  const owns = (slug) => {
    const exclusive = rights?.games?.find((g) => g.slug === slug);
    if (exclusive) return !!exclusive.included;
    return (
      !!rights?.owned?.includes(slug) ||
      (slug === game.slug && !!hasBaseInstall)
    );
  };
  if (game.partyRequirements?.length)
    return game.partyRequirements.every((slug) => owns(slug || game.slug));
  if (owns(game.slug)) return true;
  if (edition?.requiresBaseGame && !game.accessTier) return false;
  return (
    game.accessTier === "FREE" &&
    !game.commerce?.requiresPurchase &&
    game.priceSource !== "ebay"
  );
}

// Re-evaluate only mounted actions when the asynchronous account response
// arrives or the launcher regains focus. Detached cards can be collected.
const conditions = new WeakMap();
function update(button) {
  const allowed = conditions.get(button);
  if (!allowed) return;
  if (allowed()) button.style.removeProperty("display");
  else button.style.setProperty("display", "none", "important");
}
export function watchPartyAccess(button, allowed) {
  if (!button) return;
  button.dataset.partyGate = "";
  conditions.set(button, allowed);
  update(button);
}
if (typeof document !== "undefined")
  document.addEventListener?.("pass-access", () => {
    document.querySelectorAll("[data-party-gate]").forEach(update);
  });

export function exclusiveAccess(slug, account) {
  if (!account?.connected) return "signed-out";
  if (!account.entitlements) return "checking";
  if (!Array.isArray(account.entitlements.games)) return "unavailable";
  const right = account.entitlements.games.find((g) => g.slug === slug);
  if (!right?.included) return "locked";
  return right.owned ? "owned" : "included";
}

// Refresh on account changes without re-rendering the page or losing the
// user's edition selection. Removal and save management stay available.
export function bindExclusiveAccess(root, actions, slug, account, retry) {
  if (!root || !actions) return;
  const state = () => exclusiveAccess(slug, account());
  const allowed = () => ["owned", "included"].includes(state());
  const controls =
    "#act-play,#act-install,#act-play-remote,#install-tab-install,[data-edition-install],#edition-play,#edition-install,#install-tab-play,#install-tab-install-btn,.btn-lib-install,.btn-lib-play";
  for (const el of root.querySelectorAll(controls))
    watchPartyAccess(el, allowed);
  const button = document.createElement("button");
  button.type = "button";
  button.className = "btn-secondary btn-sm";
  const icon = document.createElement("img");
  icon.src = "./multi-pass.svg";
  icon.alt = "";
  icon.width = 20;
  icon.height = 20;
  const label = document.createElement("span");
  button.append(icon, label);
  button.addEventListener("click", (e) => {
    e.stopPropagation();
    if (state() === "signed-out") return window.playbound.signIn();
    if (state() === "unavailable") return retry();
    if (!account()?.entitlements?.multiPassPublic) return;
    window.playbound.openExternal(
      (account()?.apiBase || "https://playbound.club") + "/multi-pass",
    );
  });
  actions.append(button);
  watchPartyAccess(button, () => {
    const status = state();
    const showPass = !!account()?.entitlements?.multiPassPublic;
    icon.style.display = showPass ? "" : "none";
    button.disabled = status === "checking" || (!showPass && status === "locked");
    label.textContent =
      {
        "signed-out": "Sign in to verify access",
        checking: "Checking access…",
        unavailable: "Retry access check",
        locked: showPass ? "Get Multi Pass" : "Game access required",
        included: "Included with Multi Pass",
      }[status] || "";
    return status !== "owned" && (showPass || status !== "included");
  });
}
