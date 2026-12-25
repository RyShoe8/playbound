// Reviewed in the rollout inventory or against sources below. Only explicit outcomes
// qualify. Missing rules and unresolved research still require review.
const accountProgress = new Set([
  // The realm stores ACCOUNT_AV_SET and the avatar objects in Astron's database.
  // https://github.com/PiratesOnlineClassic/pirates-online-classic/blob/e59b72694a0a52c2775ed3c69762664ac4cb5502/pirates/uberdog/ClientServicesManagerUD.py
  "pirates-online-classic",
  // https://returnofreckoning.com/en/how-to-install - the realm stores characters, the client stores preferences.
  "return-of-reckoning",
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
  "firestorm",
  "sport-animals"
]);

// These games still need work. Never use these notes to infer support or
// bypass a missing file rule. Reviewed against the catalog builds only.
const saveReviewNotes = new Map<string, string>([
  // https://steamdb.info/app/2448570/ufs/ and https://www.pcgamingwiki.com/wiki/Total_Annihilation
  ["road-rash-30th-anniversary-edition", "Steam 2448570 lists *.RRS in the game folder. Check the GOG build separately. Save and reload a career in a clean profile before enabling backup."],
  ["total-annihilation-commander-pack", "Check SAVEGAME under the installed base game with a campaign save and a clean restore. Keep Open Annihilation and TA Reborn data separate."],
  ["hand-to-hand-wizardry", "VFS VGX3 uses in-session respawn checkpoints. Verify persistence on the Epic build before syncing. Never back up Unity settings as game progress."],
  ["1942", "RetroDNA saves high scores on disk. Identify a score-only file or delta for the installed Amiga version. Never upload the original disk image."],
  ["defilade", "Check the installed build and Frontline resume file after quitting to the menu. Do not assume all modes save mid-match."],
  ["poco", "Windows Steam app 3454610 uses LocalLow/Micah Boursier/Poco. Check the platform, installer and any disabled save rule. Do not sync the publisher folder."],
  ["verde-station", "Check VerdeStation.exe for resume points after relaunch. Restart persistence was reported on Steam (451850020331498464). Verify the file or registry key separately from settings."],
  ["shooting-game-kari", "Check ShootingGameKari.exe for persistent score and unlock files. Keep the Steam release separate from the older game with the same name."],
  ["monday-night-combat", "HostileGame/Config holds settings. Verify Blitz unlocks and the current Steam profile before including any progress files."],
  ["drift-legends-2", "Verify the Steam 3664010 garage and career writer. Do not reuse the first game or mobile profile paths."],
  ["alpha-mission-ii", "Verify progress files for GOG 1630900859. The alpham2.zip arcade set uses separate FinalBurn Neo memory."],
  ["garou-mark-of-the-wolves", "Check the current Code Mystics build under %LOCALAPPDATA%/garou. Keep older DotEmu files and the garou.zip arcade save separate."],
  ["hindstrike-homebrew-retroarch", "The Windows launcher handles a matching .srm for a linked Snes9x cartridge when present. Verify whether this build writes battery saves. Emulator states are excluded."],
  ["king-of-the-monsters-2-the-next-thing", "Verify progress files for GOG 1867335796. The kotm2.zip arcade set uses separate FinalBurn Neo memory."],
  ["last-resort", "Verify progress files for GOG 2012333384. The lresort.zip arcade set uses separate FinalBurn Neo memory."],
  ["samurai-shodown-iv-amakusas-revenge", "Verify progress files for GOG 1494927564. The samsho4.zip arcade set uses separate FinalBurn Neo memory."],
  ["sengoku-2", "Verify progress files for GOG 1574833832. The sengoku2.zip arcade set uses separate FinalBurn Neo memory."],
  ["the-king-of-fighters-97-global-match", "Verify the native Global Match progress files for GOG 1622647555. The original kof97.zip arcade game cannot supply this release's saves."],
  ["the-last-blade-2", "Verify progress files for GOG 1956006479. The lastbld2.zip arcade set uses separate FinalBurn Neo memory."],
  ["top-hunter-roddy-and-cathy", "Verify progress files for GOG 1635944408. The tophuntr.zip arcade set uses separate FinalBurn Neo memory."],
  ["castlevania-revamped", "Original saves are locked to the device. Verify the separate Performance Edition and its portable format before enabling transfers."],
  ["norco-act-one", "The demo and full game share a Windows save directory. Verify which slots belong to Act One before restoring either game."],
  ["gemrb", "Read the selected game's SavePath and SaveDir from its GemRB configuration. Keep every game and campaign separate."],
  ["openciv3", "The player chooses a save location. Identify the selected OpenCiv3 save before syncing. Other JSON files may share its folder."],
  ["marble-blast", "Identify Gold or PlatinumQuest first. Gold keeps scores in a script alongside preferences. Only sync validated progress fields."],
  ["dont-starve-together", "Verify a complete world snapshot across the surface and caves. Keep cluster tokens and server credentials local."],
  ["veloren", "Verify the local world database and its matching map and terrain. Exclude account data and remote characters."],
  ["unfortunate-spacemen", "Rank and XP use Steam Stats. Match the local progression and loadout filenames to the signed-in player before syncing."],
  ["wings-of-dawn", "Verify the campaign filename and active FreeSpace Open pilot directory. Keep other campaigns and shared pilot settings local."],
  ["shock-troopers", "Identify the active UserDefault.xml and separate progression from preferences before enabling backups."],
  ["earth-2140-trilogy", "Only the native Windows save folder is covered. Check for a disabled install recipe or an explicit override before enabling backups."],
  ["slapshot-rebound", "Check whether practice records are stored locally. Steam-linked match stats alone do not identify a safe backup file."],
]);

export function saveReviewNote(slug: string): string {
  return saveReviewNotes.get(slug) ?? "No save location recorded";
}

export function saveExclusion(slug: string): string | null {
  // https://github.com/TekRantGaming/Battlefield-1943-Reborn/blob/main/docs/STATS.md
  if (slug === "battlefield-1943") return "Reborn keeps match statistics on the server. Local achievements and preferences do not resume a match. Keep the Xbox game package out of cloud saves.";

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
  // https://store.steampowered.com/app/3715020/Ye_Guild_Clerk/
  if (slug === "ye-guild-clerk") return "The developer recommends one sitting because this build has no save function. Finish your five days before closing the game.";
  // https://bfmeladder.com/changelog?lang=en
  if (slug === "bfme-arena") return "Arena tracks rank and match history on the signed-in ladder account. Single-player campaigns belong to the individual Battle for Middle-earth games.";
  // https://store.steampowered.com/app/2530670/
  if (slug === "ironwolf") return "The free non-VR client runs individual submarine missions. The persistent OpenWorld and submarine upgrades belong to the separate VR game.";
  // https://ue4luchador.itch.io/bastante-bueno-lucha-libre
  if (slug === "bastante-bueno-lucha-libre") return "This prototype is local one-on-one wrestling. Each match starts fresh. Controller and display preferences stay on the host PC.";
  // https://store.steampowered.com/app/437900/
  if (slug === "party-jousting") return "Party Jousting is a shared-screen elimination game. Round scores belong to the current party. There is no campaign to move between machines.";
  // https://www.popre.net/
  if (slug === "populous-reincarnated") return "The Matchmaker uses a PopRe account. Keep credentials local. Campaign saves belong to the separate Populous: The Beginning installation.";
  if (slug === "trackmania") {
    return "Sign in with the same Ubisoft account to carry race progress across platforms. Back up local track creations and replay files separately.";
  }
  // https://github.com/jonathanopalise/grid-leader/blob/f266f20d5776f4f5517f76f0b71990db4ae3dcdf/highscoreserver.py#L13-L33
  if (slug === "grid-leader") return "Grid Leader reads the bundled high-score table and updates it in memory. Race results do not produce a save file.";
  // https://github.com/codenamecpp/carnage3d/tree/test_4/src (CarnageGame::StartScenario and System::SaveConfiguration)
  if (slug === "carnage3d") return "Carnage3D test_4 starts a fresh scenario. The local configuration and original GTA files are outside save sync.";
  // https://steamcommunity.com/app/225840/discussions/0/3803904095537563987/
  if (slug === "sven-co-op") return "Sven Co-op has no campaign save or quicksave, even when playing solo. Server plugins can manage their own progress.";
  // https://store.steampowered.com/news/app/224260/view/5741605105614778042
  if (slug === "no-more-room-in-hell") return "The base game tracks inventory and conditions during a match. Map transitions do not create a resumable local campaign.";
  // https://store.steampowered.com/news/app/700480/view/2139632606731070129
  if (slug === "microsoft-allegiance") return "Allegiance servers track ranks and statistics. Training and local pilot preferences are outside cloud saves.";
  // https://github.com/cheviman/simpsons-port/blob/v1.0.6/ports/sdl2/main.c
  if (slug === "the-simpsons-arcade-game") return "The Arcade Game keeps cabinet settings in simpsons.nv. Saved runs and high scores belong to the separate Mr. Plow Edition.";
  // https://github.com/eaglesoftware777/neogeosdk/blob/v1.7.7/games/skylance/scenes/sky_sortie.c
  if (slug === "skylance") return "The Sky Lance v2 preview holds the high score in memory. RetroArch save states are separate from game saves.";
  // https://github.com/SFTtech/openage/tree/v0.6.0/libopenage/gamestate
  if (slug === "openage") return "The openage engine preview starts a fresh test world. Converted Age of Empires assets are game data, not saved sessions.";
  // https://www.pcgamingwiki.com/wiki/Dr._Langeskov,_The_Tiger,_and_The_Terribly_Cursed_Emerald:_A_Whirlwind_Heist
  if (slug === "dr-langeskov-the-tiger-and-the-terribly-cursed-emerald-a-whirlwind-heist") return "Plan to play the heist in one sitting. The game has no save function. Its local settings do not resume the story.";
  // https://www.playtyr.com/dev-blog/685256480243319635
  if (slug === "tyr") return "Tyr tracks unlocks, tank progress and SLVR on its servers. Use the same account to keep playing. Local backups cannot undo a server wipe.";
  if (accountProgress.has(slug)) return "Progress belongs to the account or server. No client world to sync.";
  if (sessionOnly.has(slug)) return "No persistent player progress to back up.";
  return null;
}
