/**
 * "Add to Library" for game and edition pages — the launcher's version of the
 * site's EditionLibraryButton. Adds a game, or one edition of it, to the
 * account library without installing it, backed by the same account library
 * the site uses, so adding here shows up there and the other way round.
 */
import { uiIcon } from "./uiIcons.js";

/**
 * Where a game or edition stands in the account library.
 *
 * `locked` means it is in the library because it is installed somewhere,
 * which this button cannot undo: removing it here would drop another PC's
 * install from the account.
 */
export function librarySavedState(cloudLib, slug, editionSlug = null) {
  if (!cloudLib || !slug) return { saved: false, locked: false };
  if (editionSlug) {
    const saved = cloudLib.savedEditionsByGame?.[slug];
    return { saved: Array.isArray(saved) && saved.includes(editionSlug), locked: false };
  }
  const entry = (Array.isArray(cloudLib.entries) ? cloudLib.entries : []).find((e) => e?.gameSlug === slug);
  if (!entry) return { saved: false, locked: false };
  return { saved: true, locked: Boolean(entry.installed) };
}

export function libraryButtonHtml(id) {
  return `<button type="button" class="btn-secondary" id="${id}" aria-pressed="false">Add to Library</button>`;
}

/**
 * Wire one button. `loadCloudLibrary` gives the current account library (or
 * null), `invalidate` drops any cached copy after a change.
 */
export function bindLibraryButton(button, { slug, editionSlug = null, name, connected, bridge,
  loadCloudLibrary, invalidate, report, onChanged } = {}) {
  if (!button) return;
  const label = name || slug;
  let state = { saved: false, locked: false };
  let busy = false;

  const paint = () => {
    button.setAttribute?.("aria-pressed", String(state.saved));
    if (!connected) {
      button.textContent = "Sign in to add to Library";
      button.title = "Sign in to keep games in your PlayBound library";
      return;
    }
    button.textContent = state.saved ? "In Library" : "Add to Library";
    if (state.saved) button.insertAdjacentHTML?.("afterbegin", `${uiIcon("check")} `);
    button.title = state.locked
      ? `${label} is installed on another device, so it stays in your library`
      : state.saved
        ? `Remove ${label} from your library`
        : `Add ${label} to your library without installing it`;
    button.disabled = busy || state.locked;
  };
  paint();

  if (connected && typeof loadCloudLibrary === "function") {
    Promise.resolve()
      .then(() => loadCloudLibrary())
      .then((lib) => {
        if (busy) return;
        state = librarySavedState(lib, slug, editionSlug);
        paint();
      })
      .catch(() => {});
  }

  button.addEventListener("click", async (event) => {
    event?.stopPropagation?.();
    if (!connected) {
      bridge?.signIn?.();
      return;
    }
    if (busy || state.locked) return;
    const next = !state.saved;
    busy = true;
    state = { ...state, saved: next };
    paint();
    try {
      if (typeof bridge?.setLibrarySaved !== "function") {
        throw new Error("Adding to Library needs the latest PlayBound. Restart or update.");
      }
      const res = await bridge.setLibrarySaved({ slug, editionSlug, saved: next });
      if (!res?.ok) {
        if (res?.needsSignIn) bridge?.signIn?.();
        throw new Error(res?.error || "Couldn't update your library. Try again.");
      }
      invalidate?.();
      report?.(next ? `Added ${label} to your library.` : `Removed ${label} from your library.`);
      onChanged?.(next);
    } catch (error) {
      state = { ...state, saved: !next };
      report?.(error?.message || String(error), true);
    } finally {
      busy = false;
      paint();
    }
  });
}

/**
 * The one "Add to Library" button on game and edition pages.
 *
 * These pages used to carry two: an account toggle ("Add to Library") and
 * "Already installed? Add to Library", which scanned this PC. Players could
 * not tell them apart. This button does what they expect from either:
 *
 *   1. Scan this PC for the game. Found: it is in Library, ready to play.
 *   2. Not found: ask. Select the game folder (PlayBound picks the right
 *      executable inside it), or, when signed in, keep it in the account
 *      library without an install (or take it back out, if it is in there).
 *
 * `prompt` is showBrandedPrompt; it is injected so this stays testable.
 * `onLocated` runs after the game was found on this PC.
 */
export function bindAddToLibraryButton(button, { slug, editionSlug = null, name, connected, bridge,
  loadCloudLibrary, invalidate, report, prompt, onLocated, onChanged } = {}) {
  if (!button) return;
  const label = name || slug;
  const base = button.hasAttribute?.("data-add-base");
  let state = { saved: false, locked: false };
  let busy = false;

  const paint = () => {
    button.setAttribute?.("aria-pressed", String(state.saved));
    button.textContent = busy ? "Looking…" : base ? (state.saved ? "Locate base game" : "Add base game") : state.saved ? "In Library" : "Add to Library";
    if (state.saved && !busy) button.insertAdjacentHTML?.("afterbegin", `${uiIcon("check")} `);
    button.title = state.saved
      ? `${label} is in your library. Click to find it on this PC.`
      : `Find ${label} on this PC, or choose its folder`;
    button.disabled = busy;
  };
  paint();

  if (connected && typeof loadCloudLibrary === "function") {
    Promise.resolve()
      .then(() => loadCloudLibrary())
      .then((lib) => {
        if (busy) return;
        state = librarySavedState(lib, slug, editionSlug);
        paint();
      })
      .catch(() => {});
  }

  const setSaved = async (next) => {
    if (typeof bridge?.setLibrarySaved !== "function") {
      throw new Error("Adding to Library needs the latest PlayBound. Restart or update.");
    }
    const res = await bridge.setLibrarySaved({ slug, editionSlug, saved: next });
    if (!res?.ok) {
      if (res?.needsSignIn) bridge?.signIn?.();
      throw new Error(res?.error || "Couldn't update your library. Try again.");
    }
    state = { ...state, saved: next };
    invalidate?.();
    report?.(next ? `Added ${label} to your library.` : `Removed ${label} from your library.`);
    onChanged?.(next);
  };

  const located = (res) => {
    if (!res || res.status === "cancelled" || res.status === "not-found") return false;
    report?.(`Found ${label} on this PC. It's in your Library.`);
    onLocated?.(res);
    return true;
  };

  button.addEventListener("click", async (event) => {
    event?.stopPropagation?.();
    if (busy) return;
    busy = true;
    paint();
    try {
      if (typeof bridge?.locateExe !== "function") throw new Error("Restart PlayBound to add games to Library.");
      report?.(`Looking for ${label} on this PC…`);
      if (located(await bridge.locateExe(slug, { scanOnly: true }))) return;

      const buttons = [{ label: "Select game folder", style: "primary", key: "folder" }];
      if (connected && !state.locked && !(base && state.saved)) {
        buttons.push(state.saved
          ? { label: "Remove from Library", style: "ghost", key: "remove" }
          : { label: "Add without installing", style: "secondary", key: "save" });
      }
      buttons.push({ label: "Cancel", style: "ghost", key: "cancel" });
      const answer = typeof prompt === "function"
        ? await prompt({
            eyebrow: "PlayBound", tone: "question", icon: "disk",
            title: `PlayBound couldn't find ${label} on this PC`,
            body: connected
              ? `If it's installed, select its folder and PlayBound will add it.\n\nNot installed yet? You can keep it in your library and install it later.`
              : `If it's installed, select its folder and PlayBound will add it.`,
            points: [], component: null, checkbox: null,
            buttons: buttons.map(({ label: l, style }) => ({ label: l, style })),
            defaultId: 0,
            cancelId: buttons.length - 1,
          })
        : { response: 0 };
      const choice = buttons[answer?.response]?.key || "cancel";
      if (choice === "folder") {
        const res = await bridge.locateExe(slug, { skipScan: true });
        if (!located(res)) report?.(`${label} wasn't added.`);
      } else if (choice === "save") {
        await setSaved(true);
      } else if (choice === "remove") {
        await setSaved(false);
      }
    } catch (error) {
      report?.(error?.message || String(error), true);
    } finally {
      busy = false;
      paint();
    }
  });
}
