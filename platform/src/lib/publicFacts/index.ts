import type { Game } from "@/lib/data/types";
import { currentEditionSlug, editionPagePath, retiredEditionRedirect } from "@/lib/editionRedirects";
import { EDITION_TYPE_LABELS, INSTALL_METHOD_LABELS, type Edition } from "@/lib/editionTypes";
import type { LaunchFixes } from "@/lib/launchFixes";
import type { CatalogModPublic } from "@/lib/mods";
import { modSourceUnavailable } from "@/lib/modSourceReview";

/** Roll out entire families together. No cookies, random assignment or crawler exceptions. */
export function factsEnabled(slug: string, setting = process.env.PLAYBOUND_FACT_GAMES) {
  const scope = setting?.trim() ?? "*";
  return scope === "*" || !!slug && scope.split(",").some((key) => key.trim() === slug);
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

// Only describe paths already approved by portablePath. Keep the original
// templates for the launcher and share the same instructions with text exports.
export function saveDirections(path: string) {
  if (!portablePath(path)) return "";
  const [root, ...folders] = path.split(/[\\/]/);
  const locations: Record<string, string> = {
    "{installDir}": "Open the folder where you installed the game.",
    "{exeDir}": "Open the folder that contains the file you use to start the game.",
    "%APPDATA%": "Press Windows + R, type %APPDATA% and press Enter.",
    "%LOCALAPPDATA%": "Press Windows + R, type %LOCALAPPDATA% and press Enter.",
    "%USERPROFILE%": "Press Windows + R, type %USERPROFILE% and press Enter.",
    "%DOCUMENTS%": "Open your Documents folder.",
    "%SAVEDGAMES%": "Open Saved Games in your Windows user folder.",
    "%HOME%": "Open your home folder.",
    "%XDG_CONFIG_HOME%": "Open your settings folder (usually .config in your home folder).",
    "%XDG_DATA_HOME%": "Open your data folder (usually .local/share in your home folder).",
  };
  return locations[root] + " Then look for " + folders.join(" → ") + ".";
}

export function saveContents(files?: string[]) {
  if (!files?.length) return "PlayBound backs up selected files from this folder.";
  if (files.length === 1 && files[0] === "**/*") return "PlayBound backs up this folder and its subfolders.";
  const extensions = files.map(file => /^(?:\*\*\/)?\*(\.[\w.-]+)$/.exec(file)?.[1]);
  if (extensions.every(Boolean) && files.every(f => f.startsWith("**/") === files[0].startsWith("**/"))) {
    const endings = new Intl.ListFormat("en", {type:"disjunction"}).format(extensions as string[]);
    return "PlayBound backs up files ending in " + endings + (files[0].startsWith("**/") ? ", including those in subfolders." : ".");
  }
  return "PlayBound backs up " + files.join(", ") + "." +
    (files.some(file => file.includes("*")) ? " An asterisk (*) matches any part of a name." : "");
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
          selection: directory.child === "." ? "Look in the game’s main folder." :
            "In the folder where you installed the game, look for " + directory.child.split(/[\\/]/).join(" → ") + ". If you can’t find it, search the game folder for “" + directory.child.split(/[\\/]/).at(-1) + "”." });
      } else if (Array.isArray(directory?.preferExisting) && typeof directory.defaultRoot === "string" &&
          typeof directory.child === "string" && directory.preferExisting.every(s => typeof s === "string")) {
        const candidates = [...new Set([...directory.preferExisting, directory.defaultRoot].map(root => root + "/" + directory.child))];
        if (candidates.every(portablePath)) saves.push({ system, paths: candidates, filtered: !!files,
          included: fileList(files), selection: "If you find more than one copy, check which one the game saved most recently." });
      } else if (directory?.requires === "picked-world") {
        saves.push({ system, paths: [], filtered: true,
          selection: "Close the game. In the launcher’s save picker, choose the file or folder for the world or save slot you want to keep." });
      } else if (directory?.requires === "steam-account-root" || record(directory?.steamAccount)) {
        saves.push({ system, paths: [], filtered: true, included: fileList(files),
          selection: "Each Steam account has its own saves. Check that you’re signed in to the right one before you back up." });
      } else if (directory?.requires === "effective-retroarch") {
        saves.push({ system, paths: [], filtered: true, selection: "RetroArch names saves after your game file and the emulator you picked. To load a save, use the same game file and emulator core." });
      } else if (directory?.requires === "verified-launch-root" || directory?.requires === "luanti-worlds") {
        saves.push({ system, paths: [], filtered: true, included: fileList(files),
          selection: directory.requires === "verified-launch-root" ? "Start the game through PlayBound so the launcher can find the saves for that installation." :
            "Close your world before you back it up. If you installed the game twice, check which copy you played." });
      }
    }
    const applies = (rule: { platforms?: string[]; editions?: string[]; excludeEditions?: string[] }) =>
      (!rule.platforms?.length || rule.platforms.includes(os)) && (!rule.editions?.length || rule.editions.includes(edition)) &&
      !rule.excludeEditions?.includes(edition);
    const writers = new Set((Array.isArray(fixes?.configs) ? fixes.configs : []).filter(applies).map(c => c.writer));
    if (writers.has("hardware-defaults")) setup.push({ system, detail: "PlayBound picks graphics settings for your computer the first time you play. You can change them in the game’s graphics menu." });
    if (writers.has("seed-file") || writers.has("copy-file")) setup.push({ system, detail: "PlayBound sets up the files the game needs to start. If you change them yourself, save a copy of your settings first." });
    for (const option of Array.isArray(fixes?.options) ? fixes.options : []) {
      if (!applies(option) || !Array.isArray(option.whenOn) ||
          !option.whenOn.some(rule => applies(rule) && ["json-merge","ini-set"].includes(rule.writer))) continue;
      const label = option.kind === "framerate" ? "Frame rate" : option.kind === "widescreen" ? "Widescreen" : option.kind === "display" ? "Display" : null;
      if (label) setup.push({ system, detail: label + " issues? Check this game’s settings in the launcher." +
        (option.onlineSafe === false ? " Leave this option off for online play." : "") });
    }
    const graphics = platformValue(fixes?.graphics, os);
    if (graphics && ["dgvoodoo", "dxvk"].includes(String(graphics.wrapper)) &&
      /^(directdraw|d3d8|d3d9|d3d10|d3d11)$/.test(String(graphics.api))) {
      setup.push({ system, detail: `${graphics.wrapper === "dxvk" ? "DXVK" : "dgVoodoo"} helps your computer display the game’s ${graphics.api === "directdraw" ? "DirectDraw" : String(graphics.api).toUpperCase()} graphics. Start the game through PlayBound to use it.` });
    }
    const runners = platformValue(fixes?.compatibility, os)?.preferredRunners;
    const names = { wine: "Wine", proton: "Proton", crossover: "CrossOver", whisky: "Whisky" };
    if (Array.isArray(runners) && runners.length && runners.every(r => Object.hasOwn(names, r))) {
      setup.push({ system, detail: "To run the game, try " + runners.map(r => names[r as keyof typeof names]).join(", then ") + "." });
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
      facts.setup.push({ system: "Windows", detail: `This game needs .NET Desktop Runtime ${major}. If it’s missing, PlayBound can supply a copy for the game.` });
    if (recipe?.needsDirectDrawWrapper) facts.setup.push({ system: "Windows", detail: "Seeing a DirectDraw error? Start the game through PlayBound to use the built-in graphics fix." });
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
    "Original game": edition.installMethod === "playbound_installer" && installer?.requiresBaseDir ? "Install the original game first." :
      edition.isStandalone ? "You can play this edition on its own." : undefined,
    "Platforms": edition.platforms?.length ? edition.platforms.join(", ") :
      game.platforms?.length ? game.platforms.join(", ") + " (original game only, edition support unconfirmed)" : undefined,
    "Version": edition.version,
    "Where PlayBound can find saves": tech.saves.map(s => s.system).join(", "),
    "Controller support": edition.hasControllerSupport === undefined ? undefined :
      edition.hasControllerSupport ? "Yes" : "No",
    "Languages": edition.languages?.length ? edition.languages.join(", ") : undefined,
  };
  return { name: edition.virtual ? game.title : edition.name, href: editionPagePath(game.slug, edition), facts };
}

export function comparison(game: Game, editions: Edition[]) {
  const choices = publicEditions(game, editions).map(e => editionFacts(game, e));
  if (choices.length < 2) return;
  const rows = Object.keys(choices[0].facts).flatMap(label => {
    const values = choices.map(c => c.facts[label]?.trim() || "We don’t know yet");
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
    "Compatibility": mod.compatibility?.trim() || "We haven’t confirmed which versions of the game work with this mod.",
    "Available on": mod.platforms?.join(", "),
    "Latest version found": checked ? mod.detectedVersion : undefined,
    "Download link": held ? "We’re checking the download." : mod.versionCheckStatus === "broken" ? "We couldn’t reach the download." : checked,
    "How to start": !held && mod.launchConfig?.kind === "base-game" ? "Open the original game to play this mod." : undefined,
    "Free space for the mod": spec?.storageMB ? `${spec.storageMB} MB` : undefined,
    "Memory for the mod": spec?.ramMB ? `${spec.ramMB} MB` : undefined,
    "Video memory for the mod": spec?.vramMB ? `${spec.vramMB} MB` : undefined,
    "Processor": spec?.cpuText,
    "Graphics card": spec?.gpuText,
    "Graphics software": spec?.apis?.join(", "),
  };
  return Object.entries(fields).filter((entry): entry is [string, string] => Boolean(entry[1]));
}
