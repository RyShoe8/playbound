/**
 * Read-only export of the admin integration report (/admin/games/integrations)
 * for every game, with the stored values that a follow-up catalog wave has to
 * name as `expected`.
 *
 * Covers unannounced drafts, so the workflow encrypts the file before it is
 * uploaded. Never commit the plain output. No user data, no database writes.
 */
import { writeFile } from "node:fs/promises";
import mongoose from "mongoose";
import dbConnect from "../src/lib/db";
import CatalogGame from "../src/lib/models/CatalogGame";
import { loadIntegrationReports } from "../src/lib/integrations/report.server";

const OUT = process.argv[2];

async function main() {
  if (process.env.GITHUB_ACTIONS !== "true") throw new Error("Run in the integration report workflow.");
  if (!OUT) throw new Error("Name the output file.");
  // This runner cannot reach the game host, so server readiness is left to the live page.
  process.env.ARENA_STATUS_LEGACY = "1";
  await dbConnect();
  const reports = await loadIntegrationReports();
  const stored = await CatalogGame.find({})
    .select(
      "slug title status published createdAt platforms features tags genres maxPlayers releaseYear steamAppId website " +
      "launchMethods browserPlayable hasControllerSupport coverImage screenshots videos hardwareRequirements " +
      "launcherInstall controls integrations soundtrack communityLinks qualityBar verdictHighlight lastVerified " +
      "thatOneThing whyWePickedIt bestFor notFor comparableTo tagline description longDescription sizeMB developerSlug",
    )
    .sort({ slug: 1 })
    .lean();
  await writeFile(OUT, JSON.stringify({ capturedAt: new Date().toISOString(), reports, stored }));
  console.log(`Read ${reports.length} integration reports; no database writes.`);
}

main()
  .catch((err) => { console.error(err); process.exitCode = 1; })
  .finally(() => mongoose.disconnect());
