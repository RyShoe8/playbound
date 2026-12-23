// Shared by the website and the launcher. Keep both copies identical.
const size = (bytes) => (bytes < 1e9 ? `${Math.round(bytes / 1e6)} MB` : `${(bytes / 1e9).toFixed(1)} GB`);

function readyIn(readyAt, now) {
  const seconds = Math.max(0, readyAt - now) / 1000;
  if (seconds < 50) return "Ready in less than a minute";
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return `Ready in about ${minutes} minute${minutes === 1 ? "" : "s"}`;
  return `Ready in about ${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

/**
 * The one wording for a starting server's progress, for rentals and parties alike.
 * @param {import("../gameHost/client").InstallProgress} install
 * @returns {{title: string, ready: string, percent: number | null}} `title` says what is happening,
 *   `ready` gives an approximate ready time and `percent` is null when it can't be measured.
 */
export function describeInstall(install, now = Date.now()) {
  const { phase, bytesDone, bytesTotal, readyAt } = install;
  if (phase === "starting") {
    return { title: "Starting the game", ready: readyAt ? readyIn(readyAt, now) : "Taking a little longer than usual", percent: null };
  }
  if (!bytesTotal) return { title: "Preparing to install the game files", ready: "Working out how long this will take", percent: null };
  return {
    title: bytesDone ? `Installing game files · ${size(bytesDone)} of ${size(bytesTotal)}` : `Installing game files · ${size(bytesTotal)}`,
    ready: readyAt ? readyIn(readyAt, now) : "Taking a little longer than usual",
    // 100 would read as finished while the last files are still being checked.
    percent: bytesDone ? Math.min(99, Math.floor((bytesDone / bytesTotal) * 100)) : null,
  };
}
