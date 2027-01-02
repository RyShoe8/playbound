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
  // Characters live on the realm servers. https://www.darkageofcamelot.com/
  "dark-age-of-camelot",
  // Dinosaurs and their growth live on the server you play on.
  // https://pathoftitans.com/ and https://mesozoicdawn.com/en/guides/faq
  "path-of-titans",
  "mesozoic-dawn",
  // Online-only MMO. https://store.steampowered.com/app/3779750/Medieval_Lands/
  "medieval-lands",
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
  "sport-animals",
  // Match-based multiplayer, no campaign or character to carry over.
  // https://store.steampowered.com/app/700330/
  "scp-secret-laboratory",
  // https://store.steampowered.com/app/736590/
  "operation-harsh-doorstop",
  // https://store.steampowered.com/app/17500/
  "zombie-panic-source",
  // https://store.steampowered.com/app/2994020/
  "puck",
  // https://www.urbanterror.info/
  "urban-terror"
]);

// These games still need work. Never use these notes to infer support or
// bypass a missing file rule. Reviewed against the catalog builds only.
const saveReviewNotes = new Map<string, string>([
  ["broke-protocol", "The online server owns character and apartment data. Check the Steam client’s separate single-player database with a fresh character, a purchase and an offline reload before enabling backups."],
  ["tung", "Steam 4341400 uses TUNG.exe. Compare Saved/SaveGames before and after collecting a note and restarting in the factory. Exclude settings and Steam achievements from the backup."],
  ["death-rover", "Compare the prison shop balance before and after a full three-round match. Verify whether a local file or the Steam account restores purchases on another PC."],
  ["formula-max", "Both Demo 8 builds identify the Unity project as Le Crew / Formula MAX. Check whether a time or unlock persists on Windows and Linux independently of camera and input settings."],
  ["blackwake", "Players report Steam-linked rank and XP. Verify on a clean profile and check for other local unlocks before excluding native saves."],
  ["green-and-grey", "Test a city upgrade between battles and a mid-wave exit separately. Verify a new profile restores the upgrade without changing the player's key bindings."],
  ["iron-commando", "Use the GOG build. Check whether a continue survives closing the emulator and distinguish cartridge progress from save states and controller settings."],
  ["the-king-of-fighters-2003", "Use the GOG 2003 release. Compare an arcade clear with a control change. Verify the record survives a clean restore before including any Neo Geo memory files."],
  ["no-plates", "Compare a completed race and a rematch. Confirm whether points persist after leaving the lobby. Keep player names and network settings local."],
  ["no-love-lost", "Compare a successful extraction with a failure. Check whether perks survive relaunch through Steam or a local profile. Do not sync server logs or a dedicated server directory."],
  // https://steamdb.info/app/2448570/ufs/ and https://www.pcgamingwiki.com/wiki/Total_Annihilation
  ["hand-to-hand-wizardry", "VFS VGX3 uses in-session respawn checkpoints. Verify persistence on the Epic build before syncing. Never back up Unity settings as game progress."],
  ["1942", "Check the RetroDNA 1.0.4 ADF upload and any disabled save rule. Other versions require separate score layout verification. Never upload the disk image."],
  ["defilade", "Check the Windows rule for Godot/app_userdata/Defilade/saved_games. Keep preferences and the defilade_solo_save mod out of the backup."],
  ["poco", "Windows Steam app 3454610 uses LocalLow/Micah Boursier/Poco. Check the platform, installer and any disabled save rule. Do not sync the publisher folder."],
  ["verde-station", "Check VerdeStation.exe for resume points after relaunch. Restart persistence was reported on Steam (451850020331498464). Verify the file or registry key separately from settings."],
  ["shooting-game-kari", "Steam 2088520 lists no Auto-Cloud path. Use the idle and first readings for ShootingGameKari.exe. Beat a score twice at the same difficulty and check offline persistence separately from achievements."],
  ["monday-night-combat", "HostileGame/Config holds settings. Verify Blitz unlocks and the current Steam profile before including any progress files."],
  ["drift-legends-2", "Steam 3664010 players report progress survives deleting LocalLow. Compare garage changes across a restart and isolate the registry or cache writer before enabling sync."],
  ["hindstrike-homebrew-retroarch", "The Windows launcher handles a matching .srm for a linked Snes9x cartridge when present. Verify whether this build writes battery saves. Emulator states are excluded."],
  ["samurai-shodown-iv-amakusas-revenge", "GOG 1494927564 has no Galaxy save location. In NeoGeo.exe use the idle and first readings in check-native-saves.js, then beat the score again. Verify the score with different controls on a clean profile. Exclude samsho4.zip and emulator memory."],
  ["smith-and-winston", "Steam 942250 lists a quota without a path. Test the linked itch.io release separately. Use check-native-saves.js with idle and first, advance the same solo slot twice and verify a clean restore without data/settings.ini."],
  ["the-king-of-fighters-97-global-match", "Galaxy lists no save folder for GOG 1622647555. Compare two offline Global Match runs with the idle and first readings. Verify local progress without online rankings or the separate kof97.zip arcade set."],
  ["the-last-blade-2", "Galaxy lists no save folder for GOG 1956006479. Repeat a local score with the idle and first readings, then check a clean profile with different controls. Exclude lastbld2.zip and emulator memory."],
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
]);

export function saveReviewNote(slug: string): string {
  return saveReviewNotes.get(slug) ?? "No save location recorded";
}

// A store's cloud flag can cover bindings and preferences. Keep the review
// specific to the multiplayer game and reopen for alternate editions.
const matchClients = new Map<string, [string, string]>([
  // https://store.steampowered.com/app/666220/ and https://steamdb.info/app/666220/ufs/
  ["cs2d", ["666220", "CS2D rounds finish on the server. Steam syncs sys/sta, which does not resume an interrupted round. Custom maps and server scripts are separate."]],
  // https://steamdb.info/app/638490/ufs/ and https://wiki.soldat.pl/index.php/Profiles_and_Taunts
  ["soldat", ["638490", "Soldat syncs profiles, controls and taunts through Steam. Those files cannot resume a match."]],
  // https://yorkhost.fr/docs/en/novalife/importer-sauvegarde
  ["nova-life-amboise", ["885570", "Rejoin the same server to continue with your character, money and job. The host stores these in life.db. Back up a private world on its server."]],
  // https://store.steampowered.com/app/17580/ and https://steamdb.info/app/17580/ufs/
  ["dystopia", ["17580", "A match ends with the map objectives. Steam syncs meatspace.cfg and cyberspace.cfg for controls. Neither resumes a match."]],
  // https://store.steampowered.com/app/17570/
  ["pirates-vikings-and-knights-ii", ["17570", "Three-team battles finish on the server. Steam stats, custom maps and settings are separate from playable saves."]],
  // https://store.steampowered.com/app/3555120/ and https://prefortress.com/
  ["pre-fortress-2", ["3555120", "Team rounds run on a server. There is no player campaign slot to resume. Leave class and control settings on this PC."]],
  // https://store.steampowered.com/app/3825360/
  ["zombie-panic", ["3825360", "Survival and escape objectives reset between rounds. Workshop items and Steam achievements do not resume the last round."]],
]);

export function matchSaveReview(slug: string, appId?: string): string | null {
  const reviewed = matchClients.get(slug);
  return reviewed && reviewed[0] === appId ? reviewed[1] : null;
}

export function saveExclusion(slug: string): string | null {
  // The project restores characters on its shard, including recovery from
  // retired missions. https://rekindled.dev/firefall/updates/
  if (slug === "closed-beta-sign-up-firefall-rekindled-january-1-2027") {
    return "Your characters and mission progress stay on the Rekindled server. Sign in with the same Rekindled account. Local launcher files cannot restore a character.";
  }
  // https://www.star-conflict.com/ — autonomous edition, local host database
  if (slug === "star-conflict") return "Pilot progress lives in the host’s server database. Return to the same host. A client backup cannot move pilots between servers.";
  // https://store.steampowered.com/app/1133580/Snapshot_VR/
  if (slug === "snapshot-vr") return "Your SnapshotVR.com profile carries stats, cosmetics and maps across platforms. Keep headset and tracking settings on this device.";
  // https://www.valormmo.com/ — both launchers connect to one persistent world.
  if (slug === "valor-mmo") return "Valor keeps characters on its server. Sign in with the same account on Windows or Linux. Local launcher settings are specific to this PC.";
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
  // Unlocks, ranks, loadouts and currency come from the game's servers.
  // https://store.steampowered.com/app/1173370/Slapshot_Rebound/
  if (slug === "slapshot-rebound") return "XP, ranks, loadouts and unlocks belong to your Slapshot account. Practice records and settings may stay on this PC.";
  // https://www.realitymod.org/manual/en/set-up.html
  if (slug === "project-reality-bf2") return "Every round is its own match. Local profiles only hold controls and settings.";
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
  // https://github.com/nzp-team/quakec and https://github.com/nzp-team/vril-engine (Dec 31 2026) — the
  // game code writes only user_settings.cfg. The engine's console `save` is a leftover with no menu.
  if (slug === "nazi-zombies-portable") return "Nazi Zombies: Portable keeps no high scores, unlocks or resumable rounds. Each map starts at round one. Controls and video settings stay on this PC.";
  // Steam's own file rules for app 590830 cover data/*.* recursively, where FileSystem.Data writes.
  // https://steamdb.info/app/590830/ufs/ and https://sbox.game/dev/doc/assets/file-system.md
  if (slug === "sbox") return "Steam Cloud already carries the data folder of every s&box game. Use the same Steam account on another PC.";
  // https://wiki.resonite.com/Inventory
  if (slug === "resonite") return "Your inventory and saved worlds belong to your Resonite account. Sign in on another PC to find them there.";
  if (accountProgress.has(slug)) return "Progress belongs to the account or server. No client world to sync.";
  if (sessionOnly.has(slug)) return "No persistent player progress to back up.";
  return null;
}
