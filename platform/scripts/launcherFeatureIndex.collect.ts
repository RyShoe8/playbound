/**
 * Reads the per-game launcher features that still live in launcher code, so
 * the website can advertise them without guessing.
 *
 * Several launcher features are keyed by slug inside launcher modules rather
 * than in the catalog: where each game keeps its saves (cloud saves), which
 * games get a detected controller written into their own config, and the
 * per-game launch fixes registry. Game pages cannot require launcher code at
 * runtime, so `npm run generate:launcher-feature-index` snapshots those lists
 * into src/lib/data/launcherFeatureIndex.json, and launcherEnhancements.test.ts
 * fails whenever the snapshot and the launcher disagree.
 *
 * Only modules with no npm dependencies are read, so this also runs in the
 * platform CI job, where launcher/node_modules is not installed.
 *
 * As per-game fixes move into the catalog (launcherInstall.fixes and
 * installConfig.playbound_installer.fixes), the launcher lists shrink and the
 * catalog takes over; see launcherEnhancements.ts.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

export type LauncherFeatureIndex = {
  /** Slugs with a confirmed save location (launcher/services/saveLocations.js). */
  cloudSaves: string[];
  /** Exact Locate archives only. Never treat them as native PC saves. */
  arcadeDrivers: Record<string, string>;
  /** Slugs whose own config file gets the detected controller written into it (gameControllerConfig.js GAMES). */
  controllerAutoConfig: string[];
  /** Slugs with a registered pre-launch fix or launch resolver (launcher/services/launchFixes). */
  launchFixes: string[];
};

/**
 * The fix modules launchFixes/index.js registers, read from its source so a
 * module added or removed there is picked up without editing this file.
 */
export function launchFixModuleNames(launcherRoot: string): string[] {
  const source = readFileSync(path.join(launcherRoot, "services", "launchFixes", "index.js"), "utf8");
  // Only registrations, not nearby helper imports such as catalogFixes.js.
  const registry = [...source.matchAll(/const (?:FIXES|RESOLVERS)\s*=\s*\[([\s\S]*?)\];/g)]
    .map((match) => match[1]).join("\n");
  return [...registry.matchAll(/require\("\.\/([A-Za-z0-9_-]+)"\)/g)].map((m) => m[1]);
}

function sorted(values: Iterable<string>): string[] {
  return [...new Set(values)].sort();
}

export function collectLauncherFeatureIndex(launcherRoot = path.resolve(process.cwd(), "../launcher")): LauncherFeatureIndex {
  const req = createRequire(path.join(launcherRoot, "package.json"));
  const services = (name: string) => req(path.join(launcherRoot, "services", name));

  const saveLocations = services("saveLocations.js") as { supportedSlugs: () => string[] };
  const arcade = services("arcadeContent.js") as { drivers: Record<string, string> };
  const controllerConfig = services("gameControllerConfig.js") as { GAMES: Record<string, unknown> };

  const launchFixSlugs: string[] = [];
  for (const file of launchFixModuleNames(launcherRoot)) {
    const mod = services(path.join("launchFixes", `${file}.js`)) as { slugs: string[] } | { slugs: string[] }[];
    for (const fix of Array.isArray(mod) ? mod : [mod]) launchFixSlugs.push(...fix.slugs);
  }

  return {
    cloudSaves: sorted(saveLocations.supportedSlugs()),
    arcadeDrivers: { ...arcade.drivers },
    controllerAutoConfig: sorted(Object.keys(controllerConfig.GAMES)),
    launchFixes: sorted(launchFixSlugs),
  };
}
