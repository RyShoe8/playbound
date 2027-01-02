"use strict";

const fs = require("node:fs/promises");
const path = require("node:path");

// The renderer loads the local copy first, even in a source checkout. Refresh
// the same files before Playwright and packaging so a prior build can't win.
const files = [
  "discoveryPick.mjs", "discoveryPick.css",
  "partyChoice.mjs","notificationState.mjs","groupPicker.mjs","groupPicker.css",
  "editionChoices.mjs",
  "catalogStory.mjs", "catalogStory.css", "pcCheck.mjs", "pcCheck.css", "gameOverview.css", "cardRow.mjs", "cardRow.css",
  "catalogControls.mjs", "cardInfo.mjs", "cardInfo.css", "friendDirectory.mjs", "friendDirectory.css", "campaignSamples.mjs",
  "campaignBrowse.mjs", "campaignTrials.mjs", "campaignScorecard.mjs",
  "coopStories.mjs", "duelStories.mjs", "freedoom-COPYING.txt",
  "coop-freedoom.svg", "coop-mindustry.svg", "coop-hurry-curry.svg", "coop-battle-for-wesnoth.svg",
  "coop-freedoom-route.svg", "coop-mindustry-route.svg", "coop-hurry-curry-route.svg", "coop-battle-for-wesnoth-route.svg",
  "tournamentPreview.mjs",
  "owned.mjs", "storeModel.mjs", "inputDevices.mjs", "steamArt.mjs", "gameSearch.mjs",
  "owned.css", "shelf.css", "gameManage.css", "sync.mjs", "gameIdentity.mjs", "serverTools.mjs",
  "retroProfile.mjs", "worldTools.mjs", "schedulePanel.mjs", "insightsPanel.mjs", "accessRights.mjs", "competition.mjs", "gamingProfile.mjs",
  "profilePictures.mjs", "picturePicker.mjs",
  "profile.css", "preview.css", "dead-letter.webp", "northline.webp",
  "mindustry.svg", "factorio.svg", "valorant.svg",
  "dead-letter-route.svg", "northline-route.svg", "mindustry-route.svg",
  "factorio-route.svg", "valorant-route.svg",
  "project-reality-bf2-route.svg", "dune-2000-route.svg", "no-more-room-in-hell-route.svg",
  "duel-openarena.webp", "duel-xonotic.webp", "duel-openarena-route.svg", "duel-xonotic-route.svg",
  "duel-openhv.webp", "duel-openhv-route.svg", "duel-unvanquished.webp", "duel-unvanquished-route.svg",
  "duel-warzone-2100.webp", "duel-warzone-2100-route.svg",
  "duel-luanti.webp", "duel-luanti-route.svg", "duel-supertuxkart.webp", "duel-supertuxkart-route.svg",
  "duel-0ad.webp", "duel-0ad-route.svg", "duel-red-eclipse.webp", "duel-red-eclipse-route.svg",
  "duel-teeworlds.webp", "duel-teeworlds-route.svg", "duel-openttd.webp", "duel-openttd-route.svg", "duel-hypersomnia.webp", "duel-hypersomnia-route.svg", "duel-freeciv.webp", "duel-freeciv-route.svg", "duel-hedgewars.webp", "duel-hedgewars-route.svg",
  "trial-dayz.svg", "trial-dayz-route.svg",
  "trial-goldeneye-source.svg", "trial-goldeneye-source-route.svg",
  "trial-sonic-robo-blast-2-kart.svg", "trial-sonic-robo-blast-2-kart-route.svg",
  "trial-unreal-tournament.svg", "trial-unreal-tournament-route.svg",
  "trial-swat-4-gold-edition.svg", "trial-swat-4-gold-edition-route.svg",
  "trial-star-wars-jedi-knight-jedi-academy.svg", "trial-star-wars-jedi-knight-jedi-academy-route.svg",
  "trial-total-annihilation-commander-pack.svg", "trial-total-annihilation-commander-pack-route.svg",
  "trial-minecraft.svg", "trial-minecraft-route.svg",
];

module.exports = async function syncSharedUI() {
  const source = path.resolve(__dirname, "../../platform/public/library-owned");
  const destination = path.resolve(__dirname, "../renderer/library-owned");
  await fs.mkdir(destination, { recursive: true });
  await fs.copyFile(path.join(source, "../../src/lib/data/baseEditionAliases.json"), path.join(destination, "baseEditionAliases.json"));
  for (const name of ["campaignTracker.json","campaignTracker.cfg","campaignRoutes.json"]) {
    await fs.copyFile(path.join(source,"../../game-host",name),path.join(destination,name));
  }
  const marked = path.resolve(__dirname, "../node_modules/marked");
  await fs.copyFile(path.join(marked,"lib/marked.esm.js"),path.join(destination,"marked.mjs"));
  await fs.copyFile(path.join(marked,"LICENSE.md"),path.join(destination,"marked-LICENSE.md"));
  await fs.copyFile(path.join(source,"../../src/components/guides/guideEditor.css"),path.join(destination,"guideEditor.css"));
  await fs.cp(path.join(source,"voice"),path.join(destination,"voice"),{recursive:true});
  for (const file of files) {
    await fs.copyFile(path.join(source, file), path.join(destination, file));
  }
};

if (require.main === module) {
  module.exports().catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
}
