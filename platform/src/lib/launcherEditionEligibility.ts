import type { Edition } from "@/lib/editionTypes";

/** Editions the desktop launcher can actually act on. */
export function isLauncherInstallable(edition: Edition, handsOffToStores: boolean): boolean {
  if (edition.status === "archived" || edition.status === "coming_soon") return false;
  if (
    edition.installMethod === "playbound_installer" ||
    edition.installMethod === "official_download" ||
    edition.installMethod === "external_installer"
  ) {
    return true;
  }
  // Older launchers would install the parent game for these, so a launcher has to ask.
  return (
    handsOffToStores &&
    (edition.installMethod === "steam" ||
      edition.installMethod === "gog" ||
      edition.installMethod === "epic" ||
      edition.installMethod === "browser" ||
      edition.installMethod === "manual")
  );
}

/** The home feed must never advertise an edition the installed client filters out. */
export function hasLauncherDetail(edition: Edition) {
  return edition.visibility === "public" && isLauncherInstallable(edition, true) &&
    !edition.virtual && !edition.id.startsWith("virtual:") && !!edition.slug &&
    edition.slug !== "official" && !(edition.slug === "default" && edition.type === "official");
}
