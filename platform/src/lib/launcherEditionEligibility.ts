import type { Edition } from "@/lib/editionTypes";
import { externalPrerequisite } from "./editionInstalled";

// The existing launcher follows a manual link before consulting the base
// installer. Its generic external fallback can otherwise reopen the base game.
export function launcherInstallMethod(edition: Edition, handsOffToStores: boolean) {
  const method = edition.installMethod;
  if (!handsOffToStores) return method;
  const cfg = edition.installConfig;
  // An external installer that reads another game's files must win even
  // when the launcher can already detect or install the listing game.
  if (externalPrerequisite(edition) && /^https:\/\//i.test(cfg.external_installer?.url ?? "")) {
    return "manual";
  }
  if (method === "itch" && /^https:\/\/[a-z0-9-]+\.itch\.io\/[a-z0-9_-]+\/?(?:[?#].*)?$/i.test(cfg?.itch?.pageUrl ?? "")) {
    return "manual";
  }
  if (method === "external_installer" &&
      /^https:\/\/steamcommunity\.com\/(?:sharedfiles|workshop)\/filedetails\/\?id=\d+(?:&.*)?$/i.test(cfg?.external_installer?.url ?? "")) {
    return "manual";
  }
  return method;
}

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
      launcherInstallMethod(edition, handsOffToStores) === "manual")
  );
}

/** The home feed must never advertise an edition the installed client filters out. */
export function hasLauncherDetail(edition: Edition) {
  return edition.visibility === "public" && isLauncherInstallable(edition, true) &&
    !edition.virtual && !edition.id.startsWith("virtual:") && !!edition.slug &&
    edition.slug !== "official" && !(edition.slug === "default" && edition.type === "official");
}
