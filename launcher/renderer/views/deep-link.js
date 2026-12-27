import { createFreeOfferCard, createGameCard } from "../cards.js";
import { maybeOfferPhoneControllerThenPlay } from "../phoneController.js";
import { maybeShowLaunchGuidance } from "../guidanceModal.js";
import {
  api,
  buildActivityPanelHtml,
  editionsContextSlug,
  enhanceSelect,
  escapeHtml,
  executableNoun,
  filterByCompatibility,
  gamePlayHintHtml,
  isGameDesktopCompatible,
  isMacOS,
  isModDesktopCompatible,
  selectExecutableLabel,
  setProgress,
  setStatus,
  startGameSession,
  state,
  views,
} from "../shared.js";

/**
 * Auto-start must be once-per-link. Re-rendering this view (catalog
 * refresh, install-detected, a second context event) used to call
 * startInstall again and redownload until the launcher was closed.
 */
let activeDeepLinkJob = null;

function deepLinkJobKey(ctx) {
  if (!ctx) return "";
  const join = ctx.join ? JSON.stringify([ctx.join.host, ctx.join.port, ctx.join.gameMod, !!ctx.join.autoPick]) : "";
  const mods = Array.isArray(ctx.modSlugs) ? ctx.modSlugs.join(";") : "";
  return `${ctx.action || ""}:${ctx.slug || ""}:${ctx.editionSlug || ""}:${mods}${join}`;
}

api.dismissReadyAction = () => {
  if (!views.deepLink.classList.contains("pb-ready-action")) return;
  views.deepLink.classList.remove("pb-ready-action");
  views.deepLink.replaceChildren();
  state.deepLinkCtx = null;
};

function renderDeepLinkView(ctx, {compact = false} = {}) {
  if (!ctx) return;
  /*
   * A Play or Join link from the site for a game this machine does not have
   * went straight to playGame and failed with NOT_INSTALLED (Mindustry,
   * twice in one morning). Install it instead; Play or Join from the game page
   * once it is done.
   */
  if ((ctx.action === "play" || ctx.action === "join") && ctx.slug && !ctx.installChecked) {
    Promise.resolve(window.playbound.getInstalled?.())
      .catch(() => null)
      .then((list) => {
        const installed = ctx.slug === 'arma-cold-war-assault-remastered' && ctx.action === 'join'
          ? ctx.installed === true
          : !Array.isArray(list) || list.some((g) => g?.slug === ctx.slug);
        renderDeepLinkView(installed ? { ...ctx, installChecked: true } : { ...ctx, action: "install", installChecked: true });
      });
    return;
  }
  if (ctx.returnView === "friends" && ctx.slug) {
    state.returnToFriendsParty = true;
    state.partyInstallReturnSlug = ctx.slug;
  }
  /*
   * An install already running for this link renders the panel again rather
   * than returning without drawing anything.
   *
   * The early return was guarding against re-running startInstall, which
   * startInstall now refuses on its own. What it actually did was make the
   * party's Install button dead: the second click set the same context, this
   * bailed before drawing, and the player was left on whatever screen they
   * were on with a status line still reading "Installing…". Showing them the
   * install they already started is the honest answer to clicking it twice.
   */
  const jobKey = deepLinkJobKey(ctx);
  const alreadyRunning = Boolean(activeDeepLinkJob) && activeDeepLinkJob === jobKey;
  state.deepLinkCtx = ctx;

  const container = views.deepLink;
  container.classList.toggle("pb-ready-action", compact);
  const current = () => state.deepLinkCtx === ctx;
  function finish() {
    if (!current()) return;
    if (compact) api.dismissReadyAction();
    else api.navigateTo("home");
  }
  function retry(message) {
    if (!current()) return;
    const btn = container.querySelector("#dl-act-run");
    if (btn) {
      btn.disabled = false;
      btn.textContent = ctx.action === "join" ? "Retry Join" : "Retry Launch";
    }
    if (compact) {
      const status = container.querySelector(".settings-hint");
      status.setAttribute("role","alert");
      status.textContent = message;
    }
  }
  const entry = ctx.entry;
  const title = entry?.title || ctx.mod?.title || ctx.slug || "Action";
  if (ctx.action === "saves") {
    container.innerHTML = '<h1 class="view-title">Saves · '+escapeHtml(title)+'</h1><div class="settings-group"></div>';
    const body = container.querySelector(".settings-group");
    const close=document.createElement("button");
    close.className="btn-secondary";
    close.textContent="Back to library";
    close.onclick=async()=>{await window.playbound.clearContext();api.navigateTo("library")};
    container.append(close);
    if (!entry || !ctx.installed) {
      body.textContent = "Install or locate this game in PlayBound first.";
      return;
    }
    const snapshot = ctx.snapshotId;
    ctx.snapshotId = null;
    import("./library.js").then(lib=>lib.toggleSavesPanel(body, entry, ctx.editionSlug || "official",snapshot))
      .catch(()=>{body.textContent="Could not open save history."});
    return;
  }
  const blurb =
    entry?.blurb ||
    (ctx.action === "join" && ctx.join?.host
      ? `Join ${ctx.join.name || `${ctx.join.host}:${ctx.join.port}`}`
      : ctx.modError
        ? String(ctx.modError)
        : "");

  container.innerHTML = `
    <h1 class="view-title">PlayBound Action</h1>
    <p class="view-sub">Requested action from playbound.club</p>

    <div class="settings-group">
      <h2 style="font-size: 20px; font-weight: 800; margin-bottom: 8px">${escapeHtml(title)}</h2>
      <p class="settings-hint">${escapeHtml(blurb)}</p>
      
      <div style="margin-top: 20px; display: flex; gap: 10px; flex-wrap: wrap;" id="dl-actions"></div>
      ${
        entry?.addons && entry.addons.length > 0 && ctx.action === "install"
          ? `<div class="detail-addons-picker" style="margin: 0.75rem 0;">
               <p style="font-weight:600; margin-bottom:0.5rem; font-size:13px; color:#a1a1aa;">Included Downloads</p>
               ${entry.addons
                 .map(
                   (a) =>
                     `<label style="display:block; font-size:13px; margin-bottom:0.25rem; color:#e2e8f0; display:flex; align-items:flex-start; gap:0.5rem; cursor:pointer;">
                        <input type="checkbox" class="addon-checkbox" value="${escapeHtml(a.id)}" checked${a.required ? " disabled" : ""} style="margin-top:2px;" />
                        <div>
                          <div>${escapeHtml(a.name)}</div>
                          <div style="font-size:11px; color:#a1a1aa;">${escapeHtml(a.description || "")}</div>
                        </div>
                      </label>`
                 )
                 .join("")}
             </div>`
          : ""
      }
    </div>
  `;

  if (compact) {
    const panel = container.querySelector(".settings-group");
    panel.setAttribute("role", "region");
    panel.setAttribute("aria-label", "Game launch");
    panel.querySelector(".settings-hint").textContent = ctx.action === "join"
      ? "Joining " + ctx.join.host + ":" + ctx.join.port : "Launching game…";
  }
  const actions = document.getElementById("dl-actions");
  if (ctx.action === "install") {
    actions.innerHTML = `
      <button class="btn-primary" id="dl-act-run" disabled>Installing…</button>
      <button class="btn-secondary" id="dl-act-cancel">Cancel</button>
    `;

    /*
     * Mods the link asked for, installed after the game rather than with it.
     *
     * They go through the same install-mod path the Mods tab uses, which needs
     * the base game present to place files into — so this can only run once
     * the game install has reported "installed". A hand-off that ends in
     * "installer-opened" (Steam and other external stores) has no game on disk
     * yet, so nothing is attempted there.
     *
     * One failing mod does not fail the rest, and none of them fail the game
     * install that already succeeded: the point of the link was to get the
     * player into the party, and a missing mod is worth reporting rather than
     * unwinding a good install over.
     */
    const installLinkedMods = async () => {
      const mods = Array.isArray(ctx.modSlugs) ? ctx.modSlugs : [];
      if (mods.length === 0) return;
      const failed = [];
      for (let i = 0; i < mods.length; i++) {
        setStatus(`Installing mod ${i + 1} of ${mods.length}…`);
        try {
          await window.playbound.installMod(mods[i], null);
        } catch (err) {
          failed.push(mods[i]);
          console.warn(`install-mod ${mods[i]} failed:`, err?.message || err);
        }
      }
      setProgress(null);
      if (failed.length) {
        setStatus(
          `Game installed. ${failed.length} mod${failed.length === 1 ? "" : "s"} could not be installed: ${failed.join(", ")}`,
          true
        );
      } else {
        setStatus(`Install complete — ${mods.length} mod${mods.length === 1 ? "" : "s"} added.`);
      }
    };

    const startInstall = async () => {
      const key = deepLinkJobKey(ctx);
      if (activeDeepLinkJob === key) return;
      activeDeepLinkJob = key;
      setStatus(`Installing ${title}…`);
      setProgress("indeterminate");
      try {
        const checkboxes = document.querySelectorAll(".addon-checkbox");
        const addons = Array.from(checkboxes).filter((cb) => cb.checked).map((cb) => cb.value);
        const res = ctx.slug === "arma-cold-war-assault-remastered" && ctx.baseInstalled && ctx.modSlugs?.length
          ? { status: "installed" }
          : await window.playbound.install(ctx.slug, null, ctx.editionSlug || null, addons);
        if (res.status === "cancelled") {
          setStatus(res.note || "Install cancelled.");
          setProgress(null);
          const btn = document.getElementById("dl-act-run");
          if (btn) {
            btn.disabled = false;
            btn.textContent = "Retry Install";
          }
          return;
        }
        if (res.status === "installer-opened") {
          try {
            await window.playbound.clearContext();
          } catch {
            /* panel can still finish even if the context clear fails */
          }
          setStatus("Installer opened — waiting for installer to finish…");
          setProgress(null);
          api.openGameDetail(ctx.slug, state.returnToFriendsParty ? "friends" : "deepLink");
          return;
        }
        if (res.status === "installed") {
          try {
            await window.playbound.clearContext();
          } catch {
            /* panel can still finish even if the context clear fails */
          }
          setStatus(res.note || "Install complete!");
          setProgress(null);
          await installLinkedMods();
          if (res.note) {
            await new Promise((r) => setTimeout(r, 2500));
          }
        }
        if (await api.finishPartyInstallReturn?.(ctx.slug)) {
          /* install-detected may also fire; first caller wins. */
        } else if (ctx.slug) {
          api.openGameDetail(ctx.slug);
        } else {
          api.navigateTo("library");
        }
      } catch (err) {
        setStatus(err.message || String(err), true);
        setProgress(null);
        const btn = document.getElementById("dl-act-run");
        if (btn) {
          btn.disabled = false;
          btn.textContent = "Retry Install";
        }
      } finally {
        if (activeDeepLinkJob === key) activeDeepLinkJob = null;
      }
    };

    document.getElementById("dl-act-run")?.addEventListener("click", () => {
      void startInstall();
    });

    // Auto-start install immediately — unless this link is already installing,
    // in which case say so instead of starting a second one.
    if (alreadyRunning) {
      setStatus(`${title} is already installing — see the queue in the status bar.`);
    } else {
      void startInstall();
    }
  } else if (ctx.action === "play") {
    actions.innerHTML = `
      <button class="btn-success" id="dl-act-run" disabled>Launching…</button>
      <button class="btn-secondary" id="dl-act-cancel">Cancel</button>
    `;

    const startPlay = async () => {
      const key = deepLinkJobKey(ctx);
      if (activeDeepLinkJob === key) return;
      activeDeepLinkJob = key;
      setStatus(`Launching ${title}…`);
      try {
        const detail = ctx.entry || { title };
        const launched = await maybeOfferPhoneControllerThenPlay(detail, async (launchOpts) => {
          if (!current() || activeDeepLinkJob !== key) return;
          const res = await window.playbound.play(ctx.slug, ctx.join, ctx.editionSlug || null,
            { ...launchOpts, receiptPartyId: ctx.receiptPartyId });
          try {
            if (current()) await window.playbound.clearContext();
          } catch {
            /* panel can still finish even if the context clear fails */
          }
          startGameSession(ctx.slug, title, res?.editionSlug || ctx.editionSlug || null);
          maybeShowLaunchGuidance(res, {
            title,
            slug: ctx.slug,
          });
          finish();
        }, ctx.slug);
        if (!launched) retry("Launch paused. Retry when you’re ready.");
      } catch (err) {
        if (!current()) return;
        const message = err.message || String(err);
        setStatus(message, true);
        retry(message);
      } finally {
        if (activeDeepLinkJob === key) activeDeepLinkJob = null;
      }
    };

    document.getElementById("dl-act-run")?.addEventListener("click", () => {
      void startPlay();
    });
    void startPlay();
  } else if (ctx.action === "join") {
    let host = ctx.join?.host || "";
    let port = Number(ctx.join?.port || 0);
    const canJoin = Boolean((host && port) || ctx.join?.autoPick);
    actions.innerHTML = `
      <button class="btn-success" id="dl-act-run" disabled>
        ${canJoin ? "Joining…" : "Join Server"}
      </button>
      <button class="btn-secondary" id="dl-act-cancel">Cancel</button>
    `;

    const startJoin = async () => {
      if (!canJoin) {
        setStatus("Missing server address — wait for the party room, then try again.", true);
        return;
      }
      const key = deepLinkJobKey(ctx);
      if (activeDeepLinkJob === key) return;
      activeDeepLinkJob = key;
      try {
        let destination = ctx.join;
        if (destination?.autoPick) {
          setStatus("Finding a server…");
          const selection = await window.playbound.findBestServer(
            ctx.slug, ctx.editionSlug, { webFallback: true }
          ).catch(() => null);
          if (activeDeepLinkJob !== key) return;
          // A transport timeout falls back to the website's destination.
          // A fresh directory saying the match closed must take precedence.
          if (!selection?.server && (selection || !host || !port)) {
            throw new Error("No suitable server is available right now. Choose a room in Public servers.");
          }
          if (selection?.server) {
            destination = selection.server;
            host = destination.host;
            port = destination.port;
          }
        }
        setStatus(`Joining ${host}:${port}…`);
        const detail = ctx.entry || { title };
        const launched = await maybeOfferPhoneControllerThenPlay(detail, async (launchOpts) => {
          if (!current() || activeDeepLinkJob !== key) return;
          const res = await window.playbound.play(
            ctx.slug,
            { host, port, name: destination?.name || "", mod: destination?.mod || destination?.gameMod || undefined },
            ctx.editionSlug || null,
            { ...launchOpts, receiptPartyId: ctx.receiptPartyId }
          );
          try {
            if (current()) await window.playbound.clearContext();
          } catch {
            /* panel can still finish even if the context clear fails */
          }
          startGameSession(ctx.slug, title, res?.editionSlug || ctx.editionSlug || null);
          maybeShowLaunchGuidance(res, {
            title,
            slug: ctx.slug,
            address: `${host}:${port}`,
          });
          finish();
        }, ctx.slug);
        if (!launched) retry("Launch paused. Retry when you’re ready.");
      } catch (err) {
        if (!current()) return;
        const message = err.message || String(err);
        setStatus(message, true);
        retry(message);
      } finally {
        if (activeDeepLinkJob === key) activeDeepLinkJob = null;
      }
    };

    document.getElementById("dl-act-run")?.addEventListener("click", () => {
      void startJoin();
    });
    if (canJoin) void startJoin();
  } else if (ctx.action === "install-mod") {
    if (ctx.modError) {
      actions.innerHTML = `
        <p class="settings-hint" style="flex-basis:100%;color:#f87171;">${escapeHtml(ctx.modError)}</p>
        <button class="btn-secondary" id="dl-act-cancel">Close</button>
      `;
    } else {
      actions.innerHTML = `
        <button class="btn-primary" id="dl-act-run" disabled>Installing Mod…</button>
        <button class="btn-secondary" id="dl-act-cancel">Cancel</button>
      `;

      const startModInstall = async () => {
        const key = deepLinkJobKey(ctx);
        if (activeDeepLinkJob === key) return;
        activeDeepLinkJob = key;
        try {
          setStatus(`Installing mod ${title}…`);
          const res = await window.playbound.installMod(ctx.slug);
          if (res?.status === "needs-base-game") {
            setStatus(`Install ${res.baseGameSlug || "the base game"} first, then retry the mod.`, true);
            const btn = document.getElementById("dl-act-run");
            if (btn) {
              btn.disabled = false;
              btn.textContent = "Retry Mod Install";
            }
            return;
          }
          try {
            await window.playbound.clearContext();
          } catch {
            /* panel can still finish even if the context clear fails */
          }
          setStatus("Mod installed.");
          if (ctx.slug) {
            api.openModDetail(ctx.slug);
          } else {
            api.navigateTo("library");
          }
        } catch (err) {
          setStatus(err.message || String(err), true);
          const btn = document.getElementById("dl-act-run");
          if (btn) {
            btn.disabled = false;
            btn.textContent = "Retry Mod Install";
          }
        } finally {
          if (activeDeepLinkJob === key) activeDeepLinkJob = null;
        }
      };

      document.getElementById("dl-act-run")?.addEventListener("click", () => {
        void startModInstall();
      });

      // Auto-start mod install immediately
      void startModInstall();
    }
  } else if (ctx.action === "uninstall" || ctx.action === "uninstall-mod") {
    const isMod = ctx.action === "uninstall-mod";
    actions.innerHTML = `
      <button class="btn-danger" id="dl-act-run">${isMod ? "Remove Mod" : "Uninstall"}</button>
      <button class="btn-secondary" id="dl-act-cancel">Cancel</button>
    `;
    document.getElementById("dl-act-run")?.addEventListener("click", async () => {
      try {
        setStatus(isMod ? "Removing…" : "Uninstalling…");
        if (isMod) await window.playbound.uninstallMod(ctx.slug);
        else await window.playbound.uninstall(ctx.slug, ctx.editionSlug || null);
        setStatus(isMod ? `Removed ${title}.` : `Uninstalled ${title}.`);
        await window.playbound.clearContext();
        api.navigateTo("library");
      } catch (err) {
        setStatus(err.message || String(err), true);
      }
    });
  } else {
    actions.innerHTML = `
      <p class="settings-hint" style="flex-basis:100%;">This action (${escapeHtml(
        String(ctx.action || "unknown")
      )}) isn't supported in this panel. Close and try again from the launcher library.</p>
      <button class="btn-secondary" id="dl-act-cancel">Close</button>
    `;
  }

  document.getElementById("dl-act-cancel")?.addEventListener("click", async () => {
    activeDeepLinkJob = null;
    try { await window.playbound.clearContext(); } finally { finish(); }
  });
}

api.renderDeepLinkView = renderDeepLinkView;
