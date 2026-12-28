#!/usr/bin/python3
"""Outbound-only OpenArena pilot transport. Never runs commands from a shell."""
import http.client
import json
GAMES = json.loads('''{"openarena":{"title":"OpenArena","port":27960,"maps":["oa_dm1","oa_dm2","oa_dm3","oa_dm4","oa_dm5","oa_dm6","oa_dm7"],"windows":true},"teeworlds":{"title":"Teeworlds","port":8303,"maps":["dm1","dm2","dm3","dm6","dm7","dm8","dm9"],"windows":true},"luanti":{"title":"Luanti","port":30000,"maps":[],"world":true,"mode":"Minetest Game","mods":true,"windows":true},"assaultcube":{"title":"AssaultCube","windows":true,"access":["udp","udp+1"],"port":28763,"maps":[],"mode":"Server rotation","rooms":1,"min":2},"supertuxkart":{"title":"SuperTuxKart","windows":true,"port":2759,"maps":[],"mode":"Race lobby","min":2,"max":8},"mindustry":{"title":"Mindustry","port":6567,"maps":[],"mode":"Survival","world":true,"both":true,"windows":true},"ysoccer":{"title":"YSoccer","port":24500,"maps":[],"mode":"Match lobby","both":true,"lobby":true,"windows":true},"battle-for-wesnoth":{"title":"The Battle for Wesnoth","port":15000,"maps":[],"mode":"Multiplayer lobby","tcp":true,"lobby":true,"windows":true},"openra":{"title":"OpenRA · Red Alert","port":1234,"windows":true,"mod":"ra","tcp":true,"lobby":true,"mode":"Strategy lobby","maps":[]},"openhv":{"title":"OpenHV","port":1255,"windows":true,"mod":"hv","tcp":true,"lobby":true,"mode":"Strategy lobby","maps":[]},"earth-2140-trilogy:opene2140":{"title":"OpenE2140","port":1275,"windows":true,"mod":"e2140","tcp":true,"lobby":true,"mode":"Strategy lobby","maps":[]},"openra:combined-arms":{"title":"OpenRA · Combined Arms","port":1295,"windows":true,"mod":"ca","tcp":true,"lobby":true,"mode":"Strategy lobby","maps":[]},"openra:tiberian-dawn-hd":{"title":"OpenRA · Tiberian Dawn HD","port":1315,"windows":true,"mod":"cnc","tcp":true,"lobby":true,"mode":"Strategy lobby","maps":[]},"openra:ra2":{"title":"OpenRA · Romanov’s Vengeance","port":1335,"windows":true,"mod":"rv","tcp":true,"lobby":true,"mode":"Strategy lobby","maps":[]},"openra:crystallized-nexus":{"title":"OpenRA · Crystallized Nexus","port":1355,"windows":true,"mod":"cn","tcp":true,"lobby":true,"mode":"Strategy lobby","maps":[]},"hedgewars":{"title":"Hedgewars","port":46631,"maps":[],"mode":"Game lobby","tcp":true,"lobby":true,"windows":true},"freeciv":{"title":"Freeciv","port":5556,"maps":[],"mode":"Civilization","tcp":true,"world":true,"min":2,"windows":true},"bzflag":{"title":"BZFlag","port":5155,"maps":[],"mode":"Random free-for-all","both":true,"min":2,"windows":true},"openttd":{"title":"OpenTTD","port":3979,"maps":[],"mode":"Transport network","both":true,"world":true,"windows":true},"teeworlds:ddnet":{"recipe":"ddnet","title":"DDNet","windows":true,"port":28460,"maps":["Tutorial","LearnToPlay","Gold Mine","Sunny Side Up","Tsunami","coverage"]},"battlefield-1943:reborn":{"recipe":"battlefield-1943-reborn","requiresData":true,"windowsPrepared":true,"title":"Battlefield 1943 Reborn","port":18300,"rooms":10,"maps":["wake","guadalcanal","iwo","coral"],"mode":"Classic","min":2,"max":24},"red-eclipse":{"title":"Red Eclipse","windows":true,"access":["udp","udp+1"],"port":28801,"rooms":1,"maps":["rift","auster","cyanide","ennui","fortitude","institute","octavus","trespass"],"mode":"Arena","min":2},"xonotic":{"title":"Xonotic","port":26000,"maps":["stormkeep","afterslime","darkzone","finalrage","glowplant","fuse"],"mode":"Deathmatch","min":2,"windows":true},"flightgear":{"title":"FlightGear","port":5000,"maps":[],"mode":"Multiplayer relay","lobby":true,"windows":true},"factorio":{"title":"Factorio","port":34197,"maps":[],"mode":"Freeplay","world":true},"terraria":{"title":"Terraria","port":7777,"maps":[],"mode":"Classic world","tcp":true,"world":true,"slow":true,"windows":true},"hypersomnia":{"title":"Hypersomnia","port":8412,"maps":["de_cyberaqua","de_silo","fy_minilab"],"mode":"Casual","min":2,"windows":true},"hurry-curry":{"title":"Hurry Curry!","port":27032,"tcp":true,"maps":[],"mode":"Voting lobby","lobby":true,"windows":true},"0ad":{"title":"0 A.D.","port":20595,"maps":["mainland","alpine_lakes"],"min":2,"max":8,"rooms":1,"slow":true,"windows":true},"warzone-2100":{"title":"Warzone 2100","windows":true,"port":2100,"maps":["Sk-Clover","Sk-MizaMaze","Sk-Manhattan"],"tcp":true,"min":2,"max":8},"openspades":{"title":"OpenSpades","windows":true,"port":32887,"maps":["classicgen","random"],"mode":"Capture the flag","min":2},"morrowind":{"title":"Morrowind · TES3MP","windows":true,"port":25565,"maps":[],"world":true,"mode":"Cooperative world"},"veloren":{"title":"Veloren","windows":true,"port":14004,"tcp":true,"rooms":1,"maps":[],"world":true,"mode":"Adventure","slow":true},"unvanquished":{"title":"Unvanquished","windows":true,"port":27976,"min":2,"maps":["plat23","parpax","chasm"],"slow":true},"sonic-robo-blast-2-kart":{"title":"Sonic Robo Blast 2 Kart","windows":true,"port":5029,"slow":true,"maps":["MAP01","MAP02","MAP03"],"min":2,"mode":"Race"},"space-station-14":{"title":"Space Station 14","windows":true,"port":1212,"maps":[],"both":true,"world":true,"slow":true,"mode":"Station rounds"},"rimworld:rimworld-together":{"recipe":"rimworld-together","title":"RimWorld Together","windows":true,"port":25590,"maps":[],"world":true,"tcp":true,"mode":"Shared planet"},"rollercoaster-tycoon:openrct2":{"recipe":"openrct2","title":"OpenRCT2","port":11753,"maps":[],"world":true,"tcp":true,"mode":"Shared park","windows":true},"valheim":{"title":"Valheim","port":32456,"rooms":1,"maps":[],"mode":"Dedicated world","access":["udp","udp+1"],"world":true,"slow":true,"max":10,"fixed":true,"windowsPrepared":true,"ownerFolder":"Valheim dedicated server","ownerSource":"steam","steam":{"app":896660,"exe":"valheim_server.x86_64","memoryGB":4,"diskGB":5,"password":true}},"palworld":{"title":"Palworld","port":33010,"rooms":1,"maps":[],"mode":"Dedicated world","access":["udp","udp+2"],"world":true,"slow":true,"windowsPrepared":true,"ownerFolder":"PalServer","ownerSource":"steam","windowsMax":8,"steam":{"app":2394010,"exe":"Pal/Binaries/Linux/PalServer-Linux-Shipping","memoryGB":8,"diskGB":25}},"rust":{"title":"Rust","port":32950,"rooms":1,"maps":[],"mode":"Survival map","access":["udp","udp+1"],"world":true,"slow":true,"windowsPrepared":true,"ownerFolder":"RustDedicated","ownerSource":"steam","windowsMax":12,"steam":{"app":258550,"exe":"RustDedicated","memoryGB":6,"diskGB":20}},"project-zomboid":{"title":"Project Zomboid","port":32801,"rooms":1,"maps":[],"mode":"Dedicated world","access":["udp","udp+1"],"world":true,"slow":true,"windowsPrepared":true,"ownerFolder":"Project Zomboid Dedicated Server","ownerSource":"steam","windowsMax":8,"steam":{"app":380870,"exe":"jre64/bin/java","memoryGB":4,"diskGB":10}},"7-days-to-die":{"title":"7 Days to Die","port":32500,"rooms":1,"maps":[],"mode":"Navezgane","access":["tcp","udp","udp+1","udp+2","udp+3"],"world":true,"slow":true,"max":8,"both":true,"windowsPrepared":true,"ownerFolder":"7 Days to Die Dedicated Server","ownerSource":"steam","steam":{"app":294420,"exe":"7DaysToDieServer.x86_64","memoryGB":6,"diskGB":25}},"satisfactory":{"title":"Satisfactory","port":32777,"rooms":1,"maps":[],"mode":"Dedicated world","access":["tcp","udp","tcp+1"],"world":true,"slow":true,"both":true,"max":8,"windowsPrepared":true,"ownerFolder":"SatisfactoryDedicatedServer","ownerSource":"steam","steam":{"app":1690800,"exe":"Engine/Binaries/Linux/FactoryServer-Linux-Shipping","memoryGB":8,"diskGB":15,"adminPassword":true}},"team-fortress-2":{"title":"Team Fortress 2","port":27015,"rooms":1,"maps":["ctf_2fort","cp_dustbowl","cp_badlands","pl_badwater","pl_upward","koth_harvest_final"],"mode":"Casual match","access":["udp"],"slow":true,"min":2,"windowsPrepared":true,"ownerFolder":"Team Fortress 2 Dedicated Server","ownerSource":"steam-lan","windowsMax":16,"steam":{"app":232250,"exe":"srcds_linux64","memoryGB":2,"diskGB":20}},"counter-strike-source":{"title":"Counter-Strike: Source","port":27060,"rooms":1,"maps":["de_dust2","de_dust","de_inferno","de_nuke","de_train","cs_office","cs_italy"],"mode":"Casual match","access":["udp"],"slow":true,"min":2,"windowsPrepared":true,"ownerFolder":"Counter-Strike Source Dedicated Server","ownerSource":"steam-lan","windowsMax":16,"steam":{"app":232330,"exe":"srcds_linux","memoryGB":2,"diskGB":8,"needs":"/usr/lib/i386-linux-gnu/libtinfo.so.5"}},"core-keeper":{"title":"Core Keeper","port":1306,"rooms":1,"maps":[],"mode":"Dedicated world","access":["udp","udp+1"],"world":true,"slow":true,"max":8,"windowsPrepared":true,"ownerFolder":"Core Keeper Dedicated Server","ownerSource":"steam","steam":{"app":1963720,"exe":"CoreKeeperServer","memoryGB":4,"diskGB":4,"password":true,"needs":"/usr/bin/Xvfb"}},"necesse":{"title":"Necesse","port":14160,"rooms":1,"maps":[],"mode":"Dedicated world","access":["udp"],"world":true,"slow":true,"windowsPrepared":true,"ownerFolder":"Necesse Dedicated Server","ownerSource":"steam","windowsMax":8,"steam":{"app":1169370,"exe":"jre/bin/java","memoryGB":2,"diskGB":2}},"ark-survival-evolved":{"title":"ARK: Survival Evolved","port":32970,"rooms":1,"maps":[],"mode":"The Island","access":["udp","udp+1","udp+2"],"world":true,"slow":true,"max":8,"windowsPrepared":true,"ownerFolder":"ARK Survival Evolved Dedicated Server","ownerSource":"steam","steam":{"app":376030,"exe":"ShooterGame/Binaries/Linux/ShooterGameServer","memoryGB":8,"diskGB":30,"password":true}},"barotrauma":{"title":"Barotrauma","port":27220,"rooms":1,"maps":[],"mode":"Submarine crew","access":["udp","udp+1"],"world":true,"slow":true,"windowsPrepared":true,"ownerFolder":"Barotrauma Dedicated Server","ownerSource":"steam","windowsMax":16,"steam":{"app":1026340,"exe":"DedicatedServer","memoryGB":2,"diskGB":4}},"team-fortress-2:tf2-classified":{"recipe":"tf2-classified","title":"Team Fortress 2 Classified","port":28470,"rooms":1,"maps":["ctf_2fort","cp_dustbowl","cp_badlands","pl_badwater","pl_upward","koth_harvest_final","arena_granary","dom_oilcanyon"],"mode":"Casual match","access":["udp"],"slow":true,"min":2,"windowsPrepared":true,"ownerFolder":"TF2 Classified Dedicated Server","ownerSource":"steam-lan","windowsMax":16,"steam":{"app":3557020,"exe":"srcds_linux64","memoryGB":2,"diskGB":10,"base":"team-fortress-2"}},"fistful-of-frags":{"title":"Fistful of Frags","port":27650,"rooms":1,"maps":["fof_depot","fof_fistful","fof_cripplecreek","fof_desperados","fof_robertlee","fof_sweetwater","fof_winterlong"],"mode":"Shootout","access":["udp"],"slow":true,"min":2,"windowsPrepared":true,"ownerFolder":"Fistful of Frags Dedicated Server","ownerSource":"steam-lan","windowsMax":16,"steam":{"app":295230,"exe":"srcds_linux64","memoryGB":2,"diskGB":8}},"no-more-room-in-hell":{"title":"No More Room in Hell","port":27660,"rooms":1,"maps":["nmo_broadway","nmo_cabin","nmo_asylum","nmo_chinatown","nmo_lakeside","nms_arpley","nms_drugstore","nms_northway"],"mode":"Survival","access":["udp"],"slow":true,"min":2,"max":8,"windowsPrepared":true,"ownerFolder":"No More Room in Hell Dedicated Server","ownerSource":"steam-lan","steam":{"app":317670,"exe":"srcds_linux","memoryGB":2,"diskGB":12,"needs":"/usr/lib/i386-linux-gnu/libtinfo.so.5"}},"enshrouded":{"title":"Enshrouded","port":33130,"rooms":1,"maps":[],"mode":"Dedicated world","access":["udp"],"world":true,"slow":true,"windowsPrepared":true,"ownerFolder":"EnshroudedServer","ownerSource":"steam","windowsMax":8,"steam":{"app":2278520,"exe":"enshrouded_server.exe","memoryGB":8,"diskGB":10,"password":true,"wine":true,"needs":"/usr/lib/i386-linux-gnu/wine/i386-unix/ntdll.so"}},"ark-survival-ascended":{"title":"ARK: Survival Ascended","port":33100,"rooms":1,"maps":[],"mode":"The Island","access":["udp","udp+1"],"world":true,"slow":true,"steam":{"app":2430930,"exe":"ShooterGame/Binaries/Win64/ArkAscendedServer.exe","memoryGB":16,"diskGB":20,"password":true,"wine":true,"needs":"/usr/lib/i386-linux-gnu/wine/i386-unix/ntdll.so"}},"alien-swarm:alien-swarm-reactive-drop":{"recipe":"alien-swarm-reactive-drop","title":"Alien Swarm: Reactive Drop","port":28480,"rooms":1,"maps":["lobby","asi-jac1-landingbay_01","asi-jac2-deima","asi-jac3-rydberg","asi-jac4-residential","asi-jac6-sewerjunction","asi-jac7-timorstation","dm_desert"],"mode":"Co-op campaign","access":["udp"],"slow":true,"min":2,"max":8,"windowsPrepared":true,"ownerFolder":"Alien Swarm Reactive Drop","ownerSource":"steam-lan","steam":{"app":582400,"exe":"srcds_console.exe","memoryGB":2,"diskGB":12,"wine":true,"needs":"/usr/lib/i386-linux-gnu/wine/i386-unix/ntdll.so"}},"renegade-x":{"title":"Renegade X","port":28500,"rooms":1,"maps":["CNC-Canyon","CNC-Field","CNC-Islands","CNC-Walls","CNC-Mesa","CNC-Under","CNC-Volcano","CNC-Whiteout"],"mode":"Command & Conquer","access":["udp"],"slow":true,"min":2,"windowsPrepared":true,"ownerFolder":"Renegade X","ownerSource":"renx","windowsMax":8,"steam":{"totem":"release","exe":"Binaries/Win64/UDK.exe","memoryGB":8,"diskGB":22,"wine":true,"needs":"/usr/lib/i386-linux-gnu/wine/i386-unix/ntdll.so"}},"firestorm":{"title":"Firestorm","port":28520,"rooms":1,"maps":["CQ-Rift","CQ-Fissure","CQ-Pharaoh","CQ-Phoenix","CQ-ScrinSite","CQ-Snofall","CQ-StormPoint","CQ-Wasteland","CQ-FiringRange"],"mode":"Conquest","access":["udp"],"slow":true,"min":2,"windowsPrepared":true,"ownerFolder":"Firestorm dedicated server","ownerSource":"firestorm","windowsMax":8,"steam":{"totem":"tsserver","exe":"Binaries/Win64/UDK.exe","memoryGB":4,"diskGB":6,"wine":true,"needs":"/usr/lib/i386-linux-gnu/wine/i386-unix/ntdll.so"}},"counter-strike-2":{"title":"Counter-Strike 2","port":27030,"rooms":1,"maps":["de_dust2","de_mirage","de_inferno","de_nuke","de_ancient","de_anubis","de_overpass","de_vertigo","de_train","cs_office","cs_italy"],"mode":"Casual match","access":["udp"],"slow":true,"min":2,"steam":{"app":730,"exe":"game/bin/linuxsteamrt64/cs2","memoryGB":4,"diskGB":75,"key":{"name":"Steam game server token","url":"https://steamcommunity.com/dev/managegameservers","link":"Open Steam’s game server page","steps":["Open Steam’s game server page and sign in. Your Steam account needs a verified phone number and at least one purchase, and it must own Counter-Strike 2.","Under “Create a new game server account”, enter 730 as the App ID. For the memo, type anything that helps you recognize it, such as PlayBound.","Select Create, then copy the Login Token that appears in the list.","Paste the token below. Use it for this server only."],"fields":[{"label":"Login Token","pattern":"[0-9a-fA-F]{32}","max":32}]}}},"unturned":{"title":"Unturned","port":27075,"rooms":1,"maps":["PEI","Washington","Yukon","Russia","Germany"],"mode":"Survival","access":["udp","udp+1","udp+2"],"world":true,"slow":true,"windowsPrepared":true,"ownerFolder":"U3DS","ownerSource":"steam-lan","windowsMax":16,"steam":{"app":1110390,"exe":"Unturned_Headless.x86_64","memoryGB":2,"diskGB":4,"key":{"name":"Steam game server token","url":"https://steamcommunity.com/dev/managegameservers","link":"Open Steam’s game server page","steps":["Open Steam’s game server page and sign in. Your Steam account needs a verified phone number and at least one purchase, and it must own Unturned.","Under “Create a new game server account”, enter 304930 as the App ID. For the memo, type anything that helps you recognize it, such as PlayBound.","Select Create, then copy the Login Token that appears in the list.","Paste the token below. Use it for this server only."],"fields":[{"label":"Login Token","pattern":"[0-9a-fA-F]{32}","max":32}]}}},"dont-starve-together":{"title":"Don’t Starve Together","port":11020,"windowsPort":10999,"rooms":1,"maps":[],"mode":"Survival world","access":["udp","udp+1","udp+2"],"world":true,"slow":true,"max":8,"windowsPrepared":true,"ownerFolder":"Don't Starve Together Dedicated Server","ownerSource":"steam-lan","windowsMax":6,"steam":{"app":343050,"exe":"bin64/dontstarve_dedicated_server_nullrenderer_x64","memoryGB":2,"diskGB":6,"key":{"name":"Klei server token","url":"https://accounts.klei.com/account/game/servers?game=DontStarveTogether","link":"Open Klei’s game server page","steps":["Open Klei’s game server page and sign in with the Klei account you use for Don’t Starve Together.","Under “Add New Server”, enter any Cluster Name, such as PlayBound, and select Add New Server.","Copy the Server Token that appears in the list. It is long, so copy all of it.","Paste the token below. Use it for this server only."],"fields":[{"label":"Server Token","pattern":"[!-~]{20,170}","max":170}]}}},"unfortunate-spacemen":{"title":"Unfortunate Spacemen","port":28490,"rooms":1,"maps":[],"mode":"Game lobby","access":["udp+1"],"slow":true,"min":2,"windowsPrepared":true,"ownerFolder":"Unfortunate Spacemen Dedicated Server","ownerSource":"steam-lan","windowsMax":16,"steam":{"app":824240,"exe":"UnfortunateSpacemen/Binaries/Win64/UnfortunateSpacemenServer.exe","memoryGB":4,"diskGB":12,"wine":true,"needs":"/usr/lib/i386-linux-gnu/wine/i386-unix/ntdll.so","key":{"name":"Steam game server token","url":"https://steamcommunity.com/dev/managegameservers","link":"Open Steam’s game server page","steps":["Open Steam’s game server page and sign in. Your Steam account needs a verified phone number and at least one purchase, and it must own Unfortunate Spacemen.","Under “Create a new game server account”, enter 408900 as the App ID. For the memo, type anything that helps you recognize it, such as PlayBound.","Select Create, then copy the Login Token that appears in the list.","Paste the token below. Use it for this server only."],"fields":[{"label":"Login Token","pattern":"[0-9a-fA-F]{32}","max":32}]}}},"aneurism-iv":{"title":"ANEURISM IV","port":27016,"rooms":1,"maps":["aneurismiv","misery"],"mode":"Persistent world","access":[],"world":true,"slow":true,"steam":{"app":2832030,"exe":"aniv_server.x86_64","memoryGB":8,"diskGB":4,"key":{"name":"SteamID and game server token","url":"https://steamcommunity.com/dev/managegameservers","link":"Open Steam’s game server page","steps":["In Steam, select your name in the top right, then Account details. Copy the 17-digit Steam ID under your account name. This makes you the server’s owner.","Open Steam’s game server page and sign in. Your Steam account needs a verified phone number and at least one purchase, and it must own ANEURISM IV.","Under “Create a new game server account”, enter 2773280 as the App ID. For the memo, type anything that helps you recognize it, such as PlayBound.","Select Create, then copy the Login Token that appears in the list.","Paste the Steam ID and token below. Use the token for this server only."],"fields":[{"label":"Steam ID (17 digits)","pattern":"76561[0-9]{12}","max":17,"show":true},{"label":"Login Token","pattern":"[0-9a-fA-F]{32}","max":32}]}}},"arma-cold-war-assault-remastered":{"title":"Arma: Cold War Assault Remastered","recipe":"arma-cold-war-assault-remastered","access":["udp"],"port":1985,"span":1,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"ubuntuBundle":true,"requiresData":true,"max":16,"ubuntuImport":"Copy the original Remastered 3.05 folder with PoseidonServer into /opt/playbound-import/Remastered, then run Forge maintenance. CSLA II and FDF download automatically.","windowsPrepared":true,"ownerFolder":"Remastered","ownerSource":"gog"},"arma-cold-war-assault-remastered:csla-ii":{"title":"Arma · CSLA II","recipe":"arma-cold-war-assault-remastered","access":["udp"],"port":1986,"span":1,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"cwrMod":{"id":"csla-2.2","folder":"@CSLA","package":"arma-cwr-csla","files":["Bin/config.bin","AddOns/BDM_Avignon.pbo"]},"ubuntuBundle":true,"requiresData":true,"max":16,"ubuntuImport":"Copy the original Remastered 3.05 folder with PoseidonServer into /opt/playbound-import/Remastered, then run Forge maintenance. CSLA II and FDF download automatically.","windowsPrepared":true,"ownerFolder":"Remastered with CSLA II","ownerSource":"csla"},"arma-cold-war-assault-remastered:fdfmod":{"title":"Arma · FDF Mod","recipe":"arma-cold-war-assault-remastered","access":["udp"],"port":1987,"span":1,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"cwrMod":{"id":"fdf-mod-1.3","folder":"finmod","package":"arma-cwr-fdf","files":["bin/config.cpp","addons/apcrus.pbo"]},"ubuntuBundle":true,"requiresData":true,"max":16,"ubuntuImport":"Copy the original Remastered 3.05 folder with PoseidonServer into /opt/playbound-import/Remastered, then run Forge maintenance. CSLA II and FDF download automatically.","windowsPrepared":true,"ownerFolder":"Remastered with FDF Mod","ownerSource":"fdfmod"},"soldier-of-fortune-platinum-edition:openmerc":{"title":"Soldier of Fortune · openMERC","recipe":"soldier-of-fortune-platinum-edition","access":["udp","udp+1"],"port":28912,"span":2,"maps":["dm/nycdm1"],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"min":2,"ubuntuBundle":true,"requiresData":true,"max":16,"ubuntuImport":"Copy the original pak0.pak through pak3.pak and gs.pak from Soldier of Fortune Platinum into /opt/playbound-import/sof/base, then run Forge maintenance.","windowsPrepared":true,"ownerFolder":"Soldier of Fortune with openMERC","ownerSource":"openmerc"},"deus-ex-goty-edition:hx-coop":{"title":"Deus Ex · HX Co-op","recipe":"deus-ex-goty-edition","access":["udp","udp+1"],"port":7790,"span":3,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"wine32":true,"slow":true,"min":2,"ubuntuBundle":true,"requiresData":true,"max":8,"ubuntuImport":"Copy the original Deus Ex GOTY 1.112fm folder into /opt/playbound-import/Deus Ex, then run Forge maintenance. HX installs automatically.","windowsPrepared":true,"ownerFolder":"Deus Ex","ownerSource":"hx"},"medal-of-honor-allied-assault":{"title":"Medal of Honor: Allied Assault","recipe":"medal-of-honor-allied-assault","access":["udp"],"port":12203,"span":1,"maps":["dm/mohdm1"],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"ubuntuBundle":true,"requiresData":true,"max":16,"ubuntuImport":"Copy the seven original Pak0.pk3 through Pak6.pk3 files from main into /opt/playbound-import/openmohaa/main, then run Forge maintenance.","windowsPrepared":true,"ownerFolder":"OpenMoHAA","ownerSource":"mohaa"},"star-wars-jedi-knight-ii":{"title":"Star Wars Jedi Knight II: Jedi Outcast","recipe":"star-wars-jedi-knight-ii","access":["udp"],"port":28070,"span":1,"maps":["ffa_bespin"],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"ubuntuBundle":true,"requiresData":true,"max":16,"ubuntuImport":"Copy assets0.pk3, assets1.pk3, assets2.pk3 and assets5.pk3 from GameData/base into /opt/playbound-import/jedi-outcast/base, then run Forge maintenance.","windowsPrepared":true,"ownerFolder":"GameData","ownerSource":"gog"},"triplea":{"title":"TripleA","recipe":"triplea","access":["tcp"],"port":3303,"span":1,"maps":[],"rooms":1,"lobby":true,"mode":"Public TripleA lobby","managed":true,"ubuntuBundle":true,"slow":true,"customRuntime":true,"windowsPrepared":true,"ownerFolder":"TripleA game-headless","max":16,"ownerSource":"triplea","tcp":true},"bombsquad":{"title":"BombSquad","recipe":"bombsquad","access":["udp"],"port":43210,"span":1,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"ubuntuBundle":true,"windows":true,"windowsMaps":[],"min":2,"max":8},"wolfenstein-enemy-territory":{"title":"Wolfenstein: Enemy Territory","recipe":"wolfenstein-enemy-territory","access":["udp"],"port":27950,"span":1,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"ubuntuBundle":true,"windows":true,"windowsMaps":["oasis","battery","goldrush","radar","railgun"],"min":2,"max":16},"freedoom:zandronum":{"title":"Freedoom · Zandronum","recipe":"freedoom","access":["udp"],"port":10666,"span":1,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"ubuntuBundle":true,"windows":true,"windowsMaps":["map01","map02","map03","map04","map05","map06"],"min":2,"max":16},"re-volt-rvgl:rvgl-online":{"title":"Re-Volt · RVGL Online","recipe":"re-volt-rvgl","access":["udp"],"port":2310,"span":1,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"ubuntuBundle":true,"slow":true,"windowsPrepared":true,"ownerFolder":"RVGL","max":16,"ownerSource":"rvgl"},"quake-ii-enhanced:original":{"title":"Quake II · Original","recipe":"quake-ii-original","access":["udp"],"port":27986,"span":1,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"ubuntuBundle":true,"requiresData":true,"max":16,"ubuntuImport":"Copy pak0.pak, pak1.pak and pak2.pak from the original release into /opt/playbound-import/quake2/baseq2, then run Forge maintenance.","windowsPrepared":true,"ownerFolder":"Quake II","ownerSource":"gog"},"soldier-of-fortune-platinum-edition":{"title":"Soldier of Fortune Platinum","recipe":"soldier-of-fortune-platinum-edition","access":["udp","udp+1"],"port":28910,"span":2,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"wine32":true,"slow":true,"min":2,"ubuntuBundle":true,"requiresData":true,"max":16,"ubuntuImport":"Copy the original 1.07f Soldier of Fortune Platinum folder, including SoF.exe and base, into /opt/playbound-import/sof, then run Forge maintenance.","windowsPrepared":true,"ownerFolder":"Soldier of Fortune","ownerSource":"gog"},"team-fortress-2:open-fortress":{"title":"Open Fortress","recipe":"open-fortress","access":["udp"],"port":27150,"span":1,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"customRuntime":true,"slow":true,"ubuntuBundle":true,"requiresData":true,"max":16,"ubuntuImport":"Place the reviewed open_fortress.7z in /opt/playbound-import and run Forge maintenance. The previous2021 SDK installs automatically. The first start also needs space for the TF2 server.","windowsPrepared":true,"ownerFolder":"Source SDK 2013 Dedicated Server (previous2021)","ownerSource":"openfortress"},"battlefield-1942-anthology":{"title":"Battlefield 1942","recipe":"battlefield-1942-anthology","access":["udp"],"port":14567,"span":1,"maps":["berlin"],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"ubuntuBundle":true,"min":2,"windowsPrepared":true,"ownerFolder":"Battlefield 1942 Server","max":16,"ownerSource":"bf42"},"goldeneye-source":{"title":"GoldenEye: Source","recipe":"goldeneye-source","access":["udp"],"port":27120,"span":1,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"customRuntime":true,"slow":true,"wine32":true,"ubuntuBundle":true,"requiresData":true,"max":16,"ubuntuImport":"Place GoldenEye_Source_v5.0.6_full_server_windows.7z in /opt/playbound-import and run Forge maintenance. The Windows Source 2007 SDK installs automatically.","windowsPrepared":true,"ownerFolder":"Source 2007 Dedicated Server","ownerSource":"ges"},"vintage-story":{"title":"Vintage Story","recipe":"vintage-story","access":["tcp","udp"],"port":42420,"span":1,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"ubuntuBundle":true,"slow":true,"windowsPrepared":true,"ownerFolder":"Vintage Story Windows server","max":16,"ownerSource":"vintage","both":true},"trackmania":{"title":"Trackmania","recipe":"trackmania","access":["udp","tcp"],"port":23520,"span":2,"maps":[],"rooms":1,"lobby":true,"mode":"LAN · 25 training tracks","managed":true,"ubuntuBundle":true,"slow":true,"customRuntime":true,"windowsPrepared":true,"ownerFolder":"TrackmaniaServer","max":16,"ownerSource":"trackmania","both":true},"unreal-tournament":{"title":"Unreal Tournament","recipe":"unreal-tournament","access":["udp","udp+1"],"port":27770,"span":2,"maps":["DM-Deck16]["],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"ubuntuBundle":true,"min":2,"windowsPrepared":true,"ownerFolder":"Unreal Tournament","max":16,"ownerSource":"oldunreal"},"arma-3":{"title":"Arma 3","recipe":"arma-3","access":["udp","udp+1","udp+2","udp+3","udp+4"],"port":2402,"span":6,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"customRuntime":true,"slow":true,"ubuntuBundle":true,"requiresData":true,"max":10,"ubuntuImport":"Copy a clean Linux Arma 3 Dedicated Server (Steam tool 233780) to /opt/playbound-import/arma-3. Run Forge maintenance. Base game only, no Workshop mods.","previousMax":16}}''')
import os
from pathlib import Path
import re
import secrets
import socket
import shutil
import sys
import time
import uuid

FORGE = json.loads('''{"arma-cold-war-assault-remastered":{"title":"Arma: Cold War Assault Remastered","recipe":"arma-cold-war-assault-remastered","access":["udp"],"port":1985,"span":1,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"ubuntuBundle":true,"requiresData":true,"max":16,"ubuntuImport":"Copy the original Remastered 3.05 folder with PoseidonServer into /opt/playbound-import/Remastered, then run Forge maintenance. CSLA II and FDF download automatically.","windowsPrepared":true,"ownerFolder":"Remastered","ownerSource":"gog"},"arma-cold-war-assault-remastered:csla-ii":{"title":"Arma · CSLA II","recipe":"arma-cold-war-assault-remastered","access":["udp"],"port":1986,"span":1,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"cwrMod":{"id":"csla-2.2","folder":"@CSLA","package":"arma-cwr-csla","files":["Bin/config.bin","AddOns/BDM_Avignon.pbo"]},"ubuntuBundle":true,"requiresData":true,"max":16,"ubuntuImport":"Copy the original Remastered 3.05 folder with PoseidonServer into /opt/playbound-import/Remastered, then run Forge maintenance. CSLA II and FDF download automatically.","windowsPrepared":true,"ownerFolder":"Remastered with CSLA II","ownerSource":"csla"},"arma-cold-war-assault-remastered:fdfmod":{"title":"Arma · FDF Mod","recipe":"arma-cold-war-assault-remastered","access":["udp"],"port":1987,"span":1,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"cwrMod":{"id":"fdf-mod-1.3","folder":"finmod","package":"arma-cwr-fdf","files":["bin/config.cpp","addons/apcrus.pbo"]},"ubuntuBundle":true,"requiresData":true,"max":16,"ubuntuImport":"Copy the original Remastered 3.05 folder with PoseidonServer into /opt/playbound-import/Remastered, then run Forge maintenance. CSLA II and FDF download automatically.","windowsPrepared":true,"ownerFolder":"Remastered with FDF Mod","ownerSource":"fdfmod"},"soldier-of-fortune-platinum-edition:openmerc":{"title":"Soldier of Fortune · openMERC","recipe":"soldier-of-fortune-platinum-edition","access":["udp","udp+1"],"port":28912,"span":2,"maps":["dm/nycdm1"],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"min":2,"ubuntuBundle":true,"requiresData":true,"max":16,"ubuntuImport":"Copy the original pak0.pak through pak3.pak and gs.pak from Soldier of Fortune Platinum into /opt/playbound-import/sof/base, then run Forge maintenance.","windowsPrepared":true,"ownerFolder":"Soldier of Fortune with openMERC","ownerSource":"openmerc"},"deus-ex-goty-edition:hx-coop":{"title":"Deus Ex · HX Co-op","recipe":"deus-ex-goty-edition","access":["udp","udp+1"],"port":7790,"span":3,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"wine32":true,"slow":true,"min":2,"ubuntuBundle":true,"requiresData":true,"max":8,"ubuntuImport":"Copy the original Deus Ex GOTY 1.112fm folder into /opt/playbound-import/Deus Ex, then run Forge maintenance. HX installs automatically.","windowsPrepared":true,"ownerFolder":"Deus Ex","ownerSource":"hx"},"medal-of-honor-allied-assault":{"title":"Medal of Honor: Allied Assault","recipe":"medal-of-honor-allied-assault","access":["udp"],"port":12203,"span":1,"maps":["dm/mohdm1"],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"ubuntuBundle":true,"requiresData":true,"max":16,"ubuntuImport":"Copy the seven original Pak0.pk3 through Pak6.pk3 files from main into /opt/playbound-import/openmohaa/main, then run Forge maintenance.","windowsPrepared":true,"ownerFolder":"OpenMoHAA","ownerSource":"mohaa"},"star-wars-jedi-knight-ii":{"title":"Star Wars Jedi Knight II: Jedi Outcast","recipe":"star-wars-jedi-knight-ii","access":["udp"],"port":28070,"span":1,"maps":["ffa_bespin"],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"ubuntuBundle":true,"requiresData":true,"max":16,"ubuntuImport":"Copy assets0.pk3, assets1.pk3, assets2.pk3 and assets5.pk3 from GameData/base into /opt/playbound-import/jedi-outcast/base, then run Forge maintenance.","windowsPrepared":true,"ownerFolder":"GameData","ownerSource":"gog"},"triplea":{"title":"TripleA","recipe":"triplea","access":["tcp"],"port":3303,"span":1,"maps":[],"rooms":1,"lobby":true,"mode":"Public TripleA lobby","managed":true,"ubuntuBundle":true,"slow":true,"customRuntime":true,"windowsPrepared":true,"ownerFolder":"TripleA game-headless","max":16,"ownerSource":"triplea","tcp":true},"bombsquad":{"title":"BombSquad","recipe":"bombsquad","access":["udp"],"port":43210,"span":1,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"ubuntuBundle":true,"windows":true,"windowsMaps":[],"min":2,"max":8},"wolfenstein-enemy-territory":{"title":"Wolfenstein: Enemy Territory","recipe":"wolfenstein-enemy-territory","access":["udp"],"port":27950,"span":1,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"ubuntuBundle":true,"windows":true,"windowsMaps":["oasis","battery","goldrush","radar","railgun"],"min":2,"max":16},"freedoom:zandronum":{"title":"Freedoom · Zandronum","recipe":"freedoom","access":["udp"],"port":10666,"span":1,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"ubuntuBundle":true,"windows":true,"windowsMaps":["map01","map02","map03","map04","map05","map06"],"min":2,"max":16},"re-volt-rvgl:rvgl-online":{"title":"Re-Volt · RVGL Online","recipe":"re-volt-rvgl","access":["udp"],"port":2310,"span":1,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"ubuntuBundle":true,"slow":true,"windowsPrepared":true,"ownerFolder":"RVGL","max":16,"ownerSource":"rvgl"},"quake-ii-enhanced:original":{"title":"Quake II · Original","recipe":"quake-ii-original","access":["udp"],"port":27986,"span":1,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"ubuntuBundle":true,"requiresData":true,"max":16,"ubuntuImport":"Copy pak0.pak, pak1.pak and pak2.pak from the original release into /opt/playbound-import/quake2/baseq2, then run Forge maintenance.","windowsPrepared":true,"ownerFolder":"Quake II","ownerSource":"gog"},"soldier-of-fortune-platinum-edition":{"title":"Soldier of Fortune Platinum","recipe":"soldier-of-fortune-platinum-edition","access":["udp","udp+1"],"port":28910,"span":2,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"wine32":true,"slow":true,"min":2,"ubuntuBundle":true,"requiresData":true,"max":16,"ubuntuImport":"Copy the original 1.07f Soldier of Fortune Platinum folder, including SoF.exe and base, into /opt/playbound-import/sof, then run Forge maintenance.","windowsPrepared":true,"ownerFolder":"Soldier of Fortune","ownerSource":"gog"},"team-fortress-2:open-fortress":{"title":"Open Fortress","recipe":"open-fortress","access":["udp"],"port":27150,"span":1,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"customRuntime":true,"slow":true,"ubuntuBundle":true,"requiresData":true,"max":16,"ubuntuImport":"Place the reviewed open_fortress.7z in /opt/playbound-import and run Forge maintenance. The previous2021 SDK installs automatically. The first start also needs space for the TF2 server.","windowsPrepared":true,"ownerFolder":"Source SDK 2013 Dedicated Server (previous2021)","ownerSource":"openfortress"},"battlefield-1942-anthology":{"title":"Battlefield 1942","recipe":"battlefield-1942-anthology","access":["udp"],"port":14567,"span":1,"maps":["berlin"],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"ubuntuBundle":true,"min":2,"windowsPrepared":true,"ownerFolder":"Battlefield 1942 Server","max":16,"ownerSource":"bf42"},"goldeneye-source":{"title":"GoldenEye: Source","recipe":"goldeneye-source","access":["udp"],"port":27120,"span":1,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"customRuntime":true,"slow":true,"wine32":true,"ubuntuBundle":true,"requiresData":true,"max":16,"ubuntuImport":"Place GoldenEye_Source_v5.0.6_full_server_windows.7z in /opt/playbound-import and run Forge maintenance. The Windows Source 2007 SDK installs automatically.","windowsPrepared":true,"ownerFolder":"Source 2007 Dedicated Server","ownerSource":"ges"},"vintage-story":{"title":"Vintage Story","recipe":"vintage-story","access":["tcp","udp"],"port":42420,"span":1,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"ubuntuBundle":true,"slow":true,"windowsPrepared":true,"ownerFolder":"Vintage Story Windows server","max":16,"ownerSource":"vintage","both":true},"trackmania":{"title":"Trackmania","recipe":"trackmania","access":["udp","tcp"],"port":23520,"span":2,"maps":[],"rooms":1,"lobby":true,"mode":"LAN · 25 training tracks","managed":true,"ubuntuBundle":true,"slow":true,"customRuntime":true,"windowsPrepared":true,"ownerFolder":"TrackmaniaServer","max":16,"ownerSource":"trackmania","both":true},"unreal-tournament":{"title":"Unreal Tournament","recipe":"unreal-tournament","access":["udp","udp+1"],"port":27770,"span":2,"maps":["DM-Deck16]["],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"ubuntuBundle":true,"min":2,"windowsPrepared":true,"ownerFolder":"Unreal Tournament","max":16,"ownerSource":"oldunreal"},"arma-3":{"title":"Arma 3","recipe":"arma-3","access":["udp","udp+1","udp+2","udp+3","udp+4"],"port":2402,"span":6,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"customRuntime":true,"slow":true,"ubuntuBundle":true,"requiresData":true,"max":10,"ubuntuImport":"Copy a clean Linux Arma 3 Dedicated Server (Steam tool 233780) to /opt/playbound-import/arma-3. Run Forge maintenance. Base game only, no Workshop mods.","previousMax":16}}''')
FORGE_SOCKET = '/run/playbound-forge/control'
STATE = Path('/var/lib/playbound-connector')
SOCKET = '/run/playbound-local/control'
API = '/api/hosting/self-hosted/agent'


class Unauthorized(Exception):
    pass


def send(key, payload):
    client = http.client.HTTPSConnection('playbound.club', timeout=12)
    try:
        client.request('POST', API, json.dumps(payload), {
            'Content-Type': 'application/json', 'Authorization': 'Bearer ' + key})
        response = client.getresponse()
        if response.status in (401, 403):
            raise Unauthorized
        if response.status != 200:
            raise OSError('Gateway temporarily unavailable')
        return json.loads(response.read(8192))
    finally:
        client.close()


def local(request):
    with socket.socket(socket.AF_UNIX) as client:
        client.settimeout(30)
        client.connect(SOCKET)
        client.sendall(json.dumps(request).encode() + b'\n')
        return json.loads(client.makefile().read(140000 if request.get('action') == 'rvgl' else 65536))


def forge(request):
    with socket.socket(socket.AF_UNIX) as client:
        client.settimeout(3)
        client.connect(FORGE_SOCKET)
        client.sendall(json.dumps(request).encode() + b'\n')
        with client.makefile('rb') as stream:
            reply = json.loads(stream.read(8192))
    if not isinstance(reply, dict) or 'error' in reply:
        raise ValueError('Private room request refused')
    return reply


def forge_operation(game, action):
    if action not in ('start', 'stop', 'status', 'restart'):
        raise ValueError('Unsupported private room operation')
    reply = forge(dict(game=game, action=action))
    if (reply.get('port') != FORGE[game]['port'] or type(reply.get('online')) is not bool
            or reply.get('phase') not in (None, 'starting', 'stopping', 'blocked', 'failed') or (reply['online'] and reply.get('phase'))):
        raise ValueError('Invalid private room result')
    result = {k: reply[k] for k in ('port', 'online', 'phase', 'cpuCores', 'rssMB') if k in reply}
    for field in ('players', 'bots'):
        n = reply.get(field)
        result[field] = n if reply['online'] and type(n) is int and 0 <= n <= 16 else None
    return dict(**result, map='default' if reply['online'] else None, free=shutil.disk_usage(STATE).free)


PUBLIC_KEY = None


def public_key():
    """The machine's public key. Owners lock game keys with it, so nobody in between can read them."""
    global PUBLIC_KEY
    if PUBLIC_KEY is None:
        try:
            value = local(dict(action='public-key')).get('publicKey')
            if isinstance(value, str) and re.fullmatch('[A-Za-z0-9+/]{388,398}={0,2}', value):
                PUBLIC_KEY = value
        except (OSError, ValueError, AttributeError):
            pass
    return PUBLIC_KEY


PREVIOUS = None


def cpu_sample():
    global PREVIOUS
    fields = Path('/proc/stat').read_text().partition('\n')[0].split()
    if len(fields) < 5 or fields[0] != 'cpu' or not all(t.isdecimal() for t in fields[1:9]):
        PREVIOUS = None
        return None
    ticks = list(map(int, fields[1:9]))
    sample = (sum(ticks), ticks[3])
    last, PREVIOUS = PREVIOUS, sample
    if last and sample[0] > last[0]:
        return round(max(0, min(1, (sample[1] - last[1]) / (sample[0] - last[0]))) * (os.cpu_count() or 1), 2)


def bundled_game(key):
    # On a private host the existing approval policy always wins.
    if not FORGE.get(key, {}).get('ubuntuBundle'):
        return False
    if os.path.lexists('/etc/playbound/forge-rooms.json') or os.path.lexists(FORGE_SOCKET):
        return False
    root = Path('/usr/local/lib/playbound') / ('quake-ii-original' if key == 'quake-ii-enhanced:original' else key.split(':')[0])
    if key == 'team-fortress-2:open-fortress':
        root = root.parent/'open-fortress'
        if not os.access('/usr/games/steamcmd', os.X_OK):
            return False
    if key == 'triplea' and not os.access(root/'jre/bin/java', os.X_OK):
        return False
    if FORGE[key].get('wine32'):
        if not (os.access('/usr/bin/wine', os.X_OK) and os.access('/usr/bin/wineserver', os.X_OK)
                and Path('/usr/lib/i386-linux-gnu/wine/i386-unix/ntdll.so').is_file()):
            return False
        if key == 'goldeneye-source':
            return os.access('/usr/bin/Xvfb', os.X_OK) and all((root/name).is_file() for name in (
                '.forge-ready','srcds.exe','bin/engine.dll','gesource/gameinfo.txt','gesource/bin/server.dll',
                'gesource/maps/ge_archives.bsp','defaults/cfg/server.cfg'))
        hx = key == 'deus-ex-goty-edition:hx-coop'
        root = root.parent / ('deus-ex-hx' if hx else 'sof-platinum')
        files = (('System/HCC.exe','System/HXDefault.ini','System/HX.u','System/HX.dll',
                  'System/DeusEx.u','System/Engine.dll','Maps/01_NYC_UNATCOIsland.dx') if hx else
                 ('SoF.exe','base/gamex86.dll','base/player.dll','base/pak0.pak','base/pak1.pak',
                  'base/pak2.pak','base/pak3.pak','base/gs.pak'))
        return all((root/name).is_file() for name in ('.forge-ready', *files))
    if key == 'soldier-of-fortune-platinum-edition:openmerc':
        root = root.parent/'openmerc'
    if FORGE[key].get('recipe') == 'arma-cold-war-assault-remastered':
        if not (os.access(root/'PoseidonServer', os.X_OK) and (root/'.forge-ready').is_file()
                and all((root/name).is_file() for name in ('BIN/CONFIG.BIN','DTA/Abel.pbo','Worlds/abel.wrp'))
                and any((root/'MPMissions').glob('*/mission.sqm'))):
            return False
        edition = FORGE[key].get('cwrMod')
        if not edition:
            return key == 'arma-cold-war-assault-remastered'
        package = root.parent/edition['package']
        return ((package/'.forge-ready').is_file()
                and all((package/'mods'/edition['folder']/name).is_file() for name in ('mod.json', *edition['files'])))
    if key == 'bombsquad' and not os.access(root/'python/bin/python3.14', os.X_OK):
        return False
    if key == 're-volt-rvgl:rvgl-online' and not all(os.access(exe, os.X_OK) for exe in (
            root/'rvgl.64','/usr/bin/Xvfb','/usr/bin/xdotool','/usr/bin/import-im6.q16')):
        return False
    files = {
        'triplea': ('jre/bin/java','bin/game-headless.jar','.triplea-root','maps/world_war_ii_classic/map/games/classic.xml'),
        'trackmania': ('TrackmaniaServer','Packs/Trackmania.Title.Pack.Gbx','Packs/resource.pak','Packs/dedicated.pak',
                       'Packs/dedicated_TMStadium.pak',*[f'UserData/Maps/Campaigns/Training/Training - {i:02}.Map.Gbx' for i in range(1,26)]),
        'arma-3': ('arma3server_x64','addons/missions_f.pbo','battleye/beserver_x64.so','battleye/beserver.so','battleye/eula.txt','libsteam_api.so','steamclient.so'),
        'team-fortress-2:open-fortress': ('srcds_linux','bin/steamclient.so','open_fortress/bin/server.so',
                                          'open_fortress/gameinfo.txt','open_fortress/maps/dm_2fort.bsp','defaults/cfg/server.cfg'),
        're-volt-rvgl:rvgl-online': ('rvgl.64','gamecontrollerdb.txt','lib/libunistring.so.2','levels/nhood2/nhood2.inf','cars/rc/body.prm'),
        'wolfenstein-enemy-territory': ('etlded.x86_64', 'legacy/qagame.mp.x86_64.so',
                                       'etmain/pak0.pk3', 'etmain/pak1.pk3', 'etmain/pak2.pk3'),
        'quake-ii-enhanced:original': ('q2ded', 'baseq2/game.so', 'baseq2/pak0.pak', 'baseq2/pak1.pak', 'baseq2/pak2.pak'),
        'star-wars-jedi-knight-ii': ('linux-amd64/jk2mvded', 'base/assetsmv.pk3', 'base/assetsmv2.pk3',
                                     'base/assets0.pk3', 'base/assets1.pk3', 'base/assets2.pk3', 'base/assets5.pk3'),
        'medal-of-honor-allied-assault': ('omohaaded', 'game.so', 'main/Pak0.pk3', 'main/Pak1.pk3', 'main/Pak2.pk3',
                                          'main/Pak3.pk3', 'main/Pak4.pk3', 'main/Pak5.pk3', 'main/pak6.pk3'),
        'battlefield-1942-anthology': ('bf1942_lnxded', 'mods/bf1942/settings/serversettings.con',
                                       'mods/bf1942/archives/bf1942/levels/berlin.rfa'),
        'soldier-of-fortune-platinum-edition:openmerc': ('openMerc-ded', 'openmerc/gamex86.so', 'openmerc/player.so',
            'openmerc/zz_openmerc.pak', 'base/pak0.pak', 'base/pak1.pak', 'base/pak2.pak', 'base/pak3.pak', 'base/gs.pak'),
        'unreal-tournament': ('System/ucc-bin-amd64', 'System/Engine.so', 'System/Core.so', 'System/libSDL3.so.0',
                              'System/Botpack.u', 'System/Default.ini', 'Maps/DM-Deck16][.unr'),
        'vintage-story': ('dotnet/dotnet', 'dotnet/host/fxr/10.0.16/libhostfxr.so',
                          'VintagestoryServer.dll', 'VintagestoryServer.runtimeconfig.json',
                          'VintagestoryAPI.dll', 'VintagestoryLib.dll', 'Mods/VSSurvivalMod.dll',
                          'Mods/VSEssentials.dll', 'Mods/VSCreativeMod.dll'),
        'bombsquad': ('dist/bombsquad_headless', 'bombsquad_server', 'python/bin/python3.14',
                      'python/lib/libpython3.14.so.1.0', 'python/lib/python3.14/os.py'),
        'freedoom:zandronum': ('zandronum-server', 'freedoom2.wad', 'skulltag_actors.pk3', 'zandronum.pk3'),
    }[key]
    return (os.access(root/files[0], os.X_OK) and (root/'.forge-ready').is_file()
            and all((root/name).is_file() for name in files))


def capabilities():
    games = ['openarena']
    reborn = Path('/usr/local/lib/playbound/battlefield-1943-reborn')
    licensed = Path('/var/lib/playbound/bf1943-data/game')
    if (os.access(reborn/'bf1943-server', os.X_OK) and os.access(reborn/'bin/bf1943', os.X_OK)
            and (licensed/'default.xex').is_file() and (licensed/'dist').is_dir()):
        games.append('battlefield-1943:reborn')
    for key,spec in GAMES.items():
        if 'mod' in spec:
            directory = Path('/usr/local/lib/playbound') / spec['mod']
            if os.access(directory/'OpenRA.Server',os.X_OK) and (directory/'mods'/spec['mod']/'mod.yaml').is_file():
                games.append(key)
    if os.access('/usr/games/teeworlds-server', os.X_OK):
        games.append('teeworlds')
    if os.access('/usr/lib/minetest/minetestserver', os.X_OK) and Path('/usr/share/games/minetest/games/minetest_game/game.conf').is_file():
        games.append('luanti')
    for slug,exe in [('supertuxkart','/usr/games/supertuxkart'),('battle-for-wesnoth','/usr/local/lib/playbound/wesnothd')]:
        if os.access(exe,os.X_OK):
            games.append(slug)
    if os.access('/usr/lib/games/assaultcube/ac_server',os.X_OK) and Path('/var/lib/assaultcube/gamedata/packages/maps').is_dir():
        games.append('assaultcube')
    root = Path('/usr/local/lib/playbound')
    if os.access('/usr/games/pyrogenesis', os.X_OK) and Path('/usr/share/games/0ad/mods/public/public.zip').is_file():
        games.append('0ad')
    if os.access('/usr/games/warzone2100.real', os.X_OK) and all(
            (Path('/usr/share/games/warzone2100') / name).is_file() for name in ('base.wz','mp.wz')):
        games.append('warzone-2100')
    pique = root/'openspades/piqueserver'
    if (pique/'__main__.py').is_file() and all(
            (pique/'config/maps'/(name+'.txt')).is_file() for name in GAMES['openspades']['maps']):
        games.append('openspades')
    for key, executable, assets in [
        ('space-station-14', 'Robust.Server', ['Robust.Server.dll', 'build.json',
            'Resources/Assemblies/Content.Server.dll', 'dotnet/shared/Microsoft.NETCore.App/10.0.16/libcoreclr.so',
            'dotnet/host/fxr/10.0.16/libhostfxr.so']),
        ('rimworld:rimworld-together', 'RTServer', ['.verified']),
        ('rollercoaster-tycoon:openrct2','openrct2-cli',['libopenrct2.so','start.park','data/sequence/openrct2.parkseq']),
        ('sonic-robo-blast-2-kart','srb2kart',['srb2.srb','maps.kart','gfx.kart','chars.kart',
                                             'bonuschars.kart','textures.kart','sounds.kart','music.kart']),
        ('morrowind', 'tes3mp-server.x86_64', ['server/scripts/serverCore.lua','server/data/requiredDataFiles.json']),
        ('veloren', 'veloren-server-cli', ['assets/common/abilities/ability_set_manifest.ron']),
        ('unvanquished','daemonded',['nacl_loader','nacl_helper_bootstrap','pkg/map-plat23_1.14.dpk',
                                   'pkg/map-parpax_2.8.dpk','pkg/map-chasm_1.3.dpk']),
    ]:
        if os.access(root/key/executable, os.X_OK) and all((root/key/file).is_file() for file in assets):
            games.append(key)
    if os.access(root/'flightgear/fgms', os.X_OK):
        games.append('flightgear')
    for slug, executable, data in [
        ('red-eclipse', 'bin/amd64/redeclipse_server_linux', 'data/maps/rift.mpz'),
        ('xonotic', 'xonotic-linux64-dedicated', 'data/xonotic-20230620-maps.pk3'),
        ('factorio', 'bin/x64/factorio', 'data/server-settings.example.json'),
        ('terraria', 'TerrariaServer.bin.x86_64', 'TerrariaServer.exe'),
        ('hypersomnia', 'bin/Hypersomnia', 'share/hypersomnia/default_config.json'),
    ]:
        if os.access(root/slug/executable,os.X_OK) and (root/slug/data).is_file():
            games.append(slug)
    hc = Path('/usr/local/lib/playbound/hc')
    if all(os.access(hc/name,os.X_OK) for name in ('server','lib/ld-linux-x86-64.so.2')) and (hc/'data/index.yaml').is_file():
        games.append('hurry-curry')
    if os.access('/usr/bin/java',os.X_OK):
        for slug in ('ysoccer','mindustry'):
            if Path('/usr/local/lib/playbound/'+slug+'.jar').is_file():
                games.append(slug)
    if os.access('/usr/local/lib/playbound/hedgewars-server', os.X_OK):
        games.append('hedgewars')
    if os.access('/usr/games/freeciv-server', os.X_OK):
        games.append('freeciv')
    if os.access('/usr/games/bzfs', os.X_OK):
        games.append('bzflag')
    if os.access('/usr/games/openttd', os.X_OK) and Path('/usr/share/games/openttd/baseset/opengfx/opengfx.obg').is_file():
        games.append('openttd')
    if os.access('/usr/games/DDNet-Server', os.X_OK) and all((Path('/usr/share/games/ddnet/data/maps') / (m + '.map')).is_file() for m in GAMES['teeworlds:ddnet']['maps']):
        games.append('teeworlds:ddnet')
    # These download on first start. Offer only the ones this machine can hold in memory.
    # Firmware reserves a little, so a machine sold as 8 GB reports slightly less.
    memory = os.sysconf('SC_PAGE_SIZE') * os.sysconf('SC_PHYS_PAGES') / 1024**3
    steam = os.access('/usr/games/steamcmd', os.X_OK)
    machine_key = public_key()
    games.extend(key for key, spec in GAMES.items()
                 if 'steam' in spec and (machine_key or 'key' not in spec['steam']) and (steam or 'totem' in spec['steam']) and memory >= spec['steam']['memoryGB'] * .9
                 and Path(spec['steam'].get('needs', '/')).exists())
    games.extend(key for key in FORGE if bundled_game(key))
    try:
        qualified = forge(dict(action='games'))['games']
        if isinstance(qualified, list):
            games.extend(key for key in FORGE if key in qualified and key not in games)
    except (KeyError, ValueError, OSError):
        pass
    disk = shutil.disk_usage(STATE)
    info = dict(system="ubuntu", cores=os.cpu_count() or 1, rosterV1=True, settingsV1=True, modsV1=True, worldsV1=True, games=games, rooms=10,
                free=disk.free, diskTotal=disk.total)
    if bundled_game('re-volt-rvgl:rvgl-online'):
        info['rvglLobbyV1'] = True
    if machine_key:
        info['publicKey'] = machine_key
    try:
        state = Path('/usr/local/lib/playbound/install-status').read_text().strip()
        if state in ('installing', 'ready', 'partial', 'failed'):
            info['gameInstall'] = state
    except OSError:
        pass
    try:
        idle = cpu_sample()
        if idle is not None:
            info['idleCores'] = idle
    except (ValueError, OSError):
        pass
    for field, name in (('availableMB', 'MemAvailable:'), ('totalMB', 'MemTotal:')):
        try:
            info[field] = int(next(line for line in Path('/proc/meminfo').read_text().splitlines()
                                   if line.startswith(name)).split()[1]) // 1024
        except (StopIteration, IndexError, ValueError, OSError):
            pass
    return info


def execute(job):
    payload = job['payload']
    op = payload['action']
    if op == 'rvgl':
        game = payload.get('game')
        slot = payload.get('room', 1)
        if (game != 're-volt-rvgl:rvgl-online' or type(slot) is not int or slot != 1
                or set(payload) - {'action','room','game','input'} or not bundled_game(game)):
            raise ValueError('Invalid lobby operation')
        port = GAMES[game]['port']
        data = local(dict(action=op, job=str(uuid.UUID(job['key'])), port=port, input=payload['input']))
        return dict(frame=data['frame'], free=data['free'], port=port, online=True, map=None, players=None, bots=None)
    if op not in ('status', 'start', 'restart', 'stop', 'map', 'configure', 'backup', 'restore', 'kick', 'key', 'add-mod', 'remove-mod',
                  'pack-world', 'send-world', 'receive-world'):
        raise ValueError('Invalid operation')
    game = payload.get('game', 'openarena')
    slot = payload.get('room', 1)
    if game in FORGE:
        uuid.UUID(job['key'])
        if type(slot) is not int or slot != 1 or set(payload) - {'action', 'room', 'game'}:
            raise ValueError('Invalid private room')
        if not bundled_game(game):
            return forge_operation(game, op)
        if op not in ('status','start','stop','restart'):
            raise ValueError('Invalid bundled room operation')
    if game not in GAMES or type(slot) is not int or not 1 <= slot <= GAMES[game].get('rooms',10):
        raise ValueError('Invalid game or room')
    port = GAMES[game]['port'] + slot - 1
    request = {'action': op, 'job': str(uuid.UUID(job['key'])), 'port': port}
    if op == 'kick':
        if game != 'openarena' or not re.fullmatch('[0-9a-f]{32}', payload.get('player', '')):
            raise ValueError('Invalid player handle')
        request['player'] = payload['player']
    if op == 'key':
        if 'key' not in GAMES[game].get('steam', {}) or not re.fullmatch('[A-Za-z0-9+/]{342}==', payload.get('secret', '')):
            raise ValueError('Invalid game key')
        request['secret'] = payload['secret']
    if op in ('add-mod', 'remove-mod'):
        if not GAMES[game].get('mods') or not re.fullmatch('[A-Za-z0-9_-][A-Za-z0-9._-]{0,59}/[a-z0-9_]{1,60}', payload.get('mod', '')):
            raise ValueError('Invalid mod')
        request['mod'] = payload['mod']
    if op in ('pack-world', 'send-world', 'receive-world'):
        if not GAMES[game].get('world'):
            raise ValueError('This game keeps no world')
        request['copy'] = str(uuid.UUID(payload['copy']))
        if op != 'pack-world':
            request['url'] = payload['url']
        if op == 'receive-world':
            if not re.fullmatch('[0-9a-f]{64}', payload['sha256']) or type(payload['bytes']) is not int:
                raise ValueError('Invalid world copy')
            request.update(sha256=payload['sha256'], bytes=payload['bytes'])
    if op == 'configure':
        request['limit'] = payload['limit']
    if 'map' in payload or op == 'map':
        if payload.get('map') not in GAMES[game]['maps']:
            raise ValueError('Invalid map')
        request['map'] = payload['map']
    data = local(request)
    if data.get('error'):
        raise ValueError('Agent refused operation')
    room = next((room for room in data['rooms'] if room['port'] == port), {})
    extra = {key: data[key] for key in ('backup', 'limit', 'savedMap', 'roster', 'worldReady', 'key', 'mods', 'installing', 'modError', 'copy') if key in data}
    if GAMES[game].get('lobby'):
        extra = {}
    if room.get('state') in ('starting','failed','stopping'):
        extra['phase'] = room['state']
    extra.update({key: room[key] for key in ('detail', 'joinPassword', 'adminPassword') if key in room})
    if room.get('resources'):
        extra.update(rssMB=room['resources']['rssBytes'] // 1048576,
                     cpuCores=round(room['resources']['cpuCores'], 3))
    return dict(**extra, port=port, online=room.get('state') == 'online', map=room.get('map'),
                players=room.get('players'), bots=room.get('bots'), free=data['free'])


def tick(record, transport=send):
    message = transport(record['identity'], dict(op='poll', id=record['id'], capabilities=capabilities()))
    job = message.get('job')
    if not job:
        return False
    ack = dict(op='ack', id=record['id'], key=job['key'], ok=False)
    try:
        ack.update(output=execute(job), ok=True)
    except (ValueError, OSError, TypeError, KeyError):
        pass
    transport(job['lease'], ack)
    return True


def serve():
    os.umask(0o077)
    state = STATE / 'connection.json'
    if sys.argv[1:] == ['pair']:
        if state.exists():
            raise ValueError("This machine is already linked")
        if sys.stdin.isatty():
            from getpass import getpass
            token = getpass('PlayBound pairing code: ').strip()
        else:
            token = sys.stdin.readline(80).strip()
        if not re.fullmatch('[a-f0-9]{64}', token):
            raise ValueError('Invalid pairing request')
        identity = secrets.token_hex(32)
        for attempt in range(3):
            try:
                machine = send(token, dict(op='pair', name=socket.gethostname()[:64], identity=identity, recover=attempt > 0))
                break
            except (OSError, http.client.HTTPException):
                if attempt == 2:
                    raise
                time.sleep(2)
        temp = STATE / 'pending'
        temp.write_text(json.dumps(dict(id=str(uuid.UUID(machine['id'])), identity=identity)))
        temp.replace(state)
        print(machine['id'])
        return
    if sys.argv[1:] == ['cloud']:
        deployment = str(uuid.UUID(Path('/etc/playbound-cloud-id').read_text().strip()))
        if not state.exists():
            tmp = STATE / 'pending'
            tmp.write_text(json.dumps(dict(id=deployment, identity=secrets.token_hex(32))))
            tmp.replace(state)
        record = json.loads(state.read_text())
        if record['id'] != deployment:
            raise ValueError('Machine identity mismatch')
        marker = STATE / 'enrolled'
        if not marker.exists():
            for _ in range(160):
                try:
                    reply = send(record['identity'], dict(op='cloud', id=deployment))
                    if reply.get('id') != deployment:
                        raise ValueError('Enrollment mismatch')
                    marker.touch()
                    break
                except (Unauthorized, OSError, http.client.HTTPException):
                    time.sleep(10)
            else:
                return
    record = json.loads(state.read_text())
    delay = 1
    while True:
        try:
            active = tick(record)
            delay = 1 if active else min(12, delay + 1)
        except Unauthorized:
            print('PlayBound connection revoked or expired. Reconnect this machine.', flush=True)
            return
        except (OSError, http.client.HTTPException, ValueError, KeyError, TypeError):
            delay = min(30, delay * 2)
        time.sleep(delay)


if __name__ == '__main__':
    serve()
