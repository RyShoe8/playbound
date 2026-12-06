/**
 * "Add to Library" for game and edition pages — the launcher's version of the
 * site's EditionLibraryButton. Adds a game, or one edition of it, to the
 * account library without installing it, backed by the same account library
 * the site uses, so adding here shows up there and the other way round.
 */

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
    button.textContent = state.saved ? "✓ In Library" : "Add to Library";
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
