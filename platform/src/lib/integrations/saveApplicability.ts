// Reviewed in the rollout inventory or against sources below. Only explicit outcomes
// qualify. Missing rules and unresolved research still require review.
const accountProgress = new Set([
  // https://villagersandheroes.com/forums/threads/how-to-play-cross-platform-if-you-are-a-steam-player.7709/
  "villagers-and-heroes",
  // Cloud testing TR-E inspected the official client and account FAQ.
  "steel-legions",
  // https://gameloft.helpshift.com/hc/en/15-asphalt-legends/faq/649-progress-restoration-synchronization-between-two-devices/
  "asphalt-legends",
  // https://wiki.star-conflict.com/index.php?title=Account_management
  "star-conflict",
  // https://github.com/ACEmulator/ACE/blob/master/Source/ACE.Server/Command/Handlers/AdminCommands.cs
  "asherons-call",
  // https://forums.pokemmo.com/index.php?%2Ftopic%2F54946-basic-questions-of-a-newie-please-help-this-newie%2F=&comment=1094471&do=findComment
  "pokemmo",
  // https://www.worldofseabattle.com/steam-news
  "world-of-sea-battle",
  // https://wiki.facepunch.com/rust/Getting-Started_w-Server
  "rust",
  // https://community.bistudio.com/wiki/DayZ%3AServer_Configuration
  "dayz",
  // https://help.steampowered.com/en/faqs/view/041C-3EFA-3DF8-681C
  "team-fortress-2",
  // https://help.steampowered.com/en/faqs/view/3204-9FB1-967F-1AC6
  "counter-strike-2",
  "aneurism-iv",
  "albion-online",
  "apex-legends",
  "brawlhalla",
  "city-of-heroes-homecoming",
  "counter-strike-source",
  "dc-universe-online",
  "dota-2",
  "dragons-dogma-online",
  "eve-online",
  "enlisted",
  "final-fantasy-xi",
  "fishing-planet",
  "genshin-impact",
  "goose-goose-duck",
  "guild-wars-2",
  "hawken-hawkening",
  "hearthstone",
  "hypersomnia",
  "league-of-legends",
  "marvel-snap",
  "metal-slug-awakening",
  "omega-strikers",
  "once-human",
  "palia",
  "path-of-exile",
  "pinball-fx",
  "planetside-2",
  "pokemon-dawn-of-darkness",
  "pokemon-blaze-online",
  "project-celeste",
  "quake-champions",
  "ryzom",
  "star-trek-online",
  "star-wars-the-old-republic",
  "strikers-club",
  "the-finals",
  "lord-of-the-rings-online",
  "the-spike-cross",
  "rainbow-six-siege",
  "warframe-mobile",
  "where-winds-meet",
  // Confirmed account/server progression in the edition research notes
  // for these clients. Never sync tokens, identity keys or preferences.
  "everquest",
  "old-school-runescape",
  "space-station-14",
  "star-wars-galaxies",
  "valorant",
  "war-thunder",
  "wolfenstein-enemy-territory",
  // https://www.warframe.com/en/crossprogression
  "warframe",
  // https://www.marvelrivals.com/announcements/20250924/40955_1261246.html
  "marvel-rivals",
]);
const sessionOnly = new Set([
  // https://github.com/TeamForbiddenLLC/warfork-qfusion/blob/HEAD/source/game/g_gametypes.cpp#L105-L116
  "warfork",
  // Development simulation constructs a fresh game. Original AoE saves are separate.
  // https://github.com/SFTtech/openage/blob/HEAD/libopenage/gamestate/game.cpp#L28-L49
  "openage",
  // https://www.bzflag.org/getting-started/
  "bzflag",
  // https://assault.cubers.net/docs/introduction.html (bot matches and network play)
  "assaultcube",
  // https://www.teeworlds.com/ (match scores, no campaign)
  "teeworlds",
  // https://openspades.yvt.jp/ (network client)
  "openspades",
  // https://wiki.unvanquished.net/wiki/Gameplay
  "unvanquished",
  // https://wiki.mechlivinglegends.net/index.php?title=Score
  "mechwarrior-living-legends",
  "8bit-killer",
  "mrboom",
  "red-eclipse",
  "regular-human-basketball",
  "renegade-x",
  "sport-animals"
]);

export function saveExclusion(slug: string): string | null {
  // https://docs.librecorsa.org/playing/downloads/ — credentials share the same browser profile.
  if (slug === "librecorsa") {
    return "Progress shares a browser profile with the driver identity key. Use LibreCorsa's own key and lap exports. PlayBound does not sync that profile.";
  }
  // TR-E inspected CityRT's desktop shell and Baseball 9's Play Games PC route.
  // The mobile sandbox can contain offline progress. Never promise provider sync.
  // https://create.roblox.com/docs/cloud-services/data-stores
  if (slug === "volleyball-legends") {
    return "Volleyball Legends runs inside Roblox. The experience manages persistent stats on its servers. Never sync a shared Roblox installation or sign-in files.";
  }
  if (slug === "baseball-9") {
    return "Local progress is inside the mobile app or Google Play Games sandbox. Back up your team in game.";
  }
  if (slug === "cityrt" || slug === "pixreveal" || slug === "gamebuddies-io") {
    return "Browser play uses browser or provider storage, outside launcher file sync.";
  }
  // https://github.com/Mezeporta/Erupe#saveutil
  if (slug === "monster-hunter-frontier") {
    return "Hunters live on the community server. Ask its operator about character transfers. Launcher backups cannot migrate a hunter.";
  }
  // https://steamcommunity.com/app/3224770/discussions/0/597404578618610367/
  if (slug === "umamusume-pretty-derby") {
    return "Trainer progress belongs to your account. Use Data Link in the game to continue on another device.";
  }
  // https://www.ubisoft.com/en-us/help/article/000104647
  if (slug === "trackmania") {
    return "Sign in with the same Ubisoft account to carry race progress across platforms. Back up local track creations and replay files separately.";
  }
  if (accountProgress.has(slug)) return "Progress belongs to the account or server. No client world to sync.";
  if (sessionOnly.has(slug)) return "No persistent player progress to back up.";
  return null;
}
