/**
 * Per-game launch fixes, stored in the catalog.
 *
 * A game's launcherInstall.fixes (or an edition's
 * installConfig.playbound_installer.fixes, which is layered over the game's)
 * tells the PlayBound launcher what to do for that game: which binary to
 * prefer, which arguments and environment to add, which config file to seed or
 * patch, where its mods go. The launcher applies it with a fixed set of
 * actions in launcher/services/launchFixes/catalogFixes.js, so a new fix is a
 * catalog edit, not a launcher release.
 *
 * New per-game fixes go here, in the game's catalog entry, not in launcher
 * code. Paths may use %APPDATA%, %LOCALAPPDATA%, %DOCUMENTS%, %USERPROFILE%,
 * %ProgramFiles%, %ProgramFiles(x86)%, {exeDir}, {installDir} and
 * {steamLibrary}. Platforms use Node's names: win32, darwin, linux.
 *
 * Keys must match /^[A-Za-z][A-Za-z0-9_]*$/ (the catalog wave refuses others),
 * which is why env is a list of { name, value } rather than a map.
 */
import { z } from "zod";

const PLATFORMS = ["win32", "darwin", "linux"] as const;
export type LaunchFixPlatform = (typeof PLATFORMS)[number];

const platformList = z.array(z.enum(PLATFORMS)).max(3).optional();
const editionList = z.array(z.string().trim().min(1).max(100)).max(20).optional();
const shortText = z.string().trim().min(1).max(400);
const regexText = z.string().trim().max(200).refine((value) => {
  try { new RegExp(value); return true; } catch { return false; }
}, "Must be a valid regular expression");

/** A value given once, or per platform with an optional default. */
function perPlatform<T extends z.ZodTypeAny>(inner: T) {
  return z.union([
    inner,
    z
      .object({ win32: inner.optional(), darwin: inner.optional(), linux: inner.optional(), default: inner.optional() })
      .strict(),
  ]);
}

const pathOrPaths = z.union([shortText, z.array(shortText).min(1).max(10)]);
const filteredRelative = z.string().min(1).max(250).refine(v => !/[\\:\0]/.test(v) && v.split("/").every(p => p && p !== "." && p !== ".."), "Use relative save paths without traversal");
const ancestorSavePath = z.object({
  ancestor: z.literal("{exeDir}"),
  marker: z.string().min(1).max(250).refine(v => !/[:*?\[\]{}\0]/.test(v) &&
    v.split(/[\\/]/).every(p => p && p !== "." && p !== ".." && !/[. ]$/.test(p)), "Use an exact relative marker path"),
  child: z.union([z.literal("."), filteredRelative.refine(v => !/[*?]/.test(v), "Use an exact child directory")]),
  maxParents: z.number().int().min(0).max(4).optional(),
}).strict();
const preferredRootSavePath = z.object({
  preferExisting: z.array(shortText).min(1).max(10),
  defaultRoot: shortText,
  child: filteredRelative.refine(v => !/[*?]/.test(v), "Use an exact child directory"),
}).strict();
// Unknown selector objects fail closed in older launchers. Keep this wrapper
// non-nested, matching saveLocations.savePathCandidates.
const steamAccountSavePath = z.object({
  steamAccount: z.object({
    appId: z.string().regex(/^[1-9]\d{0,9}$/).refine(v => Number(v) <= 0xffffffff, "Use a uint32 Steam app ID"),
    child: z.string().min(1).max(250).refine(v => v.split("/").every(p => /^[A-Za-z0-9_-]+$/.test(p)), "Use exact Steam save directory segments"),
  }).strict(),
}).strict();
const verifiedRootRelative = z.string().min(1).max(250).refine(v => !/[:*?\[\]{}\0]/.test(v) &&
  v.split(/[\\/]/).every(p => p && p !== "." && p !== ".." && !/[. ]$/.test(p)), "Use exact relative path segments");
const steamAccountRootSavePath = z.object({
  requires: z.literal("steam-account-root"),
  path: z.object({
    appId: z.string().regex(/^[1-9]\d{0,9}$/).refine(v => Number(v) <= 0xffffffff, "Use a uint32 Steam app ID"),
    location: z.object({
      root: z.enum(["local-low", "local-app-data"]),
      path: z.string().min(1).max(250).refine(v => v.split("/").every(p => /^[A-Za-z0-9][A-Za-z0-9 _-]*$/.test(p) && !p.endsWith(" ")), "Use exact relative directory segments"),
    }).strict(),
  }).strict().refine(({ appId, location }) =>
    location.root === "local-low" ||
    (appId === "1623730" && location.path === "Pal/Saved/SaveGames") ||
    (appId === "526870" && location.path === "FactoryGame/Saved/SaveGames"),
    "Unsupported Steam local data directory"),
}).strict();
const verifiedLaunchRootSavePath = z.object({
  requires: z.literal("verified-launch-root"),
  path: z.object({
    marker: verifiedRootRelative,
    config: verifiedRootRelative,
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
    child: verifiedRootRelative,
    maxParents: z.number().int().min(0).max(4),
    launchContract: z.literal("xr-engine-default"),
  }).strict(),
}).strict();
const juliusSavePath = z.object({
  requires: z.literal("julius-root"),
  path: z.union([z.object({
    version: z.literal("1.8.0"),
    platform: z.enum(["win32", "linux"]),
    executableSha256: z.string().regex(/^[a-f0-9]{64}$/),
  }).strict(), z.object({
    version: z.literal("1.8.0"), platform: z.literal("darwin"),
    executableSha256: z.string().regex(/^[a-f0-9]{64}$/),
    infoPlistSha256: z.string().regex(/^[a-f0-9]{64}$/),
    sdlSha256: z.string().regex(/^[a-f0-9]{64}$/),
  }).strict()]),
}).strict();
const syndwarsSavePath = z.object({
  requires: z.literal("syndwars-root"),
  path: z.object({
    version: z.literal("0.3.8.3283"),
    platform: z.literal("win32"),
    executableSha256: z.string().regex(/^[a-f0-9]{64}$/),
  }).strict(),
}).strict();
const bioCrisisSavePath = z.object({ requires: z.literal("bio-crisis-save-root") }).strict();
const solarusSavePath = z.object({
  requires: z.literal("solarus-root"),
  path: z.object({
    version: z.literal(1), platform: z.literal("win32"),
    executableSha256: z.string().regex(/^[a-f0-9]{64}$/),
    runtimeTreeSha256: z.string().regex(/^[a-f0-9]{64}$/),
    questTreeSha256: z.string().regex(/^[a-f0-9]{64}$/),
    questDatSha256: z.string().regex(/^[a-f0-9]{64}$/),
    writeDir: z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/),
  }).strict(),
}).strict();
const capabilitySavePath = z.object({
  requires: z.enum(["native-runtime", "quake-cvars", "json-fields"]),
  path: z.union([pathOrPaths, ancestorSavePath, preferredRootSavePath]),
}).strict();
// The managed runtime derives the exact save filenames from the launched ROM.
// Catalog recipes select an identity only, never a directory or wildcard.
const effectiveRetroArchSavePath = z.object({
  requires: z.literal("effective-retroarch"),
  path: z.discriminatedUnion("core", [
    z.object({ core: z.literal("gambatte") }).strict(),
    z.object({ core: z.literal("fbneo"), driverName: z.string().min(1).max(64).regex(/^[a-z0-9_]+$/) }).strict(),
  ]),
}).strict();
// Luanti owns its projection; no catalog file glob or transform may bypass it.
const luantiWorldSaveSelector = z.object({
  requires: z.literal("luanti-worlds"),
  path: z.object({
    version: z.literal(1),
    distribution: z.literal("luanti-5.18.1-win64-zip"),
  }).strict(),
}).strict();
const pickedWorldSavePath = z.object({
  directory: z.object({
    requires: z.literal("picked-world"),
    game: z.enum(["1942","blue-revolver-demo","poco","freetrain","openciv3","grand-theft-auto-v-legacy","shock-troopers","castlevania-revamped","unfortunate-spacemen","veloren","gemrb","minecraft","dont-starve-together","marble-blast","norco-act-one","wings-of-dawn","resident-evil-containment"]),
  }).strict(),
  notice: z.string().trim().max(300),
}).strict();
const luantiWorldSavePath = z.object({
  directory: luantiWorldSaveSelector,
  notice: z.string().trim().max(300).optional(),
}).strict();
const springSavePath = z.object({
  directory: z.object({ requires: z.literal("spring-pairs"), game: z.enum(["Beyond All Reason", "Zero-K"]) }).strict(),
  files: z.tuple([z.literal("*.lua"), z.literal("*.ssf"), z.literal("*.slsf")]),
  notice: z.string().trim().max(300).optional(),
}).strict();
const ut99SavePath = z.object({
  directory: z.object({
    requires: z.literal("ut99-ladder"),
    path: z.literal("{installDir}/System"),
  }).strict(),
  files: z.tuple([z.literal("User.ini")]),
  notice: z.string().trim().max(300).optional(),
}).strict();
const sauerbratenSavePath = z.object({
  directory: z.object({
    requires: z.literal("sauerbraten-scores"),
    path: z.enum(["%DOCUMENTS%/My Games/Sauerbraten","%HOME%/.sauerbraten"]),
  }).strict(),
  files: z.tuple([z.literal("config.cfg")]),
  notice: z.string().trim().max(300).optional(),
}).strict();
const campaignSavePath = z.object({
  directory: z.object({
    requires: z.literal("xonotic-campaign"),
    path: z.enum(["%SAVEDGAMES%/xonotic/data/data","%HOME%/.xonotic/data/data","%HOME%/Library/Application Support/xonotic/data/data"]),
  }).strict(),
  files: z.tuple([z.literal("campaign.cfg")]),
  notice: z.string().trim().max(300).optional(),
}).strict();
const filteredSavePath = z.object({
  directory: z.union([pathOrPaths, ancestorSavePath, preferredRootSavePath, capabilitySavePath, steamAccountSavePath, steamAccountRootSavePath, verifiedLaunchRootSavePath, juliusSavePath, syndwarsSavePath, bioCrisisSavePath, solarusSavePath]),
  notice: z.string().trim().max(300).optional(),
  files: z.array(filteredRelative).min(1).max(50),
  xml: z.array(z.object({
    file: filteredRelative.refine(v => !/[*?]/.test(v), "XML file must be exact"),
    element: z.string().regex(/^[A-Za-z_][\w.-]*$/),
    attributes: z.array(z.object({ name: z.string().regex(/^[A-Za-z_][\w.-]*$/), value: z.string().max(100) }).strict()).min(1).max(30),
  }).strict()).max(10).optional(),
  quakeCvars: z.array(z.object({
    file: filteredRelative.refine(v => !/[*?]/.test(v), "Quake config file must be exact"),
    names: z.array(z.string().regex(/^[A-Za-z_][A-Za-z0-9_]{0,63}$/)).min(1).max(50)
      .refine(names => new Set(names.map(n => n.toLowerCase())).size === names.length, "Quake cvars must be unique"),
  }).strict()).min(1).max(10).optional(),
  jsonFields: z.array(z.object({
    file: filteredRelative.refine(v => !/[*?]/.test(v), "JSON file must be exact"),
    fields: z.array(z.object({
      path: z.array(z.string().min(1).max(160).refine(k => !/[\x00-\x1f*?]/.test(k) &&
        !["__proto__", "prototype", "constructor"].includes(k), "Use literal JSON keys")).min(1).max(8),
      type: z.enum(["boolean", "number", "string"]),
    }).strict()).min(1).max(256).superRefine((fields, ctx) => {
      for (let i = 0; i < fields.length; i++) {
        for (let j = i + 1; j < fields.length; j++) {
          const a = fields[i].path, b = fields[j].path;
          if (a.slice(0, Math.min(a.length, b.length)).every((key, index) => key === b[index])) {
            ctx.addIssue({ code: z.ZodIssueCode.custom, message: "JSON fields must not overlap or repeat" });
          }
        }
      }
    }),
  }).strict()).min(1).max(10).optional(),
}).strict().superRefine((filter, ctx) => {
  if (typeof filter.directory === "object" && !Array.isArray(filter.directory) &&
      "requires" in filter.directory && filter.directory.requires === "solarus-root" &&
      (JSON.stringify(filter.files) !== JSON.stringify(["save1.dat", "save2.dat", "save3.dat"]) || filter.xml || filter.quakeCvars || filter.jsonFields)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Solarus supports only its reviewed untransformed save slots" });
  }
  if (typeof filter.directory === "object" && !Array.isArray(filter.directory) &&
      "requires" in filter.directory && filter.directory.requires === "bio-crisis-save-root" &&
      (JSON.stringify(filter.files) !== JSON.stringify(["savedat*.dat", "sbattle.dat", "clears.dat"]) || filter.xml || filter.quakeCvars || filter.jsonFields)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "BioCrisis supports only its reviewed untransformed progress files" });
  }
  if (typeof filter.directory === "object" && !Array.isArray(filter.directory) &&
      "requires" in filter.directory && ["julius-root", "syndwars-root"].includes(filter.directory.requires) &&
      (filter.files.length !== 1 || filter.files[0] !== "*.sav" || filter.xml || filter.quakeCvars || filter.jsonFields)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "This runtime supports only its untransformed *.sav payload" });
  }
  if (filter.quakeCvars?.length && (typeof filter.directory !== "object" || Array.isArray(filter.directory) ||
      !("requires" in filter.directory) || filter.directory.requires !== "quake-cvars")) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Quake cvar filters require the quake-cvars capability selector" });
  }
  const transformed = new Set((filter.xml || []).map(r => r.file.toLowerCase()));
  for (const rule of filter.quakeCvars || []) {
    const file = rule.file.toLowerCase();
    if (transformed.has(file) || !filter.files.some(f => f.toLowerCase() === file)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Quake config must be explicitly selected with exactly one transform" });
    }
    transformed.add(file);
  }
  if (filter.jsonFields?.length && (typeof filter.directory !== "object" || Array.isArray(filter.directory) ||
      !("requires" in filter.directory) || filter.directory.requires !== "json-fields")) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "JSON fields require the json-fields capability selector" });
  }
  for (const rule of filter.jsonFields || []) {
    const file = rule.file.toLowerCase();
    if (transformed.has(file) || !filter.files.some(f => f.toLowerCase() === file)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "JSON file must be explicitly selected with exactly one transform" });
    }
    transformed.add(file);
  }
});
const savePath = z.union([pathOrPaths, z.object({
  parents: pathOrPaths,
  child: shortText.refine(v => !/[:\0]/.test(v) && v.split(/[\\/]/).every(part => part && part !== "." && part !== ".."), "Use a relative child directory without traversal"),
  newestChildMatching: regexText.refine(v => v.length > 0, "A directory pattern is required").optional(),
}).strict(), ancestorSavePath, preferredRootSavePath, capabilitySavePath, steamAccountSavePath, steamAccountRootSavePath, verifiedLaunchRootSavePath, effectiveRetroArchSavePath, pickedWorldSavePath, luantiWorldSavePath, campaignSavePath, sauerbratenSavePath, ut99SavePath, springSavePath, filteredSavePath]);

/** The config writers the launcher knows. Keep in step with launcher/services/launchFixes/writers.js. */
export const LAUNCH_FIX_WRITERS = [
  "hardware-defaults",
  "seed-file",
  "copy-file",
  "json-merge",
  "ini-set",
  "text-line",
  "openbor-cfg",
  "openbor-pak-replace",
  "openciv3-display",
  "unknown-horizons-display",
  "outrun-window-size",
  "renegade-x-prepare",
] as const;

const jsonValue: z.ZodType<unknown> = z.lazy(() =>
  z.union([
    z.string().max(2000),
    z.number(),
    z.boolean(),
    z.null(),
    z.array(jsonValue).max(100),
    z.record(z.string().regex(/^[A-Za-z][A-Za-z0-9_]*$/), jsonValue),
  ])
);

const xmlSettingsName = z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,79}$/).refine(name => name !== "xmlns");
const xmlSettingsValue = z.union([z.string().max(2000).refine(text => ![...text].some(c => {
  const n = c.codePointAt(0)!;
  return (n < 32 && ![9, 10, 13].includes(n)) || (n >= 0xd800 && n <= 0xdfff) || n === 0xfffe || n === 0xffff;
})), z.number(), z.boolean()]);
const xmlSettingsAttributes = z.record(xmlSettingsName, xmlSettingsValue).refine(attrs => Object.keys(attrs).length <= 100);

const hardwareDefaultsParams = z.object({
  format: z.enum(["json", "ini", "xml"]),
  xmlRoot: xmlSettingsName.optional(),
  xmlAttributes: xmlSettingsAttributes.optional(),
  profiles: z.array(z.object({
    label: z.string().trim().min(1).max(80),
    minRamMB: z.number().int().nonnegative().max(1048576).optional(),
    minVramMB: z.number().int().nonnegative().max(1048576).optional(),
    dedicatedGpu: z.boolean().optional(),
    integratedGpu: z.boolean().optional(),
    values: z.record(z.string().regex(/^[A-Za-z][A-Za-z0-9_]*$/), jsonValue),
  }).strict().refine(p => !(p.dedicatedGpu && p.integratedGpu), "A profile cannot require both integrated and dedicated graphics")).min(1).max(10),
}).strict().superRefine((params, ctx) => {
  if (params.format === "xml") {
    const elements = z.record(xmlSettingsName, xmlSettingsAttributes).refine(values => Object.keys(values).length <= 100);
    if (!params.xmlRoot || params.profiles.some(profile => !elements.safeParse(profile.values).success)) {
      ctx.addIssue({ code: "custom", message: "XML defaults require a root and attribute-only child elements" });
    }
  } else if (params.xmlRoot !== undefined || params.xmlAttributes !== undefined) {
    ctx.addIssue({ code: "custom", message: "XML root and attributes require XML format" });
  }
});

const textLineParams = z.object({
  line: z.string().trim().min(1).max(500).regex(/^[^\r\n]*$/),
  encoding: z.enum(["utf8", "utf16le"]).optional(),
  remove: z.boolean().optional(),
  whilePlaying: z.boolean().optional(),
}).strict();

const configRule = z
  .object({
    writer: z.enum(LAUNCH_FIX_WRITERS),
    path: pathOrPaths.optional(),
    params: z.record(z.string().regex(/^[A-Za-z][A-Za-z0-9_]*$/), jsonValue).optional(),
    platforms: platformList,
    editions: editionList,
    excludeEditions: editionList,
  })
  .strict().superRefine((rule, ctx) => {
    if (rule.writer === "text-line" && !textLineParams.safeParse(rule.params).success) {
      ctx.addIssue({ code: "custom", message: "A text line needs one line of text, and optionally encoding (utf8 or utf16le), remove or whilePlaying" });
    }
    if (rule.writer !== "hardware-defaults") return;
    if (typeof rule.path !== "string" || !hardwareDefaultsParams.safeParse(rule.params).success) {
      ctx.addIssue({ code: "custom", message: "Hardware defaults require one path, a JSON/INI/XML format, and valid hardware profiles" });
    }
  });

/**
 * Optional tweaks the player switches on from the game page (widescreen, a
 * higher frame-rate cap). Settings edits through the config writers only:
 * nothing is downloaded and no game binary or DLL changes.
 */
const launchOption = z
  .object({
    id: z.string().regex(/^[A-Za-z][A-Za-z0-9_]*$/).max(40),
    label: z.string().trim().min(1).max(60),
    description: z.string().trim().min(1).max(300),
    kind: z.enum(["widescreen", "framerate", "display", "other"]).optional(),
    /** False when the tweak can upset online play (e.g. a framerate tied to netcode). */
    onlineSafe: z.boolean().optional(),
    whenOn: z.array(configRule).min(1).max(5),
    whenOff: z.array(configRule).max(5).optional(),
    platforms: platformList,
    editions: editionList,
    excludeEditions: editionList,
  })
  .strict()
  .refine((option) => [...option.whenOn, ...(option.whenOff ?? [])].every((rule) => rule.writer === "json-merge" || rule.writer === "ini-set"),
    "Optional tweaks use the json-merge or ini-set writers");

export const editionChoiceSchema = z.object({
  base: z.string().regex(/^[a-z0-9][a-z0-9-]{0,99}$/),
  platforms: z.array(z.enum(["windows", "macos", "linux"])).min(1).max(3),
  label: z.string().trim().min(1).max(80),
  detail: z.string().trim().min(1).max(240),
}).strict();

export const launchFixesSchema = z
  .object({
    // Optional alternative to a particular edition. No file or save operations.
    editionChoice: editionChoiceSchema.optional(),
    // For independently downloaded packages that still require the desktop
    // client. Steam store installs and Steam SDK dependencies are automatic.
    requiresSteam: perPlatform(z.boolean()).optional(),
    // A single Steam sourcemods directory, never a command or executable.
    sourceSdk2013Mod: z.union([z.literal(false), z.string().regex(/^[a-z][a-z0-9_]{0,47}$/)]).optional(),
    // Use only the matching GOG primary task's installed DOSBox config pair.
    gogDosBox: z.boolean().optional(),
    // Prepared by the publisher's setup, with original media supplied by the
    // owner. No shell command, runtime path or arbitrary Java arguments.
    javaClasspath: z.object({
      jar: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.+-]{0,130}\.jar$/),
      javaMajor: z.number().int().min(17).max(30),
      originalMedia: z.literal(true),
      targets: z.array(z.object({
        platform: z.enum(PLATFORMS),
        arch: z.enum(["x64", "arm64"]),
        mainClass: z.string().max(140).regex(/^[a-zA-Z][\w]*(?:\.[a-zA-Z][\w]*)+$/),
        digest: z.string().regex(/^[a-f0-9]{64}$/),
        firstThread: z.boolean().optional(),
        joml: z.boolean().optional(),
      }).strict()).min(1).max(6).refine(rows =>
        new Set(rows.map(t => t.platform + t.arch)).size === rows.length, "Duplicate Java target"),
    }).strict().optional(),
    macUnrealAssets: z.object({
      appName: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9 ._-]{0,116}\.app$/),
      binaryName: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9 ._-]{0,120}$/).refine(v => !v.endsWith(".")),
      appSha256: z.string().regex(/^[a-f0-9]{64}$/),
      dataUrl: z.string().url().startsWith("https://"),
      dataSha256: z.string().regex(/^[a-f0-9]{64}$/),
      termsUrl: z.string().url().startsWith("https://"),
    }).strict().optional(),
    nativeSetup: z.object({ linux: z.object({
      interpreter: z.literal("bash"),
      termsUrl: z.string().url().startsWith("https://").optional(),
      sha256: z.string().regex(/^[a-f0-9]{64}$/),
      architectures: z.array(z.enum(["x64", "arm64", "ia32"])).min(1).max(3),
      args: z.array(z.string().max(999).refine(v => !/[\0\r\n]/.test(v))).max(30),
      executables: z.array(z.string().min(1).max(250).refine(v => v.split("/").every(s => /^[A-Za-z0-9_.-]+$/.test(s) && s !== "." && s !== ".."))).min(1).max(10),
    }).strict().optional() }).strict().optional(),
    saves: perPlatform(z.union([z.literal(false), z.object({
      path: savePath,
      fallbackPath: savePath.optional(),
      verified: z.string().trim().min(10).max(1000),
      notice: z.string().trim().max(300).optional(),
      include: z.array(z.string().min(1).max(200).refine(v => v !== "." && v !== ".." && !/[\\/:\0]/.test(v), "Use top-level save file or folder names")).min(1).max(50).optional(),
    }).strict()])).optional(),
    graphics: perPlatform(z.object({
      wrapper: z.enum(["dgvoodoo", "dxvk"]),
      api: z.enum(["directdraw", "d3d8", "d3d9", "d3d10", "d3d11"]),
      arch: z.enum(["x86", "x64"]),
    }).strict().refine(v => v.wrapper === "dgvoodoo"
      ? v.arch === "x86" && ["directdraw", "d3d8", "d3d9"].includes(v.api)
      : v.api !== "directdraw", "Unsupported wrapper/API combination")).optional(),
    compatibility: perPlatform(z.object({
      preferredRunners: z.array(z.enum(["proton", "wine", "crossover", "whisky"])).max(4),
    }).strict()).optional(),
    amigaKickstart: z.enum(["1.3", "aros"]).optional(),
    exeHint: perPlatform(shortText).optional(),
    extraExePaths: perPlatform(z.array(shortText).max(20)).optional(),
    storeFolderNames: z.array(z.string().trim().min(1).max(120)).max(10).optional(),
    preferExe: z
      .array(
        z
          .object({
            names: z.array(z.string().trim().min(1).max(200)).min(1).max(20),
            pattern: regexText.optional(),
            whenLaunchMatches: regexText.optional(),
            ensureExecutable: z.boolean().optional(),
            platforms: platformList,
            editions: editionList,
            excludeEditions: editionList,
          })
          .strict()
      )
      .max(5)
      .optional(),
    args: z
      .array(
        z
          .object({
            add: z.array(z.string().max(400)).max(20).optional(),
            position: z.enum(["start", "end"]).optional(),
            unlessPresent: z.string().max(200).optional(),
            removeMatching: regexText.optional(),
            platforms: platformList,
            editions: editionList,
            excludeEditions: editionList,
          })
          .strict()
      )
      .max(10)
      .optional(),
    env: z
      .array(
        z
          .object({
            name: z.string().trim().min(1).max(100),
            value: z.string().max(1000),
            platforms: platformList,
            editions: editionList,
          })
          .strict()
      )
      .max(20)
      .optional(),
    window: z
      .object({
        maximize: z.object({ titles: z.array(z.string().trim().min(1).max(200)).min(1).max(10) }).strict().optional(),
        resize: z
          .object({
            processName: z.string().trim().min(1).max(200),
            width: z.number().int().positive().max(16384),
            height: z.number().int().positive().max(16384),
          })
          .strict()
          .optional(),
      })
      .strict()
      .optional(),
    configs: z.array(configRule).max(20).optional(),
    options: z
      .array(launchOption)
      .max(6)
      .refine((list) => new Set(list.map((option) => option.id)).size === list.length, "Each tweak needs its own id")
      .optional(),
    modsDir: perPlatform(
      z.union([shortText, z.array(shortText).min(1).max(10), z.object({ paths: z.array(shortText).min(1).max(10), fallback: shortText.optional() }).strict()])
    ).optional(),
    uninstallSettleMs: z.number().int().positive().max(30000).optional(),
    /** The publisher's own .vbs beside the program, for a mod that only works when its script starts it (Windows). */
    startScript: z.string().regex(/^[\w-][\w .-]{0,79}\.vbs$/i, "Use the name of a .vbs file beside the program").optional(),
    /** Minutes to wait for a publisher's setup that downloads the game after it closes. Default 10. */
    installWaitMinutes: z.number().int().positive().max(240).optional(),
    /**
     * Data the player brings that PlayBound cannot ship (Gallean's asset
     * pack). Before launch the launcher checks searchDirs for fileName; if it
     * is missing it installs a matching file (or a .zip holding it) from the
     * player's Downloads folder into dest, or offers pageUrl / a file picker.
     */
    requiredFiles: z
      .array(
        z
          .object({
            id: z.string().regex(/^[A-Za-z][A-Za-z0-9_]*$/).max(60),
            label: z.string().trim().min(1).max(80),
            description: z.string().trim().min(1).max(600).optional(),
            fileName: regexText,
            downloadName: regexText.optional(),
            searchDirs: perPlatform(z.array(shortText).min(1).max(5)).optional(),
            dest: perPlatform(shortText),
            pageUrl: z.string().trim().url().max(400).startsWith("https://").optional(),
            platforms: platformList,
            editions: editionList,
          })
          .strict()
      )
      .max(3)
      .refine((list) => new Set(list.map((rule) => rule.id)).size === list.length, "Each required file needs its own id")
      .optional(),
  })
  .strict();

export type LaunchFixes = z.infer<typeof launchFixesSchema>;

/** An empty object is an explicit rollback; null/absent means not configured. */
export const optionalLaunchFixes = z
  .union([launchFixesSchema, z.null()])
  .optional()
  .transform((v): LaunchFixes | undefined => v ?? undefined);
