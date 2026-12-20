import type { Game } from "@/lib/data/types";
import { currentEditionSlug, editionPagePath, retiredEditionRedirect } from "@/lib/editionRedirects";
import { EDITION_TYPE_LABELS, INSTALL_METHOD_LABELS, type Edition } from "@/lib/editionTypes";
import type { LaunchFixes } from "@/lib/launchFixes";
import type { CatalogModPublic } from "@/lib/mods";
import { modSourceUnavailable } from "@/lib/modSourceReview";

/** Roll out entire families together. No cookies, random assignment or crawler exceptions. */
export function factsEnabled(slug: string, setting = process.env.PLAYBOUND_FACT_GAMES) {
  const scope = setting ?? (process.env.NODE_ENV === "development" ? "*" : "");
  return scope === "*" || scope.split(",").some((key) => key.trim() === slug);
}

export function publicEditions(game: Game, editions: Edition[]) {
  const seen = new Set<string>();
  return editions.filter(e => {
    if (e.gameSlug !== game.slug || e.visibility !== "public" || e.status !== "active" ||
        retiredEditionRedirect(game.slug, e.slug) !== null) return false;
    const url = editionPagePath(game.slug, e);
    if (seen.has(url)) return false;
    seen.add(url);
    return true;
  });
}

export function editionForMod(mod: CatalogModPublic, game: Game, editions: Edition[]) {
  if (!mod.editionSlug || mod.baseGameSlug !== game.slug) return;
  const slug = currentEditionSlug(game.slug, mod.editionSlug);
  return publicEditions(game, editions).find(e => e.slug === slug);
}

const systems = { win32: "Windows", darwin: "macOS", linux: "Linux" };
type OS = keyof typeof systems;

function record(value: unknown): Record<string, unknown> | undefined {
  if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
}

// Match launcher's forPlatform, including an explicit false overriding a default.
function platformValue(value: unknown, os: OS) {
  const map = record(value);
  if (!map) return;
  return Object.keys(map).some(k => Object.hasOwn(systems, k) || k === "default")
    ? record(map[os] ?? map.default) : map;
}

const roots = new Set(["{installDir}", "{exeDir}", "%APPDATA%", "%LOCALAPPDATA%", "%DOCUMENTS%",
  "%USERPROFILE%", "%HOME%", "%XDG_CONFIG_HOME%", "%XDG_DATA_HOME%", "%SAVEDGAMES%"]);

/** Only portable catalog templates. Never serialize arbitrary selectors, verification notes or host paths. */
function portablePath(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 220) return false;
  const [root, ...segments] = value.split(/[\\/]/);
  return roots.has(root) && segments.length > 0 && segments.every(s =>
    /^[\p{L}\p{N}_. ()'-]+$/u.test(s) && !/^[. ]+$/.test(s) && !/[. ]$/.test(s));
}

function fileList(value: unknown): string[] | undefined {
  if (!Array.isArray(value) || !value.length || value.length > 12) return;
  if (value.every(name => typeof name === "string" && name.length <= 100 &&
      name.split("/").every(part => /^[a-z0-9_*-][a-z0-9_ .*()-]{0,59}$/i.test(part)))) return value;
}

export function platformFacts(fixes: LaunchFixes | null | undefined, platforms: string[], edition = "official") {
  const saves: { system: string; paths: string[]; filtered: boolean; included?: string[]; selection?: string }[] = [];
  const setup: { system: string; detail: string }[] = [];
  for (const os of Object.keys(systems) as OS[]) {
    const system = systems[os];
    if (!platforms.includes(system)) continue;
    const save = platformValue(fixes?.saves, os);
    if (save?.path && typeof save.verified === "string" && save.verified.trim()) {
      const selector = record(save.path);
      const location = selector ? selector.directory : save.path;
      const paths = Array.isArray(location) ? location : [location];
      const directory = record(location) ?? selector;
      const files = selector?.files ?? save.include;
      if (paths.length && paths.every(portablePath)) {
        saves.push({ system, paths, filtered: Array.isArray(files), included: fileList(files) });
      } else if (directory?.ancestor === "{exeDir}" && typeof directory.child === "string" &&
          (directory.child === "." || portablePath("{exeDir}/" + directory.child))) {
        saves.push({ system, paths: [], filtered: !!files, included: fileList(files),
          selection: "The launcher finds the installation root from the executable. " +
            (directory.child === "." ? "Look in that root." : "Look inside " + directory.child + " under that root.") });
      } else if (Array.isArray(directory?.preferExisting) && typeof directory.defaultRoot === "string" &&
          typeof directory.child === "string" && directory.preferExisting.every(s => typeof s === "string")) {
        const candidates = [...new Set([...directory.preferExisting, directory.defaultRoot].map(root => root + "/" + directory.child))];
        if (candidates.every(portablePath)) saves.push({ system, paths: candidates, filtered: !!files,
          included: fileList(files), selection: "The launcher prefers an existing folder. Check which copy the game last updated." });
      } else if (directory?.requires === "picked-world") {
        saves.push({ system, paths: [], filtered: true,
          selection: "Close the game and use the launcher’s save picker to select the file or folder for your slot or world." });
      } else if (directory?.requires === "steam-account-root" || record(directory?.steamAccount)) {
        saves.push({ system, paths: [], filtered: true, included: fileList(files),
          selection: "The folder depends on the selected Steam account. Check the active account before making a backup." });
      } else if (directory?.requires === "effective-retroarch") {
        saves.push({ system, paths: [], filtered: true, selection: "The emulator chooses save filenames for the launched ROM and core. Use the same ROM and core when recovering progress." });
      } else if (directory?.requires === "verified-launch-root" || directory?.requires === "luanti-worlds") {
        saves.push({ system, paths: [], filtered: true, included: fileList(files),
          selection: directory.requires === "verified-launch-root" ? "The launcher locates saves relative to the verified game executable and configuration." :
            "World data depends on the selected installation. Close the world before creating a backup." });
      }
    }
    const applies = (rule: { platforms?: string[]; editions?: string[]; excludeEditions?: string[] }) =>
      (!rule.platforms?.length || rule.platforms.includes(os)) && (!rule.editions?.length || rule.editions.includes(edition)) &&
      !rule.excludeEditions?.includes(edition);
    const writers = new Set((Array.isArray(fixes?.configs) ? fixes.configs : []).filter(applies).map(c => c.writer));
    if (writers.has("hardware-defaults")) setup.push({ system, detail: "Unexpected graphics settings on first launch? The launcher selects defaults based on your hardware. Check the in-game graphics menu before changing files." });
    if (writers.has("seed-file") || writers.has("copy-file")) setup.push({ system, detail: "Missing initial configuration? The launcher includes a file setup step. Back up existing settings before troubleshooting." });
    for (const option of Array.isArray(fixes?.options) ? fixes.options : []) {
      if (!applies(option) || !Array.isArray(option.whenOn) ||
          !option.whenOn.some(rule => applies(rule) && ["json-merge","ini-set"].includes(rule.writer))) continue;
      const label = option.kind === "framerate" ? "Frame rate" : option.kind === "widescreen" ? "Widescreen" : option.kind === "display" ? "Display" : null;
      if (label) setup.push({ system, detail: label + " issues? Check the optional launcher settings for this edition." +
        (option.onlineSafe === false ? " Leave this option off for online play." : "") });
    }
    const graphics = platformValue(fixes?.graphics, os);
    if (graphics && ["dgvoodoo", "dxvk"].includes(String(graphics.wrapper)) &&
      /^(directdraw|d3d8|d3d9|d3d10|d3d11)$/.test(String(graphics.api))) {
      setup.push({ system, detail: `${graphics.wrapper === "dxvk" ? "DXVK" : "dgVoodoo"} translates ${graphics.api === "directdraw" ? "DirectDraw" : String(graphics.api).toUpperCase()} graphics calls.` });
    }
    const runners = platformValue(fixes?.compatibility, os)?.preferredRunners;
    const names = { wine: "Wine", proton: "Proton", crossover: "CrossOver", whisky: "Whisky" };
    if (Array.isArray(runners) && runners.length && runners.every(r => Object.hasOwn(names, r))) {
      setup.push({ system, detail: "Preferred compatibility software in order: " + runners.map(r => names[r as keyof typeof names]).join(", ") });
    }
  }
  return { saves, setup };
}

export function technicalFacts(game: Game, edition?: Edition) {
  if (edition && !edition.virtual && (edition.installMethod !== "playbound_installer" || !edition.installConfig?.playbound_installer)) {
    return { saves: [], setup: [] };
  }
  const installer = edition?.installConfig?.playbound_installer;
  // Override the entire key, never deep-merge a removed OS back into the recipe.
  const fixes = { ...game.launcherInstall?.fixes, ...installer?.fixes };
  const platforms = edition?.platforms?.length ? edition.platforms : game.platforms;
  const facts = platformFacts(fixes, platforms ?? [], edition?.slug);
  const recipe = edition && !edition.virtual ? installer : game.launcherInstall;
  if (platforms?.includes("Windows")) {
    const major = recipe?.needsDotNetMajor;
    if (major && Number.isInteger(major) && major > 0 && major < 100)
      facts.setup.push({ system: "Windows", detail: `Missing runtime at startup? This build requires .NET Desktop Runtime ${major}. The launcher can provide a portable copy.` });
    if (recipe?.needsDirectDrawWrapper) facts.setup.push({ system: "Windows", detail: "DirectDraw initialization failed? This build uses the launcher’s DirectDraw compatibility wrapper. Launch through PlayBound to apply it." });
  }
  return facts;
}

export function editionFacts(game: Game, edition: Edition) {
  const installer = edition.installConfig?.playbound_installer;
  const tech = technicalFacts(game, edition);
  const facts: Record<string, string | undefined> = {
    "Edition type": EDITION_TYPE_LABELS[edition.type],
    "Overview": edition.shortDescription,
    "Best for": (edition.virtual ? game.bestFor : edition.bestFor)?.[0],
    "Less suited to": (edition.virtual ? game.notFor : edition.notFor)?.[0],
    "Installation": INSTALL_METHOD_LABELS[edition.installMethod],
    "Features": edition.features?.slice(0, 5).join(", "),
    "Base files": edition.installMethod === "playbound_installer" && installer?.requiresBaseDir ? "Existing game folder required" :
      edition.isStandalone ? "Standalone" : undefined,
    "Platforms": edition.platforms?.length ? edition.platforms.join(", ") :
      game.platforms?.length ? game.platforms.join(", ") + " (game listing)" : undefined,
    "Version": edition.version,
    "Save handling listed": tech.saves.map(s => s.system).join(", "),
    "Controller support": edition.hasControllerSupport === undefined ? undefined :
      edition.hasControllerSupport ? "Listed" : "No",
    "Languages": edition.languages?.length ? edition.languages.join(", ") : undefined,
  };
  return { name: edition.virtual ? game.title : edition.name, href: editionPagePath(game.slug, edition), facts };
}

export function comparison(game: Game, editions: Edition[]) {
  const choices = publicEditions(game, editions).map(e => editionFacts(game, e));
  if (choices.length < 2) return;
  const rows = Object.keys(choices[0].facts).flatMap(label => {
    const values = choices.map(c => c.facts[label]?.trim() || "Not listed");
    return new Set(values).size > 1 ? [{ label, values }] : [];
  });
  return rows.length ? { choices, rows } : undefined;
}

export function checkedDate(status?: string | null, at?: string | Date | null, now = Date.now()) {
  if (!at || (status !== "ok" && status !== "updated")) return;
  const date = new Date(at);
  const age = now - date.getTime();
  if (age >= 0 && age <= 4 * 86400000) return date.toISOString().slice(0, 10);
}

export function modFacts(mod: CatalogModPublic, now = Date.now()) {
  const spec = mod.hardwareRequirements?.additional;
  const held = modSourceUnavailable(mod);
  const checked = held ? undefined : checkedDate(mod.versionCheckStatus, mod.lastVersionCheckAt, now);
  const fields = {
    "Compatibility": mod.compatibility || "Version compatibility has not been confirmed.",
    "Listed platforms": mod.platforms?.join(", "),
    "Detected release": checked ? mod.detectedVersion : undefined,
    "Source check": held ? "Under review" : mod.versionCheckStatus === "broken" ? "Last check failed" : checked,
    "Launch method": !held && mod.launchConfig?.kind === "base-game" ? "Through the base game" : undefined,
    "Mod storage requirement": spec?.storageMB ? `${spec.storageMB} MB` : undefined,
    "Mod RAM requirement": spec?.ramMB ? `${spec.ramMB} MB` : undefined,
    "Mod video memory requirement": spec?.vramMB ? `${spec.vramMB} MB` : undefined,
    "CPU requirement": spec?.cpuText,
    "Graphics requirement": spec?.gpuText,
    "Graphics APIs": spec?.apis?.join(", "),
  };
  return Object.entries(fields).filter((entry): entry is [string, string] => Boolean(entry[1]));
}
