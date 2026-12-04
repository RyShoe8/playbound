/**
 * Regenerates src/lib/data/launcherFeatureIndex.json from launcher code.
 * Run after adding a save location, controller config writer or launch fix:
 *
 *   npm run generate:launcher-feature-index
 */
import { writeFileSync } from "node:fs";
import path from "node:path";
import { collectLauncherFeatureIndex } from "./launcherFeatureIndex.collect";

const out = path.resolve(process.cwd(), "src/lib/data/launcherFeatureIndex.json");
const index = collectLauncherFeatureIndex();
writeFileSync(out, `${JSON.stringify(index, null, 2)}\n`);
console.log(
  `[launcher-feature-index] cloudSaves=${index.cloudSaves.length} controllerAutoConfig=${index.controllerAutoConfig.length} launchFixes=${index.launchFixes.length} → ${path.relative(process.cwd(), out)}`
);
