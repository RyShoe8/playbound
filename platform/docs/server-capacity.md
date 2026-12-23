# Dedicated server player counts

The game and edition facts on the web and launcher come from [serverCapacity.ts](../src/lib/gameHost/serverCapacity.ts). A number without a qualifier is for the supported game build and mode. A label with “on PlayBound” is the managed configuration ceiling. Actual rooms may be smaller. Maps, missions, purchased slots, configured defaults and available resources can all limit a particular session. No capacity here establishes a load-test result or makes a game eligible for hosting.

## Reviewing a game

1. Check the engine and version used by the [server recipe](../game-host/recipes.js) or [dedicated recipe](../game-host/dedicatedRecipes.js). Check the guest or customer helper under [tools](../game-host/tools), [managed rooms](../game-host/managedRooms.js), [worlds](../game-host/worldRooms.js) and [staged games](../game-host/stagingGames.json) as applicable.
2. Record the upper bound for active players only when supported by the build. Use a variable label for map, mode, mission or server choices. Leave a game-wide number unset where only the [host configuration](../src/lib/gameHost/playerLimits.ts) is known. Keep the catalog's ordinary match size, plan entitlements and party size separate.
3. Map only compatible editions. An edition-only game shows the edition name on the parent when the edition is visible. A shared parent alone does not establish compatibility.
4. Check the scheduler’s enforcement list and the configuration sent to the game. Try the upper boundary and invalid values. Run the server capacity, slot override, community player limit and game-specific recipe tests. The coverage test enumerates agent recipes, including aliases.

## Interpretation and sources

- Valheim rooms always use 10 slots, including when an older profile or the global default requests fewer slots. Paid hosting still requires 10 available slots.
- Minecraft Java and Bedrock have configurable player limits in private staging. Cold War Rearmed III depends on its missions and needs its own private server validation. None of these editions should inherit a PlayBound capacity from staging or from a base game.
- [MechWarrior Living Legends](https://wiki.mechlivinglegends.net/images/b/b8/MechwarriorLivingLegendsBookI1.pdf#page=45) documents 32-player matches. This describes the game. Hosting is pending, as it is for [DayZ](https://community.bistudio.com/wiki/DayZ%3AServer_Configuration), SWAT 4 and [FiveM](https://docs.fivem.net/docs/server-manual/server-commands/). The FiveM review belongs to the GTA V edition only.
- Reborn permits 2–24, 32 or 64. The scheduler rounds an inherited limit down to the nearest supported size. The paid Reborn policy is independent.
- Teeworlds 0.7 allows additional spectators above its 16 playing slots. DDNet uses a separate server. Team Fortress 2 uses standard startup flags. Valve's unsupported high-player-count mode is excluded.
- The installed Core Keeper ARGUMENTS.txt documents eight as a default. The ANEURISM IV helper rejects more than 32. Warzone’s managed preset only supports eight. Firestorm's 48-player performance target does not establish a hard game cap.
- An unspecified universal maximum does not mean unlimited. When a host ceiling is the only known number, check the corresponding recipe and helper before raising it.

- [0ad](https://www.pcgamingwiki.com/wiki/0_A.D.)
- [aneurism-iv](https://developer.vellocetsoftware.com/wiki/ANEURISM_IV/Server_configuration)
- [assaultcube](https://github.com/assaultcube/AC/blob/master/source/src/protocol.h)
- [barotrauma](https://store.steampowered.com/app/602960/Barotrauma/)
- [battlefield-1942-anthology](https://github.com/xxmichibxx/bf-server-wiki/wiki/Battlefield-1942)
- [battlefield-1943-reborn](https://bf1943.tekrantgaming.com/guides/server-size-and-bots)
- [core-keeper](https://corekeeper.tools/server/)
- [counter-strike-2](https://zap-hosting.com/en/rent-a-counter-strike-2-server)
- [ddnet](https://ddnet.org/)
- [enshrouded](https://enshrouded.com/en-US/FAQ)
- [firestorm](https://totemarts.pages.dev/games/firestorm/)
- [freeciv](https://wiki.tachyony.co.uk/wiki/Freeciv)
- [freedoom](https://github.com/madame-rachelle/zandronum/blob/master/docs/zandronum-history.txt)
- [goldeneye-source](https://github.com/goldeneye-source/ges-code/blob/develop/game/server/ges/ge_gameinterface.cpp)
- [medal-of-honor-allied-assault](https://github.com/openmoh/openmohaa/blob/main/code/qcommon/q_shared.h)
- [mindustry](https://github.com/Anuken/Mindustry/blob/master/server/src/mindustry/server/ServerControl.java)
- [necesse](https://www.necessewiki.com/Multiplayer)
- [openarena](https://github.com/OpenArena/engine/blob/master/code/qcommon/q_shared.h)
- [openttd](https://github.com/OpenTTD/OpenTTD/blob/master/src/network/network_type.h)
- [palworld](https://store.steampowered.com/app/1623730/Palworld/)
- [project-zomboid](https://store.steampowered.com/news/posts/?appgroupname=Project+Zomboid&appids=108600&enddate=1793976072&feed=steam_community_announcements%2F1000)
- [re-volt-rvgl](https://re-volt.gitlab.io/rvgl-docs/general.html)
- [renegade-x](https://www.codeweavers.com/compatibility/crossover/renegade-x)
- [soldier-of-fortune-platinum-edition](https://cgwmuseum.org/galleries/issues/cgw_191.pdf#page=124)
- [star-wars-jedi-knight-ii](https://github.com/mvdevs/jk2mv/blob/master/src/qcommon/q_shared.h)
- [team-fortress-2](https://www.teamfortress.com/post.php?id=206934)
- [teeworlds](https://www.teeworlds.com/forum/viewtopic.php?id=12606)
- [terraria](https://terraria.wiki.gg/wiki/Server)
- [unreal-tournament](https://unrealarchive.org/wikis/unreal-wiki/Legacy%3AUnreal_Tournament.html)
- [unturned](https://unturned.wiki.gg/wiki/Console_commands)
- [unvanquished](https://github.com/DaemonEngine/Daemon/blob/master/src/engine/qcommon/q_shared.h)
- [valheim](https://www.valheimgame.com/support/valheim-1-0-faq/)
- [warzone-2100](https://wz2100.net/)
- [wolfenstein-enemy-territory](https://github.com/etlegacy/etlegacy/wiki/Game-Limits)
