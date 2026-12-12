/** Uncached status: an automatic update/first launch can change the backup. */
export function createModRollbackController({ slug, api, confirm, changed, notify }) {
  let status = null;
  let pending = false;
  let generation = 0;
  let disposed = false;
  const emit = () => { if (!disposed) changed({ status, pending }); };
  async function refresh() {
    if (pending || disposed) return;
    const token = ++generation;
    try {
      const next = await api.getModRollbackStatus(slug);
      if (disposed || pending || token !== generation) return;
      status = next;
    } catch {
      if (disposed || pending || token !== generation) return;
      status = null; // A failed status read must never leave an enabled action.
    }
    emit();
  }
  async function act(open = false) {
    if (disposed || pending || !(open ? status?.canOpenBackup : status?.canRollback)) return;
    pending = true;
    ++generation;
    emit();
    try {
      if (!open && !(await confirm({
        title: "Roll back previous mod version?",
        body: "Restore the saved version of this mod. Files you changed after the update will be preserved and may need review. A completed rollback removes this backup. Close the game first.",
        confirmLabel: "Roll back", tone: "danger", eyebrow: "Mod recovery",
      }))) return;
      if (disposed) return;
      if (open) await api.openModRollbackBackup(slug);
      else {
        const result = await api.rollbackMod(slug);
        status = result;
        notify(result.needsReview
          ? "Unchanged files restored. Your changed files were preserved; open the backup to review them."
          : "Previous mod version restored.");
      }
    } catch (error) { if (!disposed) notify(error.message || "Could not complete mod recovery.", true); }
    finally {
      pending = false;
      // Stay disabled until a fresh authoritative read after cancel/failure too.
      status = null;
      emit();
      await refresh();
    }
  }
  return { refresh, rollback: () => act(), openBackup: () => act(true), dispose() { disposed = true; ++generation; } };
}

export function mountModRollback(target, slug, { api, confirm, notify, onRestored = () => {} }) {
  if (!target || !api.getModRollbackStatus) return () => {};
  const doc = target.ownerDocument;
  const label = doc.createElement("p");
  label.className = "view-sub";
  label.setAttribute("role", "status");
  const rollback = doc.createElement("button");
  rollback.className = "btn-secondary";
  rollback.type = "button";
  rollback.textContent = "Roll back previous mod version";
  const open = doc.createElement("button");
  open.className = "btn-secondary";
  open.type = "button";
  open.textContent = "Open backup";
  target.replaceChildren(label, rollback, open);
  target.hidden = true;
  const control = createModRollbackController({
    slug, api, confirm,
    notify(message, error) { notify(message, error); if (!error) onRestored(); },
    changed({ status, pending }) {
      target.hidden = !status?.hasBackup && !pending;
      rollback.hidden = Boolean(status?.needsReview && !status?.interrupted);
      rollback.disabled = pending || !status?.canRollback;
      open.disabled = pending || !status?.canOpenBackup;
      label.textContent = pending ? "Working…" : status?.busy
        ? "Close the game and wait for installs or updates to finish to use the saved backup."
        : !status?.available ? "The saved backup is unavailable."
        : status.needsReview ? status.interrupted
          ? "Player-changed files were preserved. Open the backup to review them, then retry restoration before playing. Retrying will preserve any remaining changes."
          : "Player-changed files were preserved. Open the backup to review them; automatic overwrite is disabled."
        : status.interrupted ? "The update was interrupted. Restore the saved version before playing or updating again. Player-changed files will be preserved."
        : `Saved version${status.fromVersion ? `: ${status.fromVersion}` : " available"}. Player-changed files will be preserved. Only one previous version is kept; the next update may replace it.`;
    },
  });
  rollback.addEventListener("click", control.rollback);
  open.addEventListener("click", control.openBackup);
  let timer;
  const dispose = () => { clearTimeout(timer); control.dispose(); };
  async function poll() {
    if (!target.isConnected) { dispose(); return; }
    await control.refresh();
    if (target.isConnected) timer = setTimeout(poll, 1500);
    else dispose();
  }
  void poll();
  return dispose;
}
