import { uniqueGames } from "./catalogCounts";
import { MB, savePlan } from "./saves/allowance";
/**
 * What the PlayBound launcher adds to a specific game, for game pages and the
 * marketing pages that count them.
 *
 * Every claim here has to be true for the game it is shown on. A badge that
 * promises cloud saves for a game with no confirmed save location is worse
 * than no badge, so each enhancement is derived from the same data the
 * launcher acts on, never from genre or tags:
 *
 *   - Catalog install recipes: `game.launcherInstall` and each edition's
 *     `installConfig.playbound_installer` (DOSBox, .NET, DirectDraw wrapper,
 *     mod loader, Mac builds, and the `fixes` object per-game fixes are
 *     moving into).
 *   - Verified PlayBound Controls profiles (`ControlProfile`), passed in by
 *     the caller because they live in their own collection.
 *   - Connect adapters (`MULTIPLAYER_ADAPTERS`), party eligibility, the
 *     party's dedicated-server recipes, and the catalog's
 *     `integrations.originalMultiplayer` (what the game shipped with).
 *   - launcherFeatureIndex.json: a generated snapshot of the per-game lists
 *     still kept in launcher code (save locations, controller config writers,
 *     the launch fix registry). launcherEnhancements.test.ts fails when it
 *     drifts from the launcher.
 *
 * Pure: no database or network access, so it is cheap to run over the whole
 * catalog for counts.
 */
import featureIndex from "@/lib/data/launcherFeatureIndex.json";
import type { Edition } from "@/lib/editionTypes";
import { LAUNCHER_INSTALL_KINDS, type LauncherInstall } from "@/lib/launcherInstall";
import { getMultiplayerAdapter } from "@/lib/multiplayer/adapters";
import { supportsLauncherParty, supportsOnlineMultiplayer } from "@/lib/multiplayer/support";
import { canUseCouch, canUseDedicated } from "@/lib/multiplayer/hostModes";
import { catalogIntegrations } from "@/lib/integrations/overlay";
import { checkInstallPlatforms } from "@/lib/integrations/installPlatforms";
import { INSTALL_PLATFORM_LABELS } from "@/lib/integrations/types";
import { pulseDirectory, supportsPulseSelection } from "@/lib/servers/pulseCoverage";
import type { Game } from "@/lib/data/types";

export const ENHANCEMENT_KEYS = [
  "party",
  "dedicated_servers",
  "multiplayer_connect",
  "pulse",
  "cloud_saves",
  "launch_fixes",
  "graphics_wrapper",
  "controller_profile",
  "controller_autoconfig",
  "runtime_setup",
  "mod_loader",
  "mac_install",
  "graphics_options",
  "hardware_defaults",
  "compatibility_preset",
  "game_options",
] as const;
export type EnhancementKey = (typeof ENHANCEMENT_KEYS)[number];

export type GameEnhancement = {
  key: EnhancementKey;
  title: string;
  detail: string;
  /**
   * Set when only some editions get this. Names are edition display names.
   * Absent means the base game (or its default edition) gets it.
   */
  editions?: string[];
  /** Set when the enhancement only works on some operating systems. */
  platforms?: string[];
  /** A conditional backup route that does not cover the store executable. */
  archiveOnly?: boolean;
};

/** Copy for the marketing pages, one line per enhancement type. */
export const ENHANCEMENT_COPY: Record<EnhancementKey, { title: string; pitch: string }> = {
  pulse: {
    title: "PlayBound Pulse",
    pitch: "While you play, Pulse slows down PlayBound downloads and cuts back on the launcher’s background tasks.",
  },
  game_options: { title: "Optional game tweaks", pitch: "Choose game-specific settings from the launcher, with descriptions of what each option changes." },
  graphics_options: { title: "Optional graphics enhancements", pitch: "Enable a game-specific graphics wrapper from its launcher page, with a simple way to turn it off." },
  hardware_defaults: { title: "Settings for your PC", pitch: "Catalog presets choose starting settings for your hardware while preserving settings you already have." },
  compatibility_preset: { title: "Compatibility presets", pitch: "Per-game presets choose an installed Wine-compatible runtime and the launch settings it needs." },
  cloud_saves: {
    title: "Cloud saves",
    pitch: "When you’re signed in, PlayBound backs up your saves each time you close the game. You can restore them after a reinstall or on another PC.",
  },
  party: {
    title: "Party",
    pitch: "Start a party, launch one of our free game servers, and automatically join a voice channel with your friends.",
  },
  dedicated_servers: {
    title: "Dedicated servers",
    pitch: "Launch a free PlayBound game server for your party in one click. It runs in the cloud, so nobody hosts from home or forwards ports.",
  },
  multiplayer_connect: {
    title: "Online multiplayer",
    pitch: "Games that shipped with only LAN or local co-op play online with friends, with no port forwarding and no typing IP addresses.",
  },
  launch_fixes: {
    title: "Launch fixes",
    pitch: "PlayBound opens the right game file and adjusts startup settings to help prevent crashes and black screens.",
  },
  graphics_wrapper: {
    title: "Graphics wrapper set up",
    pitch: "Older DirectDraw games get a dgVoodoo2 wrapper installed and configured so they render on modern Windows.",
  },
  controller_profile: {
    title: "PlayBound Controls",
    pitch: "Play keyboard-and-mouse games with a controller, using a PlayBound layout.",
  },
  controller_autoconfig: {
    title: "Controller set up for you",
    pitch: "Plug in a pad and the launcher writes its bindings into the game's own settings, so there is nothing to rebind.",
  },
  runtime_setup: {
    title: "Runtimes handled",
    pitch: "DOSBox, .NET and other runtimes a game needs are installed and wired up for you.",
  },
  mod_loader: {
    title: "Mods kept working",
    pitch: "The mod loader is re-applied before each launch, so a store update cannot silently switch your mods off.",
  },
  mac_install: {
    title: "One-click Mac install",
    pitch: "Native Mac builds install from the launcher like any other game.",
  },
};

const index = featureIndex;
const CLOUD_SAVES = new Set(index.cloudSaves);
const CONTROLLER_AUTOCONFIG = new Set(index.controllerAutoConfig);
const LAUNCH_FIXES = new Set(index.launchFixes);
const INSTALL_KINDS = new Set<string>(LAUNCHER_INSTALL_KINDS);

export const launcherFeatureIndex = index;

/**
 * Keys of the catalog `fixes` object that change how a game runs. Install
 * bookkeeping keys (exeHint, extraExePaths, storeFolderNames, modsDir,
 * uninstallSettleMs) help the launcher find a game, which is not a fix worth
 * advertising.
 */
const FIX_KEYS = ["preferExe", "args", "env", "window", "configs"] as const;

type Recipe = Partial<LauncherInstall> & {
  modLoader?: unknown;
  fixes?: Record<string, unknown> | null;
  urlMac?: string | null;
  assetPatternMac?: string | null;
};

function recipeHasFixes(recipe: Recipe | null | undefined): boolean {
  const fixes = recipe?.fixes;
  if (!fixes || typeof fixes !== "object") return false;
  return FIX_KEYS.some((key) => {
    const value = (fixes as Record<string, unknown>)[key];
    if (value == null) return false;
    if (Array.isArray(value)) return value.length > 0;
    if (typeof value === "object") return Object.keys(value).length > 0;
    return Boolean(value);
  });
}

function hasMacBuild(recipe: Recipe | null | undefined): boolean {
  return Boolean(recipe?.urlMac || recipe?.urlMacX64 || recipe?.assetPatternMac);
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function recipeFeaturePlatforms(recipe: Recipe | null | undefined, key: string): string[] {
  const value = recipe?.fixes?.[key];
  const root = record(value);
  if (!root) return [];
  const platforms = { win32: "Windows", linux: "Linux", darwin: "macOS" };
  const perPlatform = Object.keys(root).some(k => k in platforms || k === "default");
  return Object.entries(platforms).filter(([platform]) => {
    const rule = record(perPlatform ? root[platform] ?? root.default : root);
    if (!rule) return false;
    if (key === "saves") return Boolean(rule.path && rule.verified);
    if (key === "compatibility") return platform !== "win32" && Array.isArray(rule.preferredRunners) && rule.preferredRunners.length > 0;
    return key === "graphics" && ((platform === "win32" && rule.wrapper === "dgvoodoo" && rule.arch === "x86") || (platform === "linux" && rule.wrapper === "dxvk"));
  }).map(([, label]) => label);
}

function hasSaveRecipe(recipe: Recipe | null | undefined, slug: string): boolean {
  if (recipe?.fixes && Object.hasOwn(recipe.fixes, "saves")) return recipeFeaturePlatforms(recipe, "saves").length > 0;
  return CLOUD_SAVES.has(slug);
}

const freeSaves = savePlan(false);
const passSaves = savePlan(true);
const storageLimits = `Free accounts get ${freeSaves.maxAccountBytes / MB} MB of cloud storage across all games. Multi Pass includes ${passSaves.maxAccountBytes / (1024 * MB)} GB, with up to ${passSaves.maxBytes / MB} MB per backup.`;

function cloudSaveInstructions(slug: string) {
  if (["1942", "blue-revolver-demo", "marble-blast", "wings-of-dawn", "norco-act-one", "resident-evil-containment"].includes(slug)) {
    return "Open Cloud Saves in your Library and choose what to back up. When you restore, PlayBound gives you a separate copy.";
  }
  if (["poco", "minecraft", "gemrb", "veloren", "dont-starve-together"].includes(slug)) {
    return "Open Cloud Saves in your Library and link one folder. Close the game before you back it up. PlayBound restores your files to a separate folder.";
  }
  if (slug === "castlevania-revamped" || slug === "unfortunate-spacemen") {
    return "On Windows, open Cloud Saves in your Library and choose a save file. PlayBound backs it up when you close the game and restores it as a separate copy.";
  }
  return ENHANCEMENT_COPY.cloud_saves.pitch;
}

function saveRecipeNotices(recipe: Recipe | null | undefined, supportedPlatforms?: string[]): string[] {
  const root = record(recipe?.fixes?.saves);
  if (!root) return [];
  const platforms = { win32: "Windows", linux: "Linux", darwin: "macOS" };
  const perPlatform = Object.keys(root).some(k => k in platforms || k === "default");
  const normalize = (value: string) => value.toLowerCase().replace("macos", "mac").replace("os x", "mac");
  const notices = new Map<string, string[]>();
  for (const [platform, label] of Object.entries(platforms)) {
    if (supportedPlatforms?.length && !supportedPlatforms.some(p => normalize(p) === normalize(label))) continue;
    const rule = record(perPlatform ? root[platform] ?? root.default : root);
    const notice = record(rule?.path)?.notice;
    if (!rule?.path || !rule.verified || typeof notice !== "string" || !notice.trim()) continue;
    const text = notice.trim();
    notices.set(text, [...(notices.get(text) ?? []), label]);
  }
  return [...notices].map(([text, labels]) => {
    // Older catalog entries describe the engine, folder and version in one shorthand line.
    const gzdoom = text.match(/^Windows GZDoom ([\d.]+) default Saved Games folder for (.+?) only\. Portable builds and custom save paths are excluded\. Restore with the same game and engine versions\.?$/);
    if (gzdoom && labels.length === 1 && labels[0] === "Windows") {
      return `Use ${gzdoom[2]} with GZDoom ${gzdoom[1]} for both backups and restores. Keep your saves in the default Windows Saved Games folder. Portable installs and custom save folders won’t sync.`;
    }
    return `${labels.join(" / ")}: ${text}`;
  });
}

function gameOptions(recipe: Recipe | null | undefined, editionSlug: string, supportedPlatforms?: string[]) {
  const options = recipe?.fixes?.options;
  if (!Array.isArray(options)) return [];
  const applies = (rule: Record<string, unknown>, platform: string) =>
    (!Array.isArray(rule.platforms) || !rule.platforms.length || rule.platforms.includes(platform))
    && (!Array.isArray(rule.editions) || !rule.editions.length || rule.editions.includes(editionSlug))
    && (!Array.isArray(rule.excludeEditions) || !rule.excludeEditions.includes(editionSlug));
  return options.flatMap(value => {
    const option = record(value);
    if (!option || !/^[A-Za-z][A-Za-z0-9_]*$/.test(String(option.id || "")) || typeof option.label !== "string" || !option.label.trim() || !Array.isArray(option.whenOn)) return [];
    const platforms = Object.entries({ win32: "Windows", linux: "Linux", darwin: "macOS" }).filter(([p]) =>
      applies(option, p) && (option.whenOn as unknown[]).some(value => {
        const rule = record(value);
        return rule && ["json-merge", "ini-set"].includes(String(rule.writer)) && applies(rule, p);
      })).map(([, label]) => label).filter(label => !supportedPlatforms?.length || supportedPlatforms.some(p =>
        p.toLowerCase().replace("macos", "mac").replace("os x", "mac") === label.toLowerCase().replace("macos", "mac")));
    return platforms.length ? [{ label: option.label, platforms, onlineSafe: option.onlineSafe !== false }] : [];
  });
}

export type EnhancementGameInput = Pick<Game, "slug" | "title"> &
  Partial<Pick<Game, "partyLaunchable" | "features" | "tags" | "launchMethods" | "browserPlayable" | "launcherInstall" | "platforms">> & {
    multiplayer?: boolean;
    isMultiplayer?: boolean;
  };

export type EnhancementEditionInput = Pick<Edition, "slug" | "name" | "isDefault" | "virtual" | "installMethod"> & {
  installConfig?: Edition["installConfig"];
  status?: Edition["status"];
  platforms?: string[];
};

export type ControlProfileCoverage = {
  /** A verified profile applies to the whole game. */
  base: boolean;
  /** Edition slugs with their own verified profile. */
  editionSlugs: string[];
};

type Applies = { base: boolean; editions: string[] };

// The GOG executable and an archive selected with Locate are distinct paths.
// Only surface an optional archive backup for the reviewed store releases.
const reviewedArcadePages = new Map([
  ["samurai-shodown-iv-amakusas-revenge", "samurai_shodown_iv_amakusas_revenge"],
  ["the-last-blade-2", "the_last_blade_2"],
]);
const archiveDrivers = new Map(Object.entries(index.arcadeDrivers));
function archiveBackup(game: EnhancementGameInput, editions: EnhancementEditionInput[], selected?: string) {
  const recipe = game.launcherInstall;
  const page = reviewedArcadePages.get(game.slug);
  const driver = archiveDrivers.get(game.slug);
  if (!page || !driver || !recipe?.enabled || recipe.kind !== "external" ||
      recipe.url !== "https://www.gog.com/en/game/" + page ||
      !game.platforms?.some(os => os.toLowerCase() === "windows") ||
      (selected && selected !== "official") ||
      (recipe.fixes && Object.hasOwn(recipe.fixes, "saves")) ||
      editions.some(ed => !ed.virtual || Object.hasOwn(playboundRecipe(ed)?.fixes ?? {}, "saves"))) return;
  return `Windows arcade version only. In the launcher, choose Locate and select your own ${driver}.zip. After you play through PlayBound’s RetroArch, Cloud Saves can back up FinalBurn Neo’s game memory and individual memory card when present. Restore with the same archive and core. The GOG executable, shared cards and emulator save states are excluded.`;
}

function collect(
  game: EnhancementGameInput,
  editions: EnhancementEditionInput[],
  gameTest: () => boolean,
  editionTest: (edition: EnhancementEditionInput) => boolean
): Applies | null {
  // Tests run lazily and stop at the first scope that applies, so a test with
  // side effects (runtime names) only records what the shown scope gets.
  if (gameTest()) return { base: true, editions: [] };
  const live = editions.filter((e) => e.status !== "archived" && e.status !== "deprecated");
  // The default edition is the base game as far as a reader is concerned.
  if (live.some((e) => (e.isDefault || e.virtual) && editionTest(e))) return { base: true, editions: [] };
  const named = live.filter((e) => !e.isDefault && !e.virtual && editionTest(e)).map((e) => e.name);
  return named.length ? { base: false, editions: [...new Set(named)] } : null;
}

function playboundRecipe(edition: EnhancementEditionInput): Recipe | null {
  return (edition.installConfig?.playbound_installer as Recipe | undefined) ?? null;
}

function push(
  out: GameEnhancement[],
  key: EnhancementKey,
  applies: Applies | null,
  detail: string,
  extra: Partial<GameEnhancement> = {}
) {
  if (!applies) return;
  out.push({
    key,
    title: ENHANCEMENT_COPY[key].title,
    detail,
    ...(applies.base ? {} : { editions: applies.editions }),
    ...extra,
  });
}

type OriginalMultiplayer = "online" | "lan" | "local";

/**
 * How the game gets online, for a game that shipped with only LAN or local
 * play. Null when PlayBound has no way to put it online.
 */
function onlineMultiplayerDetail(slug: string, title: string, original: Exclude<OriginalMultiplayer, "online">): string | null {
  const type = getMultiplayerAdapter(slug).adapterType;
  const shipped = original === "lan" ? `${title} shipped with LAN play only.` : `${title} was made for players on one couch.`;
  if (type === "virtual-lan") return `${shipped} Your party shares one private network, so its LAN mode works over the internet with no port forwarding.`;
  if (type === "managed-server") return `${shipped} Your party gets a server online and everyone is launched straight into it.`;
  if (type === "direct-ip") return `${shipped} Host a game and friends join from their own PCs in one click, with no IP addresses to type.`;
  if (type === "playbound-native") return `${shipped} Share a room code and everyone is in.`;
  if (canUseCouch(slug)) return `${shipped} The host's game streams to friends, who play over the internet with their own controllers.`;
  return null;
}

/** What a game shipped with, from its catalog entry. Unset reads as "online": no claim. */
export function originalMultiplayer(slug: string): OriginalMultiplayer | null {
  return catalogIntegrations(slug)?.originalMultiplayer ?? null;
}

function partyDetail(hostable: boolean): string {
  return hostable
    ? "Start a party, launch one of our free game servers, and automatically join a voice channel with your friends."
    : "Start a party, launch the game together, and automatically join a voice channel with your friends.";
}

// Check one launch route at a time. A working parent or sibling must not turn
// a browser link, a bare store handoff or an unavailable build into a session.
function pulsePlatforms(game: EnhancementGameInput, edition?: EnhancementEditionInput) {
  if (edition?.status && edition.status !== "active") return [];
  const platforms = edition?.platforms?.length ? edition.platforms : game.platforms;
  const ownInstall = edition && !edition.virtual;
  const managedCore = game.slug === "mrboom" && edition?.slug === "retroarch";
  if (ownInstall && !managedCore) {
    if (edition.installMethod !== "playbound_installer" && edition.installMethod !== "steam") return [];
    if (edition.installMethod === "playbound_installer" && !INSTALL_KINDS.has(edition.installConfig?.playbound_installer?.kind ?? "")) return [];
  } else if (!ownInstall) {
    if (!game.launcherInstall?.enabled || !INSTALL_KINDS.has(game.launcherInstall.kind)) return [];
    if ((game.browserPlayable || game.launchMethods) && !game.launchMethods?.includes("install")) return [];
  }
  const routes = ownInstall
    ? checkInstallPlatforms({ slug: game.slug, platforms }, [edition])
    : checkInstallPlatforms({ slug: game.slug, platforms, launcherInstall: game.launcherInstall });
  return routes.flatMap(({ platform, status, locateOnly }) =>
    status === "live" && !locateOnly && (platform === "windows" || platform === "linux" || platform === "macos")
      ? [INSTALL_PLATFORM_LABELS[platform]] : []);
}

function pulseEnhancement(
  game: EnhancementGameInput,
  primary?: EnhancementEditionInput,
  alternatives: EnhancementEditionInput[] = [],
  editionSlug = primary?.slug,
): GameEnhancement | undefined {
  const platforms = pulsePlatforms(game, primary);
  // As with collect(), name editions only if the default lacks the feature.
  const routes = platforms.length
    ? [{ slug: editionSlug, platforms, name: game.title }]
    : alternatives.filter(e => e !== primary).map(e => ({
        slug: e.slug, platforms: pulsePlatforms(game, e), name: e.name,
      })).filter(route => route.platforms.length);
  if (!routes.length) return;

  const selection = routes.filter(route => supportsPulseSelection(game.slug, route.slug));
  let detail = ENHANCEMENT_COPY.pulse.pitch;
  if (selection.length) {
    const servers = selection.some(route => pulseDirectory(game.slug, route.slug)) ? "compatible public servers" : "public rooms hosted by PlayBound";
    const scope = selection.length < routes.length ? ` in ${selection.map(route => route.name).join(", ")}` : "";
    detail += ` When you click Play Online${scope}, Pulse can compare response times to choose among ${servers}.`;
  }
  return {
    key: "pulse", title: ENHANCEMENT_COPY.pulse.title, detail,
    platforms: [...new Set(routes.flatMap(route => route.platforms))],
    ...(platforms.length ? {} : { editions: routes.map(route => route.name) }),
  };
}

type GameEnhancementInput = {
  game: EnhancementGameInput;
  editions?: EnhancementEditionInput[];
  controlProfiles?: ControlProfileCoverage | null;
  editionSlug?: string;
};

export function deriveGameEnhancements(input: GameEnhancementInput): GameEnhancement[] {
  const { game, editions = [], editionSlug } = input;
  const primary = editionSlug ? editions.find(e => e.slug === editionSlug)
    : editions.find(e => e.isDefault && (!e.status || e.status === "active")) ?? editions.find(e => e.virtual);
  return deriveEnhancements(input, pulseEnhancement(game, primary, editionSlug ? [] : editions, editionSlug));
}

function deriveEnhancements(input: GameEnhancementInput, pulse?: GameEnhancement): GameEnhancement[] {
  const { game } = input;
  const editions = input.editions ?? [];
  const gameRecipe = (game.launcherInstall as Recipe | undefined) ?? null;
  const installable = Boolean(gameRecipe?.enabled) || editions.some((e) => e.installMethod === "playbound_installer");
  const out: GameEnhancement[] = [];

  // Playing together leads the section: party, servers, then online play we add.
  const liveEditions = editions.filter((e) => e.status !== "archived" && e.status !== "deprecated");
  const partyGame = { ...game, editions: liveEditions as never } as Parameters<typeof supportsLauncherParty>[0];
  const hosting = collect(
    game,
    editions,
    () => canUseDedicated(game.slug, input.editionSlug ?? null),
    (e) => canUseDedicated(game.slug, e.slug)
  );
  if (supportsLauncherParty(partyGame)) {
    push(out, "party", { base: true, editions: [] }, partyDetail(Boolean(hosting)));
  }
  push(
    out,
    "dedicated_servers",
    hosting,
    `Launch a free PlayBound server for ${game.title} from your party in one click. It runs in the cloud, so nobody hosts from home or forwards ports.`
  );
  const original = originalMultiplayer(game.slug);
  const mpDetail = original && original !== "online" ? onlineMultiplayerDetail(game.slug, game.title, original) : null;
  if (mpDetail && (supportsOnlineMultiplayer(game) || canUseCouch(game.slug))) {
    push(out, "multiplayer_connect", { base: true, editions: [] }, mpDetail);
  }

  if (pulse) out.push(pulse);

  const baseOptions = gameOptions(gameRecipe, input.editionSlug ?? "official", game.platforms);
  const editionOptions = editions.filter(e => e.status !== "archived" && e.status !== "deprecated").map(e => ({
    edition: e,
    options: gameOptions({ fixes: { ...gameRecipe?.fixes, ...playboundRecipe(e)?.fixes } }, e.slug, e.platforms?.length ? e.platforms : game.platforms),
  })).filter(e => e.options.length);
  const defaultOptions = editionOptions.find(e => e.edition.isDefault || e.edition.virtual);
  const options = baseOptions.length ? baseOptions : defaultOptions?.options ?? editionOptions.flatMap(e => e.options);
  if (options.length) {
    const labels = [...new Set(options.map(o => o.label))];
    push(out, "game_options", { base: Boolean(baseOptions.length || defaultOptions), editions: editionOptions.map(e => e.edition.name) },
      `Choose ${labels.slice(0, 3).join(", ")}${labels.length > 3 ? " and more" : ""} from the launcher's game page. These tweaks are optional.${options.some(o => !o.onlineSafe) ? " Some are marked unsuitable for online play." : ""}`,
      { platforms: [...new Set(options.flatMap(o => o.platforms))] });
  }

  const slugOrEdition = (set: Set<string>) =>
    collect(game, editions, () => set.has(game.slug), (e) => set.has(e.slug));
  const scopeRecipes = (applies: Applies | null, baseMatches: boolean) => applies?.base && baseMatches ? [gameRecipe]
    : editions.filter(e => e.status !== "archived" && e.status !== "deprecated" && (applies?.base ? e.isDefault || e.virtual : applies?.editions.includes(e.name))).map(playboundRecipe);
  // SaveData keys legacy locations by the parent game, never by edition slug.
  // Merge catalog overrides first so a base opt-out cannot reappear via an alias.
  const saveApplies = collect(game, editions, () => hasSaveRecipe(gameRecipe, game.slug), e => {
    const recipe = playboundRecipe(e);
    return hasSaveRecipe({ ...recipe, fixes: { ...gameRecipe?.fixes, ...recipe?.fixes } }, game.slug);
  });
  const savePlatforms = [...new Set(scopeRecipes(saveApplies, hasSaveRecipe(gameRecipe, game.slug)).flatMap(r => recipeFeaturePlatforms(r, "saves")))];
  const saveNotices = saveApplies?.base && hasSaveRecipe(gameRecipe, game.slug)
    ? saveRecipeNotices(gameRecipe, game.platforms)
    : editions.filter(e => e.status !== "archived" && e.status !== "deprecated"
      && (saveApplies?.base ? e.isDefault || e.virtual : saveApplies?.editions.includes(e.name)))
      .flatMap(e => saveRecipeNotices({ fixes: { ...gameRecipe?.fixes, ...playboundRecipe(e)?.fixes } }, e.platforms?.length ? e.platforms : game.platforms)
        .map(notice => `${e.name} — ${notice}`));

  const arcade = !saveApplies && archiveBackup(game, editions, input.editionSlug);
  if (arcade) {
    push(out, "cloud_saves", { base: true, editions: [] }, arcade + "\n\n" + storageLimits,
      { title: "Cloud saves · Arcade only", platforms: ["Windows"], archiveOnly: true });
  } else {
    push(
      out,
      "cloud_saves",
      saveApplies,
      [cloudSaveInstructions(game.slug), storageLimits, ...new Set(saveNotices)].join("\n\n"),
      savePlatforms.length ? { platforms: savePlatforms } : {}
    );
  }

  for (const [key, field] of [["graphics_options", "graphics"], ["compatibility_preset", "compatibility"]] as const) {
    const applies = collect(game, editions,
      () => recipeFeaturePlatforms(gameRecipe, field).length > 0,
      e => recipeFeaturePlatforms(playboundRecipe(e), field).length > 0);
    const recipes = scopeRecipes(applies, recipeFeaturePlatforms(gameRecipe, field).length > 0);
    push(out, key, applies, ENHANCEMENT_COPY[key].pitch, { platforms: [...new Set(recipes.flatMap(r => recipeFeaturePlatforms(r, field)))] });
  }
  const tuned = (r: Recipe | null | undefined) => Array.isArray(r?.fixes?.configs) && r.fixes.configs.some((rule: unknown) => record(rule)?.writer === "hardware-defaults");
  const tuningApplies = collect(game, editions, () => tuned(gameRecipe), e => tuned(playboundRecipe(e)));
  const tuningPlatforms = scopeRecipes(tuningApplies, tuned(gameRecipe)).flatMap(r => {
    const rules = Array.isArray(r?.fixes?.configs) ? r.fixes.configs : [];
    return rules.filter((rule: unknown) => record(rule)?.writer === "hardware-defaults").flatMap((rule: unknown) => {
      const platforms = record(rule)?.platforms;
      return (Array.isArray(platforms) && platforms.length ? platforms : ["win32", "linux", "darwin"])
        .map(p => ({ win32: "Windows", linux: "Linux", darwin: "macOS" })[p as "win32" | "linux" | "darwin"]).filter(Boolean);
    });
  });
  push(out, "hardware_defaults", tuningApplies, ENHANCEMENT_COPY.hardware_defaults.pitch, { platforms: [...new Set(tuningPlatforms)] });

  push(
    out,
    "launch_fixes",
    collect(
      game,
      editions,
      () => LAUNCH_FIXES.has(game.slug) || recipeHasFixes(gameRecipe),
      (e) => LAUNCH_FIXES.has(e.slug) || recipeHasFixes(playboundRecipe(e))
    ),
    ENHANCEMENT_COPY.launch_fixes.pitch
  );

  push(
    out,
    "graphics_wrapper",
    collect(
      game,
      editions,
      () => Boolean(gameRecipe?.needsDirectDrawWrapper),
      (e) => Boolean(playboundRecipe(e)?.needsDirectDrawWrapper)
    ),
    "Installs and configures the dgVoodoo2 DirectDraw wrapper beside the game, so its old graphics code renders on modern Windows without admin rights.",
    { platforms: ["Windows"] }
  );

  const profiles = input.controlProfiles;
  if (profiles && (profiles.base || profiles.editionSlugs.length)) {
    const editionSet = new Set(profiles.editionSlugs);
    push(
      out,
      "controller_profile",
      collect(game, editions, () => profiles.base || editionSet.has("official"), (e) => editionSet.has(e.slug)),
      `A PlayBound Controls profile maps your controller to ${game.title}'s keyboard and mouse controls. Switch it on from the launch screen.`,
      { platforms: ["Windows"] }
    );
  }

  push(
    out,
    "controller_autoconfig",
    slugOrEdition(CONTROLLER_AUTOCONFIG),
    `Plug in a controller and the launcher writes its bindings into ${game.title}'s own settings the first time, and leaves them alone if you rebind anything yourself.`
  );

  const runtimes = new Set<string>();
  const addRuntimes = (recipe: Recipe | null | undefined): boolean => {
    const found: string[] = [];
    if (recipe?.needsDosBox) found.push("DOSBox");
    if (recipe?.needsDotNetMajor) found.push(`.NET ${recipe.needsDotNetMajor}`);
    found.forEach((name) => runtimes.add(name));
    return found.length > 0;
  };
  const runtimeApplies = collect(
    game,
    editions,
    () => addRuntimes(gameRecipe),
    (e) => addRuntimes(playboundRecipe(e))
  );
  if (runtimeApplies && runtimes.size) {
    const list = [...runtimes].sort();
    push(
      out,
      "runtime_setup",
      runtimeApplies,
      `${list.join(" and ")} ${list.length === 1 ? "is" : "are"} installed and configured for you. No separate download or setup.`
    );
  }

  push(
    out,
    "mod_loader",
    collect(game, editions, () => Boolean(gameRecipe?.modLoader), (e) => Boolean(playboundRecipe(e)?.modLoader)),
    "The launcher applies the community mod loader after install and checks it again before every launch, because a store update can restore the original files and switch your mods off."
  );

  if (installable) {
    push(
      out,
      "mac_install",
      collect(
        game,
        editions,
        () => Boolean(gameRecipe?.enabled) && hasMacBuild(gameRecipe),
        (e) => e.installMethod === "playbound_installer" && hasMacBuild(playboundRecipe(e))
      ),
      `The native Mac build of ${game.title} installs and launches from the PlayBound launcher in one click.`,
      { platforms: ["macOS"] }
    );
  }

  return out;
}

/** Features of one selected edition, using the launcher's catalog override rules. */
export function deriveEditionEnhancements(input: {
  game: EnhancementGameInput;
  edition: EnhancementEditionInput;
  controlProfiles?: ControlProfileCoverage | null;
}): GameEnhancement[] {
  const { game, edition, controlProfiles } = input;
  if (edition.status === "archived" || edition.status === "deprecated") return [];
  const pulse = pulseEnhancement(game, edition);
  if (!edition.virtual && edition.installMethod !== "playbound_installer") return pulse ? [pulse] : [];
  const base = game.launcherInstall as Recipe | undefined;
  const selected = edition.virtual ? base : playboundRecipe(edition);
  const fixes = { ...base?.fixes, ...selected?.fixes };
  // Match the launcher's rule-level edition filters as well as its key-level merge.
  for (const key of ["configs", "args", "env", "preferExe"]) {
    if (Array.isArray(fixes[key])) fixes[key] = fixes[key].filter((value: unknown) => {
      const rule = record(value);
      return (!Array.isArray(rule?.editions) || !rule.editions.length || rule.editions.includes(edition.slug))
        && (!Array.isArray(rule?.excludeEditions) || !rule.excludeEditions.includes(edition.slug));
    });
  }
  const list = deriveEnhancements({
    editionSlug: edition.slug,
    game: { ...game, title: edition.name, platforms: edition.platforms?.length ? edition.platforms : game.platforms, launcherInstall: { ...selected, enabled: edition.virtual ? base?.enabled : Boolean(selected), fixes } as LauncherInstall },
    controlProfiles: controlProfiles ? { base: controlProfiles.base || controlProfiles.editionSlugs.includes(edition.slug), editionSlugs: [] } : null,
  }, pulse);
  // Parent connect adapters do not prove support for a particular edition.
  const editionPlatforms = edition.platforms?.length ? edition.platforms : game.platforms;
  return list.filter(e => e.key !== "multiplayer_connect" && (!e.archiveOnly || edition.virtual)).flatMap(e => {
    if (!e.platforms?.length || !editionPlatforms?.length) return [e];
    const supported = new Set(editionPlatforms.map(p => p.toLowerCase().replace("macos", "mac").replace("os x", "mac")));
    const platforms = e.platforms.filter(p => supported.has(p.toLowerCase().replace("macos", "mac")));
    return platforms.length ? [{ ...e, platforms }] : [];
  });
}

/** Counts per enhancement across a set of games, for the marketing pages. */
export function countEnhancements(perGame: GameEnhancement[][]): Record<EnhancementKey, number> {
  const counts = Object.fromEntries(ENHANCEMENT_KEYS.map((k) => [k, 0])) as Record<EnhancementKey, number>;
  for (const list of perGame) {
    for (const key of new Set(list.map((e) => e.key))) counts[key] += 1;
  }
  return counts;
}

export type EnhancementSummary = {
  key: EnhancementKey;
  title: string;
  pitch: string;
  count: number;
  /** A few games that have it, for links. */
  examples: { slug: string; title: string }[];
};

/**
 * Per-enhancement totals over a set of games (normally the published
 * catalog), with a few example games each. Types with no games are left out,
 * so a page never advertises a feature at "0 games".
 */
export function summarizeCatalogEnhancements(
  games: EnhancementGameInput[],
  editionsByGame: Map<string, EnhancementEditionInput[]>,
  controlCoverage: Record<string, ControlProfileCoverage> = {},
  examplesPerKey = 4
): EnhancementSummary[] {
  const perKey = new Map<EnhancementKey, { slug: string; title: string }[]>();
  for (const game of uniqueGames(games)) {
    const list = deriveGameEnhancements({
      game,
      editions: editionsByGame.get(game.slug) ?? [],
      controlProfiles: controlCoverage[game.slug] ?? null,
    });
    for (const key of new Set(list.map((e) => e.key))) {
      const bucket = perKey.get(key) ?? [];
      bucket.push({ slug: game.slug, title: game.title });
      perKey.set(key, bucket);
    }
  }
  return ENHANCEMENT_KEYS.filter((key) => (perKey.get(key)?.length ?? 0) > 0).map((key) => {
    const bucket = perKey.get(key)!;
    return {
      key,
      ...ENHANCEMENT_COPY[key],
      count: bucket.length,
      examples: bucket.slice(0, examplesPerKey),
    };
  });
}
