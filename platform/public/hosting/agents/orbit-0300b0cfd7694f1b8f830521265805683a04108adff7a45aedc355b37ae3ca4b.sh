set -euo pipefail
. /etc/os-release
test "$ID" = ubuntu && test "$VERSION_ID" = 24.04 && test "$(uname -m)" = x86_64 || exit 1
test "$(id -u)" = 0
test -d /run/systemd/system
if test ! -f /etc/playbound-pilot-owned; then
  if id pbhost >/dev/null 2>&1 || id pbconnector >/dev/null 2>&1 || test -e /var/lib/playbound || test -e /usr/local/bin/playbound-agent || test -e /etc/systemd/system/playbound-local.service || dpkg -s openarena-server >/dev/null 2>&1; then exit 1; fi
  test -z "$(ss -Hlun sport = :27960)"
  if dpkg -s minetest-server >/dev/null 2>&1; then exit 1; fi
  test -z "$(ss -Hlun sport = :30000)"
  for pkg in teeworlds-server bzflag-server openttd ddnet-server freeciv-server; do if dpkg -s "$pkg" >/dev/null 2>&1; then exit 1; fi; done
  touch /etc/playbound-pilot-owned
fi
umask 022
cat >/usr/local/bin/playbound-agent.new <<'PB_AGENT'
#!/usr/bin/python3
"""Local machine agent. Only the service account can open the control socket."""
import json
GAMES = json.loads('''{"openarena":{"title":"OpenArena","port":27960,"maps":["oa_dm1","oa_dm2","oa_dm3","oa_dm4","oa_dm5","oa_dm6","oa_dm7"],"windows":true},"teeworlds":{"title":"Teeworlds","port":8303,"maps":["dm1","dm2","dm3","dm6","dm7","dm8","dm9"],"windows":true},"luanti":{"title":"Luanti","port":30000,"maps":[],"world":true,"mode":"Minetest Game","windows":true},"assaultcube":{"title":"AssaultCube","windows":true,"access":["udp","udp+1"],"port":28763,"maps":[],"mode":"Server rotation","rooms":1,"min":2},"supertuxkart":{"title":"SuperTuxKart","windows":true,"port":2759,"maps":[],"mode":"Race lobby","min":2,"max":8},"mindustry":{"title":"Mindustry","port":6567,"maps":[],"mode":"Survival","world":true,"both":true,"windows":true},"ysoccer":{"title":"YSoccer","port":24500,"maps":[],"mode":"Match lobby","both":true,"lobby":true,"windows":true},"battle-for-wesnoth":{"title":"The Battle for Wesnoth","port":15000,"maps":[],"mode":"Multiplayer lobby","tcp":true,"lobby":true,"windows":true},"openra":{"title":"OpenRA · Red Alert","port":1234,"windows":true,"mod":"ra","tcp":true,"lobby":true,"mode":"Strategy lobby","maps":[]},"openhv":{"title":"OpenHV","port":1255,"windows":true,"mod":"hv","tcp":true,"lobby":true,"mode":"Strategy lobby","maps":[]},"earth-2140-trilogy:opene2140":{"title":"OpenE2140","port":1275,"windows":true,"mod":"e2140","tcp":true,"lobby":true,"mode":"Strategy lobby","maps":[]},"openra:combined-arms":{"title":"OpenRA · Combined Arms","port":1295,"windows":true,"mod":"ca","tcp":true,"lobby":true,"mode":"Strategy lobby","maps":[]},"openra:tiberian-dawn-hd":{"title":"OpenRA · Tiberian Dawn HD","port":1315,"windows":true,"mod":"cnc","tcp":true,"lobby":true,"mode":"Strategy lobby","maps":[]},"openra:ra2":{"title":"OpenRA · Romanov’s Vengeance","port":1335,"windows":true,"mod":"rv","tcp":true,"lobby":true,"mode":"Strategy lobby","maps":[]},"openra:crystallized-nexus":{"title":"OpenRA · Crystallized Nexus","port":1355,"windows":true,"mod":"cn","tcp":true,"lobby":true,"mode":"Strategy lobby","maps":[]},"hedgewars":{"title":"Hedgewars","port":46631,"maps":[],"mode":"Game lobby","tcp":true,"lobby":true,"windows":true},"freeciv":{"title":"Freeciv","port":5556,"maps":[],"mode":"Civilization","tcp":true,"world":true,"min":2,"windows":true},"bzflag":{"title":"BZFlag","port":5155,"maps":[],"mode":"Random free-for-all","both":true,"min":2,"windows":true},"openttd":{"title":"OpenTTD","port":3979,"maps":[],"mode":"Transport network","both":true,"world":true,"windows":true},"teeworlds:ddnet":{"recipe":"ddnet","title":"DDNet","windows":true,"port":28460,"maps":["Tutorial","LearnToPlay","Gold Mine","Sunny Side Up","Tsunami","coverage"]},"battlefield-1943:reborn":{"recipe":"battlefield-1943-reborn","requiresData":true,"windowsPrepared":true,"title":"Battlefield 1943 Reborn","port":18300,"rooms":10,"maps":["wake","guadalcanal","iwo","coral"],"mode":"Classic","min":2,"max":24},"red-eclipse":{"title":"Red Eclipse","windows":true,"access":["udp","udp+1"],"port":28801,"rooms":1,"maps":["rift","auster","cyanide","ennui","fortitude","institute","octavus","trespass"],"mode":"Arena","min":2},"xonotic":{"title":"Xonotic","port":26000,"maps":["stormkeep","afterslime","darkzone","finalrage","glowplant","fuse"],"mode":"Deathmatch","min":2,"windows":true},"flightgear":{"title":"FlightGear","port":5000,"maps":[],"mode":"Multiplayer relay","lobby":true,"windows":true},"factorio":{"title":"Factorio","port":34197,"maps":[],"mode":"Freeplay","world":true},"terraria":{"title":"Terraria","port":7777,"maps":[],"mode":"Classic world","tcp":true,"world":true,"slow":true,"windows":true},"hypersomnia":{"title":"Hypersomnia","port":8412,"maps":["de_cyberaqua","de_silo","fy_minilab"],"mode":"Casual","min":2,"windows":true},"hurry-curry":{"title":"Hurry Curry!","port":27032,"tcp":true,"maps":[],"mode":"Voting lobby","lobby":true,"windows":true},"0ad":{"title":"0 A.D.","port":20595,"maps":["mainland","alpine_lakes"],"min":2,"max":8,"rooms":1,"slow":true,"windows":true},"warzone-2100":{"title":"Warzone 2100","windows":true,"port":2100,"maps":["Sk-Clover","Sk-MizaMaze","Sk-Manhattan"],"tcp":true,"min":2,"max":8},"openspades":{"title":"OpenSpades","windows":true,"port":32887,"maps":["classicgen","random"],"mode":"Capture the flag","min":2},"morrowind":{"title":"Morrowind · TES3MP","windows":true,"port":25565,"maps":[],"world":true,"mode":"Cooperative world"},"veloren":{"title":"Veloren","windows":true,"port":14004,"tcp":true,"rooms":1,"maps":[],"world":true,"mode":"Adventure","slow":true},"unvanquished":{"title":"Unvanquished","windows":true,"port":27976,"min":2,"maps":["plat23","parpax","chasm"],"slow":true},"sonic-robo-blast-2-kart":{"title":"Sonic Robo Blast 2 Kart","windows":true,"port":5029,"slow":true,"maps":["MAP01","MAP02","MAP03"],"min":2,"mode":"Race"},"space-station-14":{"title":"Space Station 14","windows":true,"port":1212,"maps":[],"both":true,"world":true,"slow":true,"mode":"Station rounds"},"rimworld:rimworld-together":{"recipe":"rimworld-together","title":"RimWorld Together","windows":true,"port":25590,"maps":[],"world":true,"tcp":true,"mode":"Shared planet"},"rollercoaster-tycoon:openrct2":{"recipe":"openrct2","title":"OpenRCT2","port":11753,"maps":[],"world":true,"tcp":true,"mode":"Shared park","windows":true},"valheim":{"title":"Valheim","port":32456,"rooms":1,"maps":[],"mode":"Dedicated world","access":["udp","udp+1"],"world":true,"slow":true,"max":10,"fixed":true,"windowsPrepared":true,"ownerFolder":"Valheim dedicated server","ownerSource":"steam","steam":{"app":896660,"exe":"valheim_server.x86_64","memoryGB":4,"diskGB":5,"password":true}},"palworld":{"title":"Palworld","port":33010,"rooms":1,"maps":[],"mode":"Dedicated world","access":["udp","udp+2"],"world":true,"slow":true,"windowsPrepared":true,"ownerFolder":"PalServer","ownerSource":"steam","windowsMax":8,"steam":{"app":2394010,"exe":"Pal/Binaries/Linux/PalServer-Linux-Shipping","memoryGB":8,"diskGB":25}},"rust":{"title":"Rust","port":32950,"rooms":1,"maps":[],"mode":"Survival map","access":["udp","udp+1"],"world":true,"slow":true,"windowsPrepared":true,"ownerFolder":"RustDedicated","ownerSource":"steam","windowsMax":12,"steam":{"app":258550,"exe":"RustDedicated","memoryGB":6,"diskGB":20}},"project-zomboid":{"title":"Project Zomboid","port":32801,"rooms":1,"maps":[],"mode":"Dedicated world","access":["udp","udp+1"],"world":true,"slow":true,"windowsPrepared":true,"ownerFolder":"Project Zomboid Dedicated Server","ownerSource":"steam","windowsMax":8,"steam":{"app":380870,"exe":"jre64/bin/java","memoryGB":4,"diskGB":10}},"7-days-to-die":{"title":"7 Days to Die","port":32500,"rooms":1,"maps":[],"mode":"Navezgane","access":["tcp","udp","udp+1","udp+2","udp+3"],"world":true,"slow":true,"max":8,"both":true,"windowsPrepared":true,"ownerFolder":"7 Days to Die Dedicated Server","ownerSource":"steam","steam":{"app":294420,"exe":"7DaysToDieServer.x86_64","memoryGB":6,"diskGB":25}},"satisfactory":{"title":"Satisfactory","port":32777,"rooms":1,"maps":[],"mode":"Dedicated world","access":["tcp","udp","tcp+1"],"world":true,"slow":true,"both":true,"max":8,"windowsPrepared":true,"ownerFolder":"SatisfactoryDedicatedServer","ownerSource":"steam","steam":{"app":1690800,"exe":"Engine/Binaries/Linux/FactoryServer-Linux-Shipping","memoryGB":8,"diskGB":15,"adminPassword":true}},"team-fortress-2":{"title":"Team Fortress 2","port":27015,"rooms":1,"maps":["ctf_2fort","cp_dustbowl","cp_badlands","pl_badwater","pl_upward","koth_harvest_final"],"mode":"Casual match","access":["udp"],"slow":true,"min":2,"windowsPrepared":true,"ownerFolder":"Team Fortress 2 Dedicated Server","ownerSource":"steam-lan","windowsMax":16,"steam":{"app":232250,"exe":"srcds_linux64","memoryGB":2,"diskGB":20}},"counter-strike-source":{"title":"Counter-Strike: Source","port":27060,"rooms":1,"maps":["de_dust2","de_dust","de_inferno","de_nuke","de_train","cs_office","cs_italy"],"mode":"Casual match","access":["udp"],"slow":true,"min":2,"windowsPrepared":true,"ownerFolder":"Counter-Strike Source Dedicated Server","ownerSource":"steam-lan","windowsMax":16,"steam":{"app":232330,"exe":"srcds_linux","memoryGB":2,"diskGB":8,"needs":"/usr/lib/i386-linux-gnu/libtinfo.so.5"}},"core-keeper":{"title":"Core Keeper","port":1306,"rooms":1,"maps":[],"mode":"Dedicated world","access":["udp","udp+1"],"world":true,"slow":true,"max":8,"windowsPrepared":true,"ownerFolder":"Core Keeper Dedicated Server","ownerSource":"steam","steam":{"app":1963720,"exe":"CoreKeeperServer","memoryGB":4,"diskGB":4,"password":true,"needs":"/usr/bin/Xvfb"}},"necesse":{"title":"Necesse","port":14160,"rooms":1,"maps":[],"mode":"Dedicated world","access":["udp"],"world":true,"slow":true,"windowsPrepared":true,"ownerFolder":"Necesse Dedicated Server","ownerSource":"steam","windowsMax":8,"steam":{"app":1169370,"exe":"jre/bin/java","memoryGB":2,"diskGB":2}},"ark-survival-evolved":{"title":"ARK: Survival Evolved","port":32970,"rooms":1,"maps":[],"mode":"The Island","access":["udp","udp+1","udp+2"],"world":true,"slow":true,"max":8,"windowsPrepared":true,"ownerFolder":"ARK Survival Evolved Dedicated Server","ownerSource":"steam","steam":{"app":376030,"exe":"ShooterGame/Binaries/Linux/ShooterGameServer","memoryGB":8,"diskGB":30,"password":true}},"barotrauma":{"title":"Barotrauma","port":27220,"rooms":1,"maps":[],"mode":"Submarine crew","access":["udp","udp+1"],"world":true,"slow":true,"windowsPrepared":true,"ownerFolder":"Barotrauma Dedicated Server","ownerSource":"steam","windowsMax":16,"steam":{"app":1026340,"exe":"DedicatedServer","memoryGB":2,"diskGB":4}},"team-fortress-2:tf2-classified":{"recipe":"tf2-classified","title":"Team Fortress 2 Classified","port":28470,"rooms":1,"maps":["ctf_2fort","cp_dustbowl","cp_badlands","pl_badwater","pl_upward","koth_harvest_final","arena_granary","dom_oilcanyon"],"mode":"Casual match","access":["udp"],"slow":true,"min":2,"windowsPrepared":true,"ownerFolder":"TF2 Classified Dedicated Server","ownerSource":"steam-lan","windowsMax":16,"steam":{"app":3557020,"exe":"srcds_linux64","memoryGB":2,"diskGB":10,"base":"team-fortress-2"}},"fistful-of-frags":{"title":"Fistful of Frags","port":27650,"rooms":1,"maps":["fof_depot","fof_fistful","fof_cripplecreek","fof_desperados","fof_robertlee","fof_sweetwater","fof_winterlong"],"mode":"Shootout","access":["udp"],"slow":true,"min":2,"windowsPrepared":true,"ownerFolder":"Fistful of Frags Dedicated Server","ownerSource":"steam-lan","windowsMax":16,"steam":{"app":295230,"exe":"srcds_linux64","memoryGB":2,"diskGB":8}},"no-more-room-in-hell":{"title":"No More Room in Hell","port":27660,"rooms":1,"maps":["nmo_broadway","nmo_cabin","nmo_asylum","nmo_chinatown","nmo_lakeside","nms_arpley","nms_drugstore","nms_northway"],"mode":"Survival","access":["udp"],"slow":true,"min":2,"max":8,"windowsPrepared":true,"ownerFolder":"No More Room in Hell Dedicated Server","ownerSource":"steam-lan","steam":{"app":317670,"exe":"srcds_linux","memoryGB":2,"diskGB":12,"needs":"/usr/lib/i386-linux-gnu/libtinfo.so.5"}},"enshrouded":{"title":"Enshrouded","port":33130,"rooms":1,"maps":[],"mode":"Dedicated world","access":["udp"],"world":true,"slow":true,"windowsPrepared":true,"ownerFolder":"EnshroudedServer","ownerSource":"steam","windowsMax":8,"steam":{"app":2278520,"exe":"enshrouded_server.exe","memoryGB":8,"diskGB":10,"password":true,"wine":true,"needs":"/usr/lib/i386-linux-gnu/wine/i386-unix/ntdll.so"}},"ark-survival-ascended":{"title":"ARK: Survival Ascended","port":33100,"rooms":1,"maps":[],"mode":"The Island","access":["udp","udp+1"],"world":true,"slow":true,"steam":{"app":2430930,"exe":"ShooterGame/Binaries/Win64/ArkAscendedServer.exe","memoryGB":16,"diskGB":20,"password":true,"wine":true,"needs":"/usr/lib/i386-linux-gnu/wine/i386-unix/ntdll.so"}},"alien-swarm:alien-swarm-reactive-drop":{"recipe":"alien-swarm-reactive-drop","title":"Alien Swarm: Reactive Drop","port":28480,"rooms":1,"maps":["lobby","asi-jac1-landingbay_01","asi-jac2-deima","asi-jac3-rydberg","asi-jac4-residential","asi-jac6-sewerjunction","asi-jac7-timorstation","dm_desert"],"mode":"Co-op campaign","access":["udp"],"slow":true,"min":2,"max":8,"windowsPrepared":true,"ownerFolder":"Alien Swarm Reactive Drop","ownerSource":"steam-lan","steam":{"app":582400,"exe":"srcds_console.exe","memoryGB":2,"diskGB":12,"wine":true,"needs":"/usr/lib/i386-linux-gnu/wine/i386-unix/ntdll.so"}},"renegade-x":{"title":"Renegade X","port":28500,"rooms":1,"maps":["CNC-Canyon","CNC-Field","CNC-Islands","CNC-Walls","CNC-Mesa","CNC-Under","CNC-Volcano","CNC-Whiteout"],"mode":"Command & Conquer","access":["udp"],"slow":true,"min":2,"windowsPrepared":true,"ownerFolder":"Renegade X","ownerSource":"renx","windowsMax":8,"steam":{"totem":"release","exe":"Binaries/Win64/UDK.exe","memoryGB":8,"diskGB":22,"wine":true,"needs":"/usr/lib/i386-linux-gnu/wine/i386-unix/ntdll.so"}},"firestorm":{"title":"Firestorm","port":28520,"rooms":1,"maps":["CQ-Rift","CQ-Fissure","CQ-Pharaoh","CQ-Phoenix","CQ-ScrinSite","CQ-Snofall","CQ-StormPoint","CQ-Wasteland","CQ-FiringRange"],"mode":"Conquest","access":["udp"],"slow":true,"min":2,"steam":{"totem":"tsserver","exe":"Binaries/Win64/UDK.exe","memoryGB":4,"diskGB":6,"wine":true,"needs":"/usr/lib/i386-linux-gnu/wine/i386-unix/ntdll.so"}},"counter-strike-2":{"title":"Counter-Strike 2","port":27030,"rooms":1,"maps":["de_dust2","de_mirage","de_inferno","de_nuke","de_ancient","de_anubis","de_overpass","de_vertigo","de_train","cs_office","cs_italy"],"mode":"Casual match","access":["udp"],"slow":true,"min":2,"steam":{"app":730,"exe":"game/bin/linuxsteamrt64/cs2","memoryGB":4,"diskGB":75,"key":{"name":"Steam game server token","url":"https://steamcommunity.com/dev/managegameservers","link":"Open Steam’s game server page","steps":["Open Steam’s game server page and sign in. Your Steam account needs a verified phone number and at least one purchase, and it must own Counter-Strike 2.","Under “Create a new game server account”, enter 730 as the App ID. For the memo, type anything that helps you recognize it, such as PlayBound.","Select Create, then copy the Login Token that appears in the list.","Paste the token below. Use it for this server only."],"fields":[{"label":"Login Token","pattern":"[0-9a-fA-F]{32}","max":32}]}}},"unturned":{"title":"Unturned","port":27075,"rooms":1,"maps":["PEI","Washington","Yukon","Russia","Germany"],"mode":"Survival","access":["udp","udp+1","udp+2"],"world":true,"slow":true,"windowsPrepared":true,"ownerFolder":"U3DS","ownerSource":"steam-lan","windowsMax":16,"steam":{"app":1110390,"exe":"Unturned_Headless.x86_64","memoryGB":2,"diskGB":4,"key":{"name":"Steam game server token","url":"https://steamcommunity.com/dev/managegameservers","link":"Open Steam’s game server page","steps":["Open Steam’s game server page and sign in. Your Steam account needs a verified phone number and at least one purchase, and it must own Unturned.","Under “Create a new game server account”, enter 304930 as the App ID. For the memo, type anything that helps you recognize it, such as PlayBound.","Select Create, then copy the Login Token that appears in the list.","Paste the token below. Use it for this server only."],"fields":[{"label":"Login Token","pattern":"[0-9a-fA-F]{32}","max":32}]}}},"dont-starve-together":{"title":"Don’t Starve Together","port":11020,"windowsPort":10999,"rooms":1,"maps":[],"mode":"Survival world","access":["udp","udp+1","udp+2"],"world":true,"slow":true,"max":8,"windowsPrepared":true,"ownerFolder":"Don't Starve Together Dedicated Server","ownerSource":"steam-lan","windowsMax":6,"steam":{"app":343050,"exe":"bin64/dontstarve_dedicated_server_nullrenderer_x64","memoryGB":2,"diskGB":6,"key":{"name":"Klei server token","url":"https://accounts.klei.com/account/game/servers?game=DontStarveTogether","link":"Open Klei’s game server page","steps":["Open Klei’s game server page and sign in with the Klei account you use for Don’t Starve Together.","Under “Add New Server”, enter any Cluster Name, such as PlayBound, and select Add New Server.","Copy the Server Token that appears in the list. It is long, so copy all of it.","Paste the token below. Use it for this server only."],"fields":[{"label":"Server Token","pattern":"[!-~]{20,170}","max":170}]}}},"unfortunate-spacemen":{"title":"Unfortunate Spacemen","port":28490,"rooms":1,"maps":[],"mode":"Game lobby","access":["udp+1"],"slow":true,"min":2,"windowsPrepared":true,"ownerFolder":"Unfortunate Spacemen Dedicated Server","ownerSource":"steam-lan","windowsMax":16,"steam":{"app":824240,"exe":"UnfortunateSpacemen/Binaries/Win64/UnfortunateSpacemenServer.exe","memoryGB":4,"diskGB":12,"wine":true,"needs":"/usr/lib/i386-linux-gnu/wine/i386-unix/ntdll.so","key":{"name":"Steam game server token","url":"https://steamcommunity.com/dev/managegameservers","link":"Open Steam’s game server page","steps":["Open Steam’s game server page and sign in. Your Steam account needs a verified phone number and at least one purchase, and it must own Unfortunate Spacemen.","Under “Create a new game server account”, enter 408900 as the App ID. For the memo, type anything that helps you recognize it, such as PlayBound.","Select Create, then copy the Login Token that appears in the list.","Paste the token below. Use it for this server only."],"fields":[{"label":"Login Token","pattern":"[0-9a-fA-F]{32}","max":32}]}}},"aneurism-iv":{"title":"ANEURISM IV","port":27016,"rooms":1,"maps":["aneurismiv","misery"],"mode":"Persistent world","access":[],"world":true,"slow":true,"steam":{"app":2832030,"exe":"aniv_server.x86_64","memoryGB":8,"diskGB":4,"key":{"name":"SteamID and game server token","url":"https://steamcommunity.com/dev/managegameservers","link":"Open Steam’s game server page","steps":["In Steam, select your name in the top right, then Account details. Copy the 17-digit Steam ID under your account name. This makes you the server’s owner.","Open Steam’s game server page and sign in. Your Steam account needs a verified phone number and at least one purchase, and it must own ANEURISM IV.","Under “Create a new game server account”, enter 2773280 as the App ID. For the memo, type anything that helps you recognize it, such as PlayBound.","Select Create, then copy the Login Token that appears in the list.","Paste the Steam ID and token below. Use the token for this server only."],"fields":[{"label":"Steam ID (17 digits)","pattern":"76561[0-9]{12}","max":17,"show":true},{"label":"Login Token","pattern":"[0-9a-fA-F]{32}","max":32}]}}},"bombsquad":{"title":"BombSquad","recipe":"bombsquad","access":["udp"],"port":43210,"span":1,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"ubuntuBundle":true,"windows":true,"windowsMaps":[],"min":2,"max":8},"wolfenstein-enemy-territory":{"title":"Wolfenstein: Enemy Territory","recipe":"wolfenstein-enemy-territory","access":["udp"],"port":27950,"span":1,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"ubuntuBundle":true,"windows":true,"windowsMaps":["oasis","battery","goldrush","radar","railgun"],"min":2,"max":16},"freedoom:zandronum":{"title":"Freedoom · Zandronum","recipe":"freedoom","access":["udp"],"port":10666,"span":1,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"ubuntuBundle":true,"windows":true,"windowsMaps":["map01","map02","map03","map04","map05","map06"],"min":2,"max":16},"quake-ii-enhanced:original":{"title":"Quake II · Original","recipe":"quake-ii-original","access":["udp"],"port":27986,"span":1,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"ubuntuBundle":true,"requiresData":true,"max":16,"windowsPrepared":true,"ownerFolder":"Quake II","ownerSource":"gog"}}''')
import os
import pathlib
import socket
import socketserver
import subprocess
import sys
import time
import shutil
import signal
import uuid
import re
import hashlib

PLAYER_KEY = os.urandom(32)

ROOT = pathlib.Path('/var/lib/playbound')
SOCKET = '/run/playbound-local/control'
MAPS = GAMES['openarena']['maps']
PREFIX = b'\xff\xff\xff\xff'
ROOMS = {}
LEVELS = {}
LOADED = set()
WINE64 = '/usr/lib/wine/wine64'
RELEASE = '.playbound-release'
TOTEM_VERSIONS = 'https://version.totemarts.services'
TOTEM_FILES = 'https://patches.totemarts.services'
# Renegade X compiles shaders even without a screen, which needs Microsoft's own compiler.
DIRECTX = 'microsoft.dxsdk.d3dx.9.29.952.8.nupkg'
DIRECTX_URL = 'https://api.nuget.org/v3-flatcontainer/microsoft.dxsdk.d3dx/9.29.952.8/' + DIRECTX
DIRECTX_SHA256 = 'ead0906ae8a26c18a7525da7490127a2110f7c58f18293738283e30e97c6ea4b'
# UDK.exe starts through .NET, which Wine provides as a separate package.
MONO = 'wine-mono-8.1.0-x86.msi'
MONO_URL = 'https://github.com/madewokherd/wine-mono/releases/download/wine-mono-8.1.0/' + MONO
MONO_SHA256 = '0ed3ec533aef79b2f312155931cf7b1080009ac0c5b4c2bcfeb678ac948e0810'
# Exit codes of the Steam launch helper. Anything else came from the game.
STEAM_FAILURES = {75: 'disk', 76: 'download'}
# Where each game answers Steam's server query, counted from its room port.
SOURCE_QUERY = {'team-fortress-2': 0, 'counter-strike-source': 0, 'team-fortress-2:tf2-classified': 0, 'fistful-of-frags': 0,
                'no-more-room-in-hell': 0, 'core-keeper': 1, 'ark-survival-evolved': 2, 'enshrouded': 0,
                'alien-swarm:alien-swarm-reactive-drop': 0, 'counter-strike-2': 0, 'unfortunate-spacemen': 1}
# Lines each engine writes once players can join.
STEAM_READY = {
    'valheim': [rb': Game server connected\r?$'],
    'rust': [rb'Server startup complete'],
    'project-zomboid': [rb'\*\*\* SERVER STARTED \*\*\*'],
    'ark-survival-ascended': [rb'Server has completed startup and is now advertising for join'],
    'renegade-x': [rb'Bringing up level for play took'],
    'firestorm': [rb'Bringing up level for play took'],
    '7-days-to-die': [rb'INF StartGame done\r?$', rb'GameServer\.LogOn successful'],
    'unturned': [rb'Loading level: 100%'],
    'dont-starve-together': [rb'Sim paused\r?$'],
    'aneurism-iv': [rb'Steam GameServer authenticated\. Steam ID:', rb'has been loaded successfully\.', rb'Server started\.'],
}
# Lines that mean the publisher refused the owner's key.
KEY_REFUSED = {
    'dont-starve-together': rb'E_INVALID_TOKEN|E_EXPIRED_TOKEN|Your Server Will Not Start',
    'aneurism-iv': rb'Steam GameServer.*authentication failed',
}


def game_for(port):
    for game, spec in GAMES.items():
        if type(port) is int and spec['port'] <= port < spec['port'] + spec.get('rooms',10):
            return game
    raise ValueError('Unsupported game port')


def maps_for(port):
    return GAMES[game_for(port)]['maps'] or (['world'] if GAMES[game_for(port)].get('world') else ['default'])


def owns_socket(proc, port):
    # Confirm this child actually owns each required socket. Never report a
    # different process using the same port as a successful game start.
    base = pathlib.Path('/proc') / str(proc.pid)
    try:
        sockets = set()
        dirs = [base]
        if game_for(port) in ('battlefield-1943:reborn','bombsquad') or GAMES[game_for(port)].get('steam', {}).get('wine'):
            # Managers may spawn the game from a worker thread. Wine's own server holds a game's sockets.
            children = {pid for file in (base/'task').glob('*/children') for pid in file.read_text().split()}
            dirs.extend(pathlib.Path('/proc') / pid for pid in children)
        for fd in (fd for directory in dirs for fd in (directory / 'fd').iterdir()):
            try:
                sockets.add(os.readlink(fd))
            except FileNotFoundError:
                pass
        required = {'udp','tcp'} if GAMES[game_for(port)].get('both') else {'tcp'} if GAMES[game_for(port)].get('tcp') else {'udp'}
        if game_for(port) == 'satisfactory':
            required = {'tcp'}  # The game's UDP port can wait for a world. The API answers before that.
        for family in ['udp', 'udp6', 'tcp', 'tcp6']:
            protocol = family[:3]
            if protocol not in required:
                continue
            table = base / 'net' / family
            if not table.exists():
                continue
            for line in table.read_text().splitlines()[1:]:
                fields = line.split()
                if int(fields[1].split(':')[1], 16) == port and 'socket:[' + fields[9] + ']' in sockets:
                    if protocol == 'udp' or fields[3] == '0A':
                        required.discard(protocol)
                        if not required:
                            return True
    except OSError:
        return False
    return False


def tee_info(port):
    # Local, connected socket only. We support standard 0.7 maps and <=16 players.
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as udp:
        udp.settimeout(.35)
        try:
            udp.connect(('127.0.0.1', port))
            token = os.urandom(4)
            udp.send(bytes.fromhex('040000ffffffff05') + token + bytes(507))
            reply = udp.recv(1024)
            if len(reply) < 12 or reply[3:7] != token or reply[7] != 5:
                return None
            udp.send(b'!' + reply[8:12] + token + b'\xff' * 4 + b'gie3\x01')
            data = udp.recv(4096)
            if data[1:5] != token or data[13:18] != b'inf3\x01':
                return None
            _, _, _, name, _, stats = data[18:].split(b'\x00', 5)
            level = name.decode('ascii')
            if len(stats) >= 6 and max(stats[:2]) < 64 and stats[2] <= stats[3] <= 16 and level in maps_for(port):
                return {'map': level, 'players': stats[2], 'bots': None}
        except (OSError, ValueError):
            return None
    return None


def game_info(port):
    game = game_for(port)
    level = LEVELS[port]
    try:
        if game == 'teeworlds:ddnet':
            with socket.socket(socket.AF_INET,socket.SOCK_DGRAM) as s:
                s.settimeout(.5)
                s.connect(('127.0.0.1',port))
                token = os.urandom(1)
                s.send(b'\xff'*10 + b'gie3' + token)
                packet = s.recv(4096)
                fields = packet[14:].split(b'\0')
                if packet[:14] != b'\xff'*10 + b'inf3' or int(fields[0]) != token[0]:
                    return None
                level, players = fields[3].decode(), int(fields[6])
                if level not in maps_for(port):
                    return None
        else:
            import struct
            with socket.create_connection(('127.0.0.1', port), .5) as s:
                if game == 'openttd':
                    s.sendall(b'\x03\x00\x07')
                    size = int.from_bytes(s.recv(2,socket.MSG_WAITALL),'little')
                    if not 16 <= size <= 16384:
                        return None
                    data = s.makefile('rb').read(size-2)
                    if len(data)!=size-2 or data[0]!=6:
                        return None
                    players = data[-8]
                else:
                    s.sendall(b'BZFLAG\r\n\r\n\0\0qg')
                    data = b''
                    while len(data)<1024:
                        chunk = s.recv(1024)
                        if not chunk:
                            return None
                        data += chunk
                        at = data.find(b'qg')
                        if at>=2 and len(data)>=at+24:
                            break
                    if at<2 or not data.startswith(b'BZFS'):
                        return None
                    players = sum(struct.unpack_from('>6H',data,at+10))
        if 0<=players<=16:
            return dict(map=level,players=players,bots=None)
    except (OSError,ValueError,IndexError):
        pass
    return None


def unvanquished_info(port):
    challenge = os.urandom(8).hex()
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as udp:
            udp.settimeout(.4)
            udp.connect(('127.0.0.1', port))
            udp.send(PREFIX + b'getinfo ' + challenge.encode() + b'\n')
            header, body = udp.recv(4096).split(b'\n', 1)
            if header != PREFIX + b'infoResponse':
                return None
            fields = body.decode('ascii').strip().split('\\')[1:]
            info = dict(zip(fields[::2], fields[1::2]))
            if (info['challenge'] != challenge or info['gamename'] != 'unv' or
                    info['mapname'] != LEVELS[port] or int(info['sv_maxclients']) != settings(port)['limit']):
                return None
            clients, bots = int(info['clients']), int(info['bots'])
            if 0 <= bots <= clients <= int(info['sv_maxclients']):
                return dict(map=info['mapname'], players=clients-bots, bots=bots)
    except (OSError, KeyError, ValueError):
        pass
    return None


def station_info(port):
    import http.client
    def query(path):
        client = http.client.HTTPConnection('127.0.0.1', port, timeout=.5)
        try:
            client.request('GET', path)
            response = client.getresponse()
            raw = response.read(16385)
            if response.status != 200 or len(raw) > 16384:
                raise ValueError('Invalid station response')
            value = json.loads(raw)
            if not isinstance(value, dict):
                raise ValueError('Invalid station data')
            return value
        finally:
            client.close()

    try:
        status = query('/status')
        limit = settings(port)['limit']
        players = status.get('players')
        if (status.get('name') != f'PlayBound {port}' or status.get('soft_max_players') != limit
                or type(players) is not int or not 0 <= players <= limit):
            return None
        # The launcher obtains the engine and content identifiers from /info.
        if port not in LOADED:
            info = query('/info')
            auth, build = info.get('auth'), info.get('build')
            if (not isinstance(auth, dict) or auth.get('mode') != 'Required'
                    or not auth.get('public_key') or not isinstance(build, dict)
                    or not build.get('engine_version') or not build.get('version')):
                return None
            LOADED.add(port)
        return dict(map=LEVELS[port], players=players, bots=None)
    except (OSError, ValueError, http.client.HTTPException):
        return None


def quake2_info(port):
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as udp:
            udp.settimeout(.4)
            udp.connect(('127.0.0.1', port))
            udp.send(b'\xff'*4 + b'status\n')
            header, raw, *players = udp.recv(8192).splitlines()
        fields = raw.decode('latin1').split('\\')[1:]
        info = dict(zip(fields[::2], fields[1::2]))
        if (header == b'\xff'*4 + b'print' and info.get('protocol') == '34'
                and info.get('gamename') == 'baseq2' and info.get('mapname')
                and info.get('maxclients') == str(settings(port)['limit'])):
            return dict(map=LEVELS[port], players=len(players), bots=None)
    except (OSError, ValueError):
        pass
    return None


def probe(port):
    if game_for(port) != 'openarena':
        child = ROOMS.get(port)
        if child and child.poll() is None and owns_socket(child, port):
            if game_for(port) == 'battlefield-1943:reborn':
                try:
                    status = ROOT / str(port) / 'logs/server1/status.json'
                    info = json.loads(status.read_text())
                    if (time.time() - status.stat().st_mtime > 20 or info.get('state') != 'registered'
                            or not info.get('reachable_local')):
                        return None
                    return {'map': LEVELS[port], 'players': info['players'], 'bots': info['bots']}
                except (OSError, ValueError, KeyError):
                    return None
            if GAMES[game_for(port)].get('steam'):
                return steam_info(port)
            if game_for(port) == 'quake-ii-enhanced:original':
                return quake2_info(port)
            if game_for(port) == 'teeworlds':
                return tee_info(port)
            if game_for(port) == 'space-station-14':
                return station_info(port)
            if game_for(port) == 'unvanquished':
                return unvanquished_info(port)
            # A bound socket can precede the map or the interactive save console.
            marker = {
                'openspades': b'Map loaded successfully',
                'rollercoaster-tycoon:openrct2': b'openrct2 $',
                'rimworld:rimworld-together': b'Listening for users at 0.0.0.0:' + str(port).encode(),
            }.get(game_for(port))
            if game_for(port) == 'sonic-robo-blast-2-kart':
                marker = b'Map is now "' + LEVELS[port].encode() + b':'
            if marker and port not in LOADED:
                with (ROOT/str(port)/'console.log').open('rb') as log:
                    log.seek(max(0, os.fstat(log.fileno()).st_size - 8192))
                    if marker not in log.read():
                        return None
                    LOADED.add(port)
            if game_for(port) in ('bzflag','openttd','teeworlds:ddnet'):
                return game_info(port)
            return {'map': LEVELS[port], 'players': None, 'bots': None}
        return None
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
        sock.settimeout(.5)
        sock.connect(('127.0.0.1', port))
        sock.send(PREFIX + b'getstatus')
        try:
            packet = sock.recv(8192)
        except OSError:
            return None
        if not packet.startswith(PREFIX + b'statusResponse\n'):
            return None
        lines = packet.decode('ascii', 'replace').splitlines()
        fields = lines[1].split('\\')[1:]
        settings = dict(zip(fields[::2], fields[1::2]))
        bots = sum(1 for row in lines[2:] if row.split()[1:2] == ['0'])
        return {'map': settings.get('mapname'), 'players': len(lines[2:]) - bots, 'bots': bots,
                'name': settings.get('sv_hostname')}


def players_from_status(text, pid):
    # Return opaque handles only. An address or a slot by itself is not an identity.
    rows = {}
    header = False
    for line in text.splitlines():
        clean = re.sub(r'\^[0-9]', '', line).strip()
        if re.match(r'^(cl|num)\s+score\s+ping\s+name\s+', clean):
            header = True
            continue
        if not header:
            continue
        row = re.fullmatch(r'(\d{1,2})\s+-?\d+\s+\d+\s+(.+?)\s+(?:\d+\s+)?((?:\d+\.){3}\d+:\d+)\s+\d+(?:\s+\d+)?', clean)
        if not row:
            continue
        slot, name, addr = row.groups()
        if int(slot) >= 16 or not name.isprintable() or len(name) > 64:
            continue
        identity = json.dumps([pid, slot, name, addr]).encode()
        token = hashlib.blake2s(identity, key=PLAYER_KEY, digest_size=16).hexdigest()
        rows[token] = (int(slot), name)
    return rows


def roster(port):
    proc = ROOMS.get(port)
    if game_for(port) != 'openarena' or not proc or proc.poll() is not None or not owns_socket(proc, port):
        return {}
    with (ROOT / str(port) / 'console.log').open('rb') as log:
        log.seek(0, os.SEEK_END)
        proc.stdin.write(b'status\n')
        proc.stdin.flush()
        time.sleep(.35)
        return players_from_status(log.read(8192).decode('utf8', 'replace'), proc.pid)


def park_process(args, folder, env, output):
    # OpenRCT2 enables its console only when both descriptors are terminals.
    # Keep the actual game as the supervised child so socket ownership still applies.
    import pty
    import threading
    master, slave = pty.openpty()
    try:
        proc = subprocess.Popen(args, cwd=folder, env=env, stdin=slave, stdout=slave, stderr=slave)
    except BaseException:
        os.close(master)
        raise
    finally:
        os.close(slave)

    def capture(log):
        with log:
            while True:
                try:
                    chunk = os.read(master, 8192)
                except OSError:
                    return
                if not chunk:
                    return
                log.write(chunk)

    proc.terminal = os.fdopen(master, 'wb', buffering=0)
    proc.capture = threading.Thread(target=capture, args=(os.fdopen(os.dup(output.fileno()), 'wb', buffering=0),), daemon=True)
    proc.capture.start()
    return proc


def close_terminal(proc):
    if hasattr(proc, 'terminal'):
        proc.capture.join(timeout=2)
        proc.terminal.close()


def save_park(proc, port):
    world = ROOT / str(port) / 'world'
    if world.is_symlink() or (world / 'save').is_symlink():
        raise ValueError('Invalid park save directory.')
    pending = world / 'save/pending.park'
    pending.unlink(missing_ok=True)
    # Only fixed commands go to the console. A timeout leaves the prior save intact.
    with (world.parent / 'console.log').open('rb') as log:
        log.seek(0, 2)
        proc.terminal.write(b'console.executeLegacy("save_park pending")\n')
        deadline = time.monotonic() + 15
        recent = b''
        while b'openrct2 $' not in recent or not pending.is_file():
            if time.monotonic() >= deadline or proc.poll() is not None:
                raise ValueError('No confirmed park save. The previous park was retained.')
            recent = (recent + log.read())[-4096:]
            time.sleep(.1)
    if pending.is_symlink() or not pending.stat().st_size:
        raise ValueError('Empty park save. The previous park was retained.')
    proc.terminate()
    try:
        result = proc.wait(timeout=15)
    except subprocess.TimeoutExpired:
        raise ValueError('Park save still pending. Check the server log before retrying.')
    if result not in (0, -signal.SIGTERM) or pending.is_symlink() or not pending.is_file() or not pending.stat().st_size:
        raise ValueError('OpenRCT2 did not confirm the park save. The previous park was retained.')
    pending.replace(world_file(world))


def downloading(proc):
    # The helper replaces itself with the game, so its own command line means
    # that Steam is still working. No marker file can go stale.
    try:
        return b'run-steam' in pathlib.Path(f'/proc/{proc.pid}/cmdline').read_bytes().split(b'\0')
    except OSError:
        return False


def room_log(port, proc):
    # Unity engines write their own log. Before launch, show Steam's output.
    own = ROOT / str(port) / 'server.log'
    if GAMES[game_for(port)].get('steam') and own.is_file() and not downloading(proc):
        return own
    return ROOT / str(port) / 'console.log'


def room_secret(port, name, size):
    path = ROOT / str(port) / name
    try:
        with path.open('x') as f:
            # Letters that nobody confuses when reading a password aloud.
            f.write(''.join('abcdefghjkmnpqrstuvwxyz'[b % 23] for b in os.urandom(size)))
    except FileExistsError:
        pass
    value = path.read_text()
    if path.is_symlink() or not re.fullmatch('[a-z]{%d}' % size, value):
        raise ValueError('Invalid room credential')
    return value


def machine_key():
    """This machine's own key pair. Owners lock a game key with the public half before it leaves their screen."""
    path = ROOT / 'machine-key.pem'
    if not path.exists():
        made = subprocess.run(['/usr/bin/openssl', 'genpkey', '-algorithm', 'RSA', '-pkeyopt', 'rsa_keygen_bits:2048'],
                              stdin=subprocess.DEVNULL, capture_output=True, check=True, timeout=60).stdout
        write_private(path, made)
    return path


def public_key():
    import base64
    return base64.b64encode(subprocess.run(['/usr/bin/openssl', 'pkey', '-in', str(machine_key()), '-pubout', '-outform', 'DER'],
                                           stdin=subprocess.DEVNULL, capture_output=True, check=True, timeout=30).stdout).decode()


def write_private(path, data):
    pending = path.with_name(path.name + '.pending')
    pending.unlink(missing_ok=True)
    with os.fdopen(os.open(pending, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), 'wb') as out:
        out.write(data)
    pending.replace(path)


def save_key(port, sealed):
    import base64
    spec = GAMES[game_for(port)].get('steam', {}).get('key')
    if not spec or not isinstance(sealed, str):
        raise ValueError('This game does not use a key')
    opened = subprocess.run(['/usr/bin/openssl', 'pkeyutl', '-decrypt', '-inkey', str(machine_key()), '-pkeyopt', 'rsa_padding_mode:oaep',
                             '-pkeyopt', 'rsa_oaep_md:sha256', '-pkeyopt', 'rsa_mgf1_md:sha256'],
                            input=base64.b64decode(sealed, validate=True), capture_output=True, timeout=30)
    if opened.returncode or not key_format(spec).fullmatch(opened.stdout.decode('ascii', 'replace')):
        raise ValueError('The key could not be read')
    (ROOT / str(port)).mkdir(exist_ok=True)
    write_private(ROOT / str(port) / 'game-key', opened.stdout)


def key_format(spec):
    return re.compile(':'.join(field['pattern'] for field in spec['fields']))


def saved_key(port):
    """The owner's key, or None. It never leaves this machine."""
    try:
        value = (ROOT / str(port) / 'game-key').read_text('ascii')
    except (OSError, ValueError):
        return None
    return value if key_format(GAMES[game_for(port)]['steam']['key']).fullmatch(value) else None


def key_refused(port, proc):
    line = KEY_REFUSED.get(game_for(port))
    if not line or port in LOADED or downloading(proc):
        return False
    try:
        return bool(re.search(line, room_log(port, proc).read_bytes()))
    except OSError:
        return False


def palworld_api(port, action, body=None):
    import base64
    import http.client
    client = http.client.HTTPConnection('127.0.0.1', port + 1, timeout=.5 if body is None else 8)
    try:
        login = base64.b64encode(('admin:' + room_secret(port, 'admin-password', 40)).encode()).decode()
        client.request('GET' if body is None else 'POST', '/v1/api/' + action, body,
                       {'Authorization': 'Basic ' + login, 'Content-Type': 'application/json'})
        response = client.getresponse()
        raw = response.read(1024**2)
        if response.status != 200:
            raise ValueError('Palworld refused the request')
        return raw
    except http.client.HTTPException as error:
        raise ValueError('Invalid Palworld response') from error
    finally:
        client.close()


def source_info(port):
    """Ask a server for its Steam query reply: map, people and bots."""
    question = b'\xff' * 4 + b'TSource Engine Query\0'
    for host in ('127.0.0.1', own_address()):
        try:
            return source_reply(host, port, question)
        except (OSError, ValueError, IndexError):
            continue  # Some engines ignore questions from the loopback address.
    raise ValueError('No server query reply')


def own_address():
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as udp:
        try:
            udp.connect(('192.0.2.1', 9))  # Picks a local address. Nothing is sent.
            return udp.getsockname()[0]
        except OSError:
            return '127.0.0.1'


def source_reply(host, port, question):
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as udp:
        udp.settimeout(.5)
        udp.connect((host, port))
        udp.send(question)
        reply = udp.recv(8192)
        if reply[:5] == b'\xff' * 4 + b'A':
            udp.send(question + reply[5:9])
            reply = udp.recv(8192)
    if reply[:5] != b'\xff' * 4 + b'I':
        raise ValueError('Invalid server query')
    fields = reply[6:].split(b'\0', 4)
    players, _, bots = fields[4][2:5]
    return fields[1].decode('latin1'), max(0, players - bots), bots


def factory_api(port, function, data=None, token=None):
    # The server signs its own certificate. These requests never leave this machine.
    import http.client
    import ssl
    client = http.client.HTTPSConnection('127.0.0.1', port, timeout=8 if function == 'SaveGame' else 2,
                                         context=ssl._create_unverified_context())
    try:
        client.request('POST', '/api/v1', json.dumps(dict(function=function, data=data or {})),
                       {'Content-Type': 'application/json', **({'Authorization': 'Bearer ' + token} if token else {})})
        response = client.getresponse()
        raw = response.read(1024**2)
        if response.status == 204:
            return {}
        # The server reports a refusal as an error code, sometimes with status 200.
        return json.loads(raw)['data'] if response.status == 200 else None
    except (http.client.HTTPException, KeyError, TypeError, AttributeError) as error:
        raise ValueError('Satisfactory refused the request') from error
    finally:
        client.close()


def factory_login(port, level, password=None):
    data = dict(minimumPrivilegeLevel=level)
    if password:
        data['password'] = password
    try:
        return (factory_api(port, 'PasswordLogin' if password else 'PasswordlessLogin', data) or {}).get('authenticationToken')
    except ValueError:
        return None


def factory_info(port):
    if (factory_api(port, 'HealthCheck', dict(clientCustomData='')) or {}).get('health') != 'healthy':
        return None
    if port not in LOADED:
        # Whoever connects first to a new server becomes its administrator. Claim it for the owner.
        initial = factory_login(port, 'InitialAdmin')
        if initial:
            factory_api(port, 'ClaimServer', dict(serverName=f'PlayBound {port}',
                                                  adminPassword=room_secret(port, 'admin-password', 12)), initial)
            return None
        LOADED.add(port)
    guest = factory_login(port, 'Client')
    state = (factory_api(port, 'QueryServerState', token=guest) or {}).get('serverGameState', {}) if guest else {}
    return state.get('numConnectedPlayers')


def ark_console(port, command):
    # Source RCON. Windows servers under Wine have no other way to confirm a save.
    import struct
    def packet(kind, text):
        body = struct.pack('<ii', 7, kind) + text.encode() + b'\0\0'
        client.sendall(struct.pack('<i', len(body)) + body)
        while True:
            size = struct.unpack('<i', stream.read(4))[0]
            if not 10 <= size <= 65536:
                raise ValueError('Invalid console reply')
            reply = stream.read(size)
            if kind == 2 or reply[4:8] == b'\2\0\0\0':
                return struct.unpack('<i', reply[:4])[0]
    try:
        with socket.create_connection(('127.0.0.1', port + 2), 3) as client, client.makefile('rb') as stream:
            if packet(3, room_secret(port, 'admin-password', 40)) != 7:
                raise ValueError('ARK refused the console password')
            client.settimeout(8)
            packet(2, command)
    except struct.error as error:
        raise ValueError('ARK closed the console') from error


def save_factory(port):
    token = factory_login(port, 'Administrator', room_secret(port, 'admin-password', 12))
    state = (factory_api(port, 'QueryServerState', token=token) or {}).get('serverGameState', {}) if token else {}
    if token and not state.get('isGameRunning'):
        return  # No world has been created yet.
    if not token or factory_api(port, 'SaveGame', dict(saveName='PlayBound'), token) is None:
        raise ValueError('Satisfactory refused the save')


def claim_factory(port, args, cwd, env):
    """Claim a new server while only this machine can reach it. Runs once per world."""
    done = ROOT / str(port) / 'world/.playbound-claimed'
    if done.exists():
        return
    print('Setting up the new server.', flush=True)
    password = room_secret(port, 'admin-password', 12)
    proc = subprocess.Popen([*args, '-multihome=127.0.0.1'], cwd=cwd, env={**os.environ, **env}, stdin=subprocess.DEVNULL)
    deadline = time.monotonic() + 300
    try:
        while time.monotonic() < deadline and proc.poll() is None:
            time.sleep(1)
            try:
                initial = factory_login(port, 'InitialAdmin')
                if initial:
                    factory_api(port, 'ClaimServer', dict(serverName=f'PlayBound {port}', adminPassword=password), initial)
                if factory_login(port, 'Administrator', password):
                    done.touch()
                    return
            except (OSError, ValueError):
                pass
        print('The new server could not be set up. It stays off so that nobody else can claim it.', flush=True)
        sys.exit(77)
    finally:
        if proc.poll() is None:
            proc.send_signal(signal.SIGINT)
            try:
                proc.wait(timeout=60)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.wait()


def steam_info(port):
    game = game_for(port)
    players = bots = None
    level = LEVELS[port]
    if game == 'satisfactory':
        if port in ROOMS and downloading(ROOMS[port]):
            return None  # Its first run is still private.
        try:
            players = factory_info(port)
        except (OSError, ValueError):
            return None
        if port not in LOADED:
            return None
        players = players if type(players) is int and 0 <= players <= 16 else None
    elif game in SOURCE_QUERY:
        try:
            current, players, bots = source_info(port + SOURCE_QUERY[game])
        except (OSError, ValueError, IndexError):
            return None
        LOADED.add(port)
        if current in GAMES[game]['maps']:
            level = current
        players, bots = (n if n <= 16 else None for n in (players, bots))
    elif game in ('necesse', 'barotrauma'):
        # The port opens once the server is ready. The caller has checked the port.
        LOADED.add(port)
    elif game == 'palworld':
        try:
            players = len(json.loads(palworld_api(port, 'players'))['players'])
        except (OSError, ValueError, KeyError, TypeError):
            return None
        LOADED.add(port)
        players = players if players <= 16 else None
    elif port not in LOADED:
        try:
            log = room_log(port, ROOMS[port]).read_bytes()
        except OSError:
            return None
        if not all(re.search(line, log, re.M) for line in STEAM_READY[game]):
            return None
        LOADED.add(port)
    return {'map': level, 'players': players, 'bots': bots}


def end_group(proc, sig):
    # Steam starts children of its own. Each room leads its own process group.
    try:
        os.killpg(proc.pid, sig)
    except ProcessLookupError:
        pass


def end_wine(port):
    # Wine starts background helpers outside the room's group. They outlive a stopped game and hold its memory.
    mark = b'WINEPREFIX=' + os.fsencode(str(ROOT / str(port) / 'wine'))
    for _ in range(20):
        found = []
        for environ in pathlib.Path('/proc').glob('[0-9]*/environ'):
            try:
                if int(environ.parent.name) != os.getpid() and mark in environ.read_bytes().split(b'\0'):
                    found.append(int(environ.parent.name))
                    os.kill(found[-1], signal.SIGKILL)
            except OSError:
                pass
        if not found:
            return
        time.sleep(.1)


def stop_steam(port, proc, wait=18):
    """Ask once for a clean save. False means that the game is still saving."""
    if downloading(proc):
        end_group(proc, signal.SIGTERM)
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            end_group(proc, signal.SIGKILL)
            proc.wait()
        end_wine(port)
        return True
    if not getattr(proc, 'stopping', None):
        game = game_for(port)
        loaded = probe(port)
        proc.stopping = time.monotonic()
        if game == 'palworld' and loaded:
            try:
                palworld_api(port, 'save', '{}')
            except (OSError, ValueError):
                print('Palworld did not confirm its save. Its last autosave remains.', file=sys.stderr)
        if game == 'satisfactory' and loaded:
            try:
                save_factory(port)
            except (OSError, ValueError):
                print('Satisfactory did not confirm its save. Its last autosave remains.', file=sys.stderr)
        if game == 'ark-survival-ascended' and loaded:
            try:
                ark_console(port, 'SaveWorld')
            except (OSError, ValueError):
                print('ARK did not confirm its save. Its last autosave remains.', file=sys.stderr)
        console = {'project-zomboid': b'quit\n', 'necesse': b'stop\n', 'unturned': b'Shutdown\n',
                   'dont-starve-together': b'c_shutdown(true)\n'}.get(game)
        if console and loaded:
            proc.stdin.write(console)
            proc.stdin.flush()
        else:
            proc.send_signal(signal.SIGINT if game in ('valheim', 'palworld', 'rust', 'satisfactory', 'ark-survival-evolved',
                                                         'ark-survival-ascended', 'enshrouded', 'aneurism-iv') else signal.SIGTERM)
    try:
        proc.wait(timeout=wait)
    except subprocess.TimeoutExpired:
        if time.monotonic() - proc.stopping < 180:
            return False
        end_group(proc, signal.SIGKILL)
        proc.wait()
    # A helper such as a virtual display must not outlive its game.
    end_group(proc, signal.SIGKILL)
    end_wine(port)
    return True


def steam_folder(game):
    # An edition's key has a colon, which would split a library path.
    return ROOT / 'steam' / game.replace(':', '-')


def steam_installed(game):
    spec, install = GAMES[game]['steam'], steam_folder(game)
    if spec.get('totem'):
        return (install / RELEASE).is_file() and (install / spec['exe']).is_file()
    try:
        manifest = (install / f'steamapps/appmanifest_{spec["app"]}.acf').read_text(errors='replace')
    except OSError:
        return False
    # 4 is fully installed. 6 is a complete copy with an update available.
    return bool(re.search(r'"StateFlags"\s+"[46]"', manifest)) and (
        (install / spec['exe']).is_file() if spec.get('wine') else os.access(install / spec['exe'], os.X_OK))


def in_use(install):
    # A running server names its files on its command line.
    path = os.fsencode(str(install))
    for command in pathlib.Path('/proc').glob('[0-9]*/cmdline'):
        try:
            if any(arg == path or arg.startswith(path + b'/') for arg in command.read_bytes().split(b'\0')):
                return True
        except OSError:
            pass
    return False


def steam_download(port):
    import fcntl
    game = game_for(port)
    base = GAMES[game]['steam'].get('base')
    root = ROOT / 'steam'
    (root / 'home').mkdir(parents=True, exist_ok=True)
    with (root / 'lock').open('w') as lock:
        # Two downloads must not share one SteamCMD profile.
        fcntl.flock(lock, fcntl.LOCK_EX)
        for part in filter(None, (base, game)):
            (totem_update if GAMES[part]['steam'].get('totem') else steam_update)(part)


def enough_space(install, spec, ready):
    present = 0 if ready else sum(p.lstat().st_size for p in world_entries(install) if p.is_file())
    needed = 4 * 1024**3 if ready else max(4 * 1024**3, spec['diskGB'] * 1024**3 - present)
    if shutil.disk_usage(install).free >= needed:
        return True
    if not ready:
        print(f'Not enough disk space. Free {needed // 1024**3} GB and start the game again.', flush=True)
        sys.exit(75)
    print('Low disk space. Starting the installed version without an update.', flush=True)
    return False


def fetch(url, target, digest):
    """Download one file. It only appears under its own name once its checksum matches."""
    import urllib.request
    pending = target.with_name(target.name + '.pending')
    request = urllib.request.Request(url, headers={'User-Agent': 'game-host/1'})
    with urllib.request.urlopen(request, timeout=60) as reply, pending.open('wb') as out:
        shutil.copyfileobj(reply, out, 1024**2)
    if checksum(pending) != digest.lower():
        pending.unlink()
        raise ValueError('Unexpected download: ' + target.name)
    pending.replace(target)


def checksum(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def totem_members(manifest):
    """The files a server needs. Reject any path that could leave the game folder."""
    chosen, seen = {}, set()
    for item in manifest:
        name = item['Path'].replace('\\', '/')
        if any(part in ('', '.', '..') or ':' in part for part in name.split('/')):
            raise ValueError('Invalid file in the release')
        # Skip the 32-bit engine, redistributables and menu movies.
        if item['NewHash'] and name.startswith(('Binaries/Win64/', 'Engine/', 'UDKGame/')) and not name.startswith('UDKGame/Movies/'):
            if name.lower() in seen:
                raise ValueError('Duplicate file in the release')
            seen.add(name.lower())
            chosen[name] = item
    return chosen


def totem_update(game):
    """Install the current Totem Arts release. Players can only join on the same release."""
    from concurrent.futures import ThreadPoolExecutor
    import urllib.request
    spec, install = GAMES[game]['steam'], steam_folder(game)
    install.mkdir(exist_ok=True)
    ready, marker = steam_installed(game), install / RELEASE
    try:
        with urllib.request.urlopen(urllib.request.Request(f'{TOTEM_VERSIONS}/{spec["totem"]}.json',
                                    headers={'User-Agent': 'game-host/1'}), timeout=30) as reply:
            release = json.loads(reply.read(1024**2))['game']
        folder, wanted = release['patch_path'], release['instructions_hash'].lower()
        if not re.fullmatch('[A-Za-z0-9_-]+', folder) or not re.fullmatch('[0-9a-f]{64}', wanted):
            raise ValueError('Invalid release')
        if ready and marker.read_text() == wanted:
            return
        if not enough_space(install, spec, ready):
            return
        manifest = install / 'instructions.json'
        fetch(f'{TOTEM_FILES}/{folder}/instructions.json', manifest, wanted)
        members = totem_members(json.loads(manifest.read_bytes()))
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        if ready:
            print('Totem Arts did not confirm an update. Starting the installed version.', flush=True)
            return
        print('Totem Arts could not be reached. Start the game again to retry.', flush=True)
        sys.exit(76)
    # From here on the copy is incomplete until every file has been checked.
    marker.unlink(missing_ok=True)
    total, done = sum(item['FullReplaceSize'] for item in members.values()), []

    def member(entry):
        name, item = entry
        target = install / name
        target.parent.mkdir(parents=True, exist_ok=True)
        if not target.is_file() or checksum(target) != item['NewHash'].lower():
            packed, plain = target.with_name(target.name + '.packed'), target.with_name(target.name + '.plain')
            for attempt in range(3):
                try:
                    time.sleep(attempt * 5)
                    fetch(f'{TOTEM_FILES}/{folder}/full/{item["NewHash"]}', packed, item['CompressedHash'])
                    break
                except (OSError, ValueError):
                    if attempt == 2:
                        raise
            subprocess.run(['/usr/bin/xdelta3', '-d', '-f', '-q', str(packed), str(plain)], check=True, stdin=subprocess.DEVNULL)
            packed.unlink()
            if checksum(plain) != item['NewHash'].lower():
                raise ValueError('Unexpected file: ' + name)
            plain.replace(target)
        before = sum(done) * 20 // max(1, total)
        done.append(item['FullReplaceSize'])
        if sum(done) * 20 // max(1, total) > before:
            print(f'Downloading from Totem Arts: {min(100, sum(done) * 100 // max(1, total))}%', flush=True)

    try:
        for name, url, digest in ((MONO, MONO_URL, MONO_SHA256), (DIRECTX, DIRECTX_URL, DIRECTX_SHA256)):
            if not (install / name).is_file() and (name == MONO or game == 'renegade-x'):
                fetch(url, install / name, digest)
        with ThreadPoolExecutor(6) as pool:
            for _ in pool.map(member, members.items()):
                pass
    except (OSError, ValueError, subprocess.SubprocessError):
        print('Totem Arts did not finish the download. Start the game again to resume it.', flush=True)
        sys.exit(76)
    for path in list(world_entries(install)):
        if path.is_file() and path.parent != install and path.relative_to(install).as_posix() not in members:
            path.unlink()  # Left over from an earlier release.
    write_config(marker, wanted)


def steam_update(game):
    """Install or update one game. Steam clients refuse servers on another build."""
    spec, install = GAMES[game]['steam'], steam_folder(game)
    home = ROOT / 'steam/home'
    install.mkdir(exist_ok=True)
    env = {k: v for k, v in os.environ.items() if not k.startswith('XDG_')}
    env.update(HOME=str(home), LC_ALL='C.UTF-8')
    ready = steam_installed(game)
    if ready and in_use(install):
        print('Another server is using these files. Starting without an update.', flush=True)
        return
    if not enough_space(install, spec, ready):
        return
    for attempt in range(3):
        time.sleep(attempt * 5)
        result = subprocess.run(['/usr/games/steamcmd', '+force_install_dir', str(install),
                                 *(['+@sSteamCmdForcePlatformType', 'windows'] if spec.get('wine') else []), '+login', 'anonymous',
                                 '+app_update', str(spec['app']), '+quit'], env=env, stdin=subprocess.DEVNULL)
        if result.returncode == 0 and steam_installed(game):
            return
    if not steam_installed(game):
        print('Steam did not finish the download. Start the game again to resume it.', flush=True)
        sys.exit(76)
    print('Steam did not confirm an update. Starting the installed version.', flush=True)


def link(path, target):
    # Replace nothing except our own links. Set aside a folder that Steam shipped.
    if path.is_symlink():
        if pathlib.Path(os.readlink(path)) == target:
            return
        path.unlink()
    elif path.exists():
        path.rename(path.with_name(path.name + '.original'))
    path.parent.mkdir(parents=True, exist_ok=True)
    path.symlink_to(target)


def write_config(path, text, encoding='utf-8'):
    pending = path.with_name(path.name + '.pending')
    pending.unlink(missing_ok=True)
    pending.write_text(text, encoding)
    pending.replace(path)


def set_options(text, section, values):
    """Set these keys in one section of an INI file. Everything else stays."""
    lines, inside, found = [], False, False
    ours = [f'{key}={value}' for key, value in values.items()]
    for line in text.splitlines():
        if line.strip().startswith('['):
            inside = line.strip().lower() == f'[{section}]'.lower()
            lines.append(line)
            if inside and not found:
                lines.extend(ours)
                found = True
        elif not inside or line.partition('=')[0].strip().lower() not in {key.lower() for key in values}:
            lines.append(line)
    return '\n'.join(lines if found else [*lines, f'[{section}]', *ours]) + '\n'


def palworld_options(text):
    # OptionSettings=(Name="a, b",Platforms=(Steam,Xbox),Port=1). Split top-level commas only.
    match = re.search(r'^OptionSettings=\((.*)\)\s*$', text, re.M)
    rows, depth, quoted, start = {}, 0, False, 0
    body = match[1] + ',' if match else ''
    for i, char in enumerate(body):
        if char == '"' and body[i-1:i] != '\\':
            quoted = not quoted
        elif not quoted and char in '()':
            depth += 1 if char == '(' else -1
        elif char == ',' and not quoted and not depth:
            key, equals, value = body[start:i].partition('=')
            if equals:
                rows[key.strip()] = value
            start = i + 1
    return rows


def end_with_parent():
    import ctypes
    ctypes.CDLL(None).prctl(1, signal.SIGTERM)  # PR_SET_PDEATHSIG


def wine_room(port, mono=None, directx=None, display=False, bits=64):
    """Prepare this room's private Windows folder and return its environment."""
    folder = ROOT / str(port)
    prefix = folder / 'wine'
    done = prefix / '.playbound-ready'
    env = {'WINEPREFIX': str(prefix), 'WINEARCH': f'win{bits}', 'WINEDEBUG': '-all',
           # Never offer to install a browser or .NET. Nobody can answer here.
           'WINEDLLOVERRIDES': 'mshtml=' if mono else 'mscoree,mshtml='}
    if directx:
        env['WINEDLLOVERRIDES'] += ';d3dcompiler_43,d3dx9_43,d3dx11_43=n'
    if display:
        env['DISPLAY'] = virtual_display()
    run = {**os.environ, **env}
    end_wine(port)  # A crashed game can leave helpers behind.
    if not done.exists():
        print('Preparing Windows support for this game. This takes about a minute.', flush=True)
        shutil.rmtree(prefix, ignore_errors=True)
        subprocess.run(['/usr/bin/wineboot', '-i'], env={**run, 'WINEDLLOVERRIDES': 'mscoree,mshtml='}, cwd=folder,
                       stdin=subprocess.DEVNULL, check=True, timeout=300)
        if mono:
            subprocess.run(['/usr/bin/wine', 'msiexec', '/i', f'Z:{mono}', '/qn'], env=run, cwd=folder,
                           stdin=subprocess.DEVNULL, check=True, timeout=300)
        subprocess.run(['/usr/bin/wineserver', '-w'], env=run, check=True, timeout=120)
        if directx:
            import zipfile
            with zipfile.ZipFile(directx) as archive:
                for name in ('D3DCompiler_43', 'D3DX9_43', 'd3dx11_43'):
                    (prefix / 'drive_c/windows/system32' / (name.lower() + '.dll')).write_bytes(
                        archive.read(f'build/native/release/bin/x64/{name}.dll'))
        done.touch()
    # Wine's server holds the game's sockets. As a child of this process it stays part of the room.
    server = subprocess.Popen(['/usr/bin/wineserver', '-f'], env=run, stdin=subprocess.DEVNULL)
    ready = pathlib.Path(f'/proc/{server.pid}/cwd/socket')
    for _ in range(100):
        if server.poll() is not None:
            break
        try:
            if ready.is_socket():
                return env
        except OSError:
            pass
        time.sleep(.1)
    raise ValueError('Windows support did not start')


def udk_settings(install, port, limit):
    """The settings that differ from the published server. Refuse a release whose settings have moved."""
    base = 'UDKGame/Config/Default'
    files = {f'{base}Game.ini': dict(MaxPlayers=limit, MaxSpectators=0, ServerName=f'PlayBound {port}'),
             f'{base}RenegadeX.ini': dict(bEnableRcon='False', bLogRcon='False'),
             f'{base}Engine.ini': dict(QueryPort=port + 2)}
    changed = {}
    for name, values in files.items():
        data = (install / name).read_bytes()
        for key, value in values.items():
            data, count = re.subn(rb'(?im)^' + key.encode() + rb'=[^\r\n]*', f'{key}={value}'.encode(), data)
            if count != 1:
                raise ValueError('Unexpected game settings: ' + key)
        changed[name] = data
    # The published server reports to the studio's own console.
    name = f'{base}RenegadeX.ini'
    changed[name], count = re.subn(rb'(?im)^(\[RenX_Game\.Rx_Rcon_Out\]\r?\n)Address=[^\r\n]*\r?\nPort=[0-9]+',
                                   rb'\1Address=\r\nPort=0', changed[name])
    changed[name] = re.sub(rb'(?im)^bListed=[^\r\n]*', b'bListed=false', changed[name])
    engine = changed[f'{base}Engine.ini']
    if count != 1 or engine.count(b'[URL]') != 1 or re.search(rb'(?im)^(?:Peer)?Port=', engine):
        raise ValueError('Unexpected game settings')
    changed[f'{base}Engine.ini'] = engine.replace(b'[URL]', f'[URL]\r\nPort={port}\r\nPeerPort={port + 1}'.encode())
    return changed


def udk_room(install, port, limit):
    """A room's own settings, logs and shader scratch over the shared game files. Rebuilt on every start."""
    game = ROOT / str(port) / 'game'
    shutil.rmtree(game, ignore_errors=True)
    changed = udk_settings(install, port, limit)
    for folder, private in (('Engine', ('Config', 'Shaders')), ('UDKGame', ('Config', 'Logs', 'Stats', 'Cloud'))):
        (game / folder).mkdir(parents=True)
        for entry in (install / folder).iterdir():
            if entry.name not in private:
                (game / folder / entry.name).symlink_to(entry)
        for name in private:
            if (install / folder / name).is_dir():
                shutil.copytree(install / folder / name, game / folder / name)
            else:
                (game / folder / name).mkdir()
    (game / 'Binaries').symlink_to(install / 'Binaries')
    link(game / 'UDKGame/Logs/Launch.log', ROOT / str(port) / 'server.log')
    for name, data in changed.items():
        (game / name).write_bytes(data)
    return game


def spacemen_room(install, port, limit):
    """This room's own settings over the shared game files. Rebuilt on every start."""
    room = ROOT / str(port) / 'game'
    shutil.rmtree(room, ignore_errors=True)
    # The published app ID file belongs to the server package. Steam has to see the game's own ID.
    path, private = '', ('UnfortunateSpacemen', 'Binaries', 'Win64', 'steam_appid.txt')
    for part, name in enumerate(private):
        (room / path).mkdir(parents=True)
        for entry in (install / path).iterdir():
            if entry.name not in (name, *(['Saved'] if part == 1 else [])):
                (room / path / entry.name).symlink_to(entry)
        path = f'{path}/{name}'.lstrip('/')
    config = room / 'UnfortunateSpacemen/Saved/Config/WindowsServer/Game.ini'
    config.parent.mkdir(parents=True)
    config.write_bytes(f'[DedicatedServer]\r\nServerName="PlayBound {port}"\r\nUseLAN=false\r\nTotalPlayers={limit}\r\n'
                       'LobbyStartMinPlayers=2\r\n'.encode())
    return room


def virtual_display():
    # Core Keeper and some Windows servers need a display. This one ends with the game.
    reader, writer = os.pipe()
    subprocess.Popen(['/usr/bin/Xvfb', '-displayfd', str(writer), '-screen', '0', '640x480x24', '-nolisten', 'tcp'],
                     pass_fds=[writer], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                     preexec_fn=end_with_parent)
    os.close(writer)
    with os.fdopen(reader) as ready:
        number = ready.readline().strip()
    if not number.isdigit():
        raise ValueError('The virtual display did not start')
    return ':' + number


def steam_command(port, level):
    """Write this room's settings and return its command, folder and environment."""
    game = game_for(port)
    install, folder = steam_folder(game), ROOT / str(port)
    world = folder / 'world'
    limit, name = settings(port)['limit'], f'PlayBound {port}'
    exe, log = str(install / GAMES[game]['steam']['exe']), folder / 'server.log'
    if log.exists():
        log.replace(folder / 'server.log.previous')
    client = next((p for p in (ROOT / 'steam/home/.local/share/Steam/steamcmd/linux64/steamclient.so',
                               install / 'linux64/steamclient.so', install / 'steamclient.so') if p.is_file()), None)
    if client:
        link(folder / '.steam/sdk64/steamclient.so', client)
    older = next((p for p in (ROOT / 'steam/home/.local/share/Steam/steamcmd/linux32/steamclient.so',
                              install / 'bin/steamclient.so', install / 'linux32/steamclient.so') if p.is_file()), None)
    if older:
        link(folder / '.steam/sdk32/steamclient.so', older)
    env = {}
    key = saved_key(port) if 'key' in GAMES[game]['steam'] else None
    if game == 'valheim':
        env = {'SteamAppId': '892970', 'LD_LIBRARY_PATH': str(install / 'linux64')}
        args = [exe, '-nographics', '-batchmode', '-name', name, '-public', '0', '-port', str(port),
                '-world', 'Dedicated', '-savedir', str(world),
                '-password', room_secret(port, 'join-password', 8), '-logFile', str(log)]
    elif game == 'palworld':
        link(install / 'Pal/Saved', world)
        if client:
            link(pathlib.Path(exe).with_name('steamclient.so'), client)
        config = world / 'Config/LinuxServer/PalWorldSettings.ini'
        config.parent.mkdir(parents=True, exist_ok=True)
        options = palworld_options(config.read_text() if config.exists() else '')
        options.update(ServerName=f'"{name}"', ServerPlayerMaxNum=limit, PublicPort=port, RCONEnabled='False',
                       RESTAPIEnabled='True', RESTAPIPort=port + 1,
                       AdminPassword='"' + room_secret(port, 'admin-password', 40) + '"')
        write_config(config, '[/Script/Pal.PalGameWorldSettings]\nOptionSettings=('
                     + ','.join(f'{k}={v}' for k, v in options.items()) + ')\n')
        args = [exe, 'Pal', '-useperfthreads', f'-port={port}', f'-queryport={port + 2}']
    elif game == 'rust':
        link(install / 'server', world)
        # Rust names the save after its seed and size, so both belong to the world.
        shape = world / 'playbound-map.json'
        if not shape.exists():
            write_config(shape, json.dumps(dict(seed=int.from_bytes(os.urandom(4), 'big') % 2147483647 + 1, size=2500)))
        chosen = json.loads(shape.read_text())
        plugins = install / 'RustDedicated_Data/Plugins'
        env = {'LD_LIBRARY_PATH': f'{install}:{plugins}:{plugins}/x86_64'}
        args = [exe, '-batchmode', '-nographics', '+server.ip', '0.0.0.0', '+server.port', str(port),
                '+server.queryport', str(port + 1), '+rcon.ip', '127.0.0.1', '+rcon.port', str(port + 2),
                '+app.port', '1-', '+server.identity', 'playbound', '+server.hostname', name,
                '+server.maxplayers', str(limit), '+server.worldsize', str(int(chosen['size'])),
                '+server.seed', str(int(chosen['seed'])), '-logfile', str(log)]
    elif game == 'project-zomboid':
        config = world / 'Server/PlayBound.ini'
        config.parent.mkdir(parents=True, exist_ok=True)
        managed = dict(PublicName=name, MaxPlayers=limit, DefaultPort=port, UDPPort=port + 1,
                       Public='false', UPnP='false', RCONPort=0)
        lines = config.read_text().splitlines() if config.exists() else []
        lines = [line for line in lines if line.partition('=')[0] not in managed]
        write_config(config, '\n'.join(lines + [f'{k}={v}' for k, v in managed.items()]) + '\n')
        # Keep the publisher's class path and flags, but size the heap for this machine.
        java = json.loads((install / 'ProjectZomboid64.json').read_text())
        memory = os.sysconf('SC_PAGE_SIZE') * os.sysconf('SC_PHYS_PAGES') / 1024**3
        heap = min(8, max(2, int(memory / 2)))
        env = {'LD_LIBRARY_PATH': f'{install}/linux64:{install}/natives:{install}'}
        args = [exe, *[a for a in java['vmArgs'] if not re.match('-Xm[sx]', a)], f'-Xmx{heap}g',
                '-cp', ':'.join(java['classpath']), java['mainClass'].replace('/', '.'), f'-cachedir={world}',
                '-servername', 'PlayBound', '-port', str(port), '-udpport', str(port + 1),
                '-adminpassword', room_secret(port, 'admin-password', 40)]
    elif game == '7-days-to-die':
        import xml.etree.ElementTree as ET
        config = world / 'serverconfig.xml'
        tree = ET.parse(config if config.exists() else install / 'serverconfig.xml')
        root = tree.getroot()
        managed = dict(ServerName=name, ServerPort=port, ServerMaxPlayerCount=limit, ServerVisibility=0,
                       TelnetEnabled='false', WebDashboardEnabled='false', UserDataFolder=world,
                       GameWorld='Navezgane', GameName='PlayBound')
        for key, value in managed.items():
            for item in [item for item in root.findall('property') if item.get('name') == key]:
                root.remove(item)
            ET.SubElement(root, 'property', name=key, value=str(value))
        write_config(config, ET.tostring(root, encoding='unicode'))
        env = {'LD_LIBRARY_PATH': str(install)}
        args = [exe, '-batchmode', '-nographics', '-dedicated', f'-configfile={config}', '-logfile', str(log)]
    elif game == 'satisfactory':
        # Saves, blueprints and server settings all live under the Epic folder.
        link(folder / '.config/Epic', world)
        env = {'XDG_CONFIG_HOME': str(folder / '.config'), 'LD_LIBRARY_PATH': f'{install}/linux64:{install}'}
        args = [exe, 'FactoryGame', '-unattended', f'-Port={port}', f'-ReliablePort={port + 1}',
                f'-ini:Game:[/Script/Engine.GameSession]:MaxPlayers={limit}']
    elif game in ('team-fortress-2', 'counter-strike-source'):
        modern = game == 'team-fortress-2'
        env = {'LD_LIBRARY_PATH': f'{install}/bin/linux64:{install}/linux64' if modern else f'{install}/bin'}
        args = [exe, '-game', 'tf' if modern else 'cstrike', '-dedicated', '-strictportbind', '-nohltv',
                *(['+ip'] if modern else ['-ip']), '0.0.0.0', '-port', str(port), '+clientport', str(port + 1000),
                '+maxplayers' if modern else '-maxplayers', str(limit), '+hostname', f'"{name}"', '+sv_lan', '0',
                '+mp_timelimit', '0', '+map', level]
    elif game == 'core-keeper':
        # The server creates its world from this file and adds its own fields. Only the limit is ours after that.
        config = world / 'ServerConfig.json'
        saved = json.loads(config.read_text()) if config.is_file() else dict(world=0, worldName=name)
        write_config(config, json.dumps({**saved, 'maxNumberPlayers': limit}, indent=2))
        env = {'DISPLAY': virtual_display(), 'LD_LIBRARY_PATH': f'{install}:{client.parent if client else install}'}
        args = [exe, '-batchmode', '-ip', '0.0.0.0', '-port', str(port), '-maxplayers', str(limit),
                '-password', room_secret(port, 'join-password', 8), '-datapath', str(world), '-logfile', str(log)]
    elif game == 'necesse':
        memory = os.sysconf('SC_PAGE_SIZE') * os.sysconf('SC_PHYS_PAGES') / 1024**3
        env = {'JAVA_HOME': str(install / 'jre')}
        args = [exe, f'-Xmx{min(4, max(1, int(memory / 4)))}g', '-jar', str(install / 'Server.jar'), '-nogui',
                '-world', 'PlayBound', '-port', str(port), '-slots', str(limit), '-datadir', str(world),
                '-pausewhenempty', '0']
    elif game == 'ark-survival-evolved':
        # Worlds, tribes and settings all live in this folder.
        link(install / 'ShooterGame/Saved', world)
        config = world / 'Config/LinuxServer/GameUserSettings.ini'
        config.parent.mkdir(parents=True, exist_ok=True)
        raw = config.read_bytes() if config.is_file() else b''
        # The engine switches to UTF-16 once a setting contains other alphabets.
        encoding = 'utf-16' if raw[:2] in (b'\xff\xfe', b'\xfe\xff') else 'utf-8'
        write_config(config, set_options(raw.decode(encoding, 'replace'), 'ServerSettings', dict(
            ServerPassword=room_secret(port, 'join-password', 8), RCONEnabled='False')), encoding)
        import resource
        most = resource.getrlimit(resource.RLIMIT_NOFILE)[1]
        resource.setrlimit(resource.RLIMIT_NOFILE, (most, most))  # The game opens many files at once.
        args = [exe, f'TheIsland?listen?SessionName={name.replace(" ", "-")}?Port={port}?QueryPort={port + 2}'
                f'?MaxPlayers={limit}?RCONEnabled=False', '-server', '-log', '-NoBattlEye']
        return args, install / 'ShooterGame/Binaries/Linux', env
    elif game == 'barotrauma':
        # The server writes its settings beside its program. Keep them with the room instead.
        for part in ('serversettings.xml', 'Data/clientpermissions.xml', 'Data/bannedplayers.xml'):
            (world / part).parent.mkdir(exist_ok=True)
            link(install / part, world / part)
        import xml.etree.ElementTree as ET
        config = world / 'serversettings.xml'
        # Without a host in the lobby, players vote and the round starts when they are ready.
        root = ET.fromstring(config.read_bytes()) if config.is_file() else ET.Element('serversettings', dict(
            StartWhenClientsReady='True', ModeSelectionMode='Vote', SubSelectionMode='Vote'))
        ours = dict(ServerName=name, port=str(port), queryport=str(port + 1), MaxPlayers=str(limit),
                    IsPublic='False', enableupnp='false')
        for key in [key for key in root.attrib if key.lower() in {k.lower() for k in ours}]:
            del root.attrib[key]
        root.attrib.update(ours)
        write_config(config, ET.tostring(root, encoding='unicode'))
        env = {'XDG_DATA_HOME': str(world), 'DOTNET_EnableDiagnostics': '0', 'LD_LIBRARY_PATH': f'{install}:{install}/linux64'}
        args = [exe]
    elif game in ('team-fortress-2:tf2-classified', 'fistful-of-frags', 'no-more-room-in-hell'):
        classified = game.endswith('classified')
        mod = 'tf2classified' if classified else 'fof' if game == 'fistful-of-frags' else 'nmrih'
        env = {'LD_LIBRARY_PATH': ':'.join(str(install / part) for part in ('', 'bin/linux64', 'bin'))}
        extra = []
        if classified:
            env.update(SteamAppId='3557020', SteamGameId='3557020')
            extra = ['-tf_path', str(steam_folder('team-fortress-2'))]
        args = [exe, *extra, '-game', mod, '-console', '-strictportbind', '-ip', '0.0.0.0', '-port', str(port),
                '+clientport', str(port + 1000), '-nohltv', '-maxplayers', str(limit), '+hostname', f'"{name}"',
                '+sv_lan', '0', '+mp_timelimit', '0', '+map', level]
    elif game == 'enshrouded':
        for part in ('savegame', 'logs'):
            (world / part).mkdir(exist_ok=True)
            link(install / part, world / part)
        config, shipped = world / 'enshrouded_server.json', install / 'enshrouded_server.json'
        if shipped.is_file() and not shipped.is_symlink():
            shipped.replace(config)  # The game replaced our link while saving its settings.
        link(shipped, config)
        saved = json.loads(config.read_text()) if config.is_file() else {}
        saved.update(name=name, ip='0.0.0.0', queryPort=port, slotCount=limit, saveDirectory='./savegame', logDirectory='./logs')
        # Owners can add groups and change permissions. This group keeps the password that PlayBound shows.
        groups = saved.setdefault('userGroups', [])
        friend = next((group for group in groups if group.get('name') == 'Friend'), None)
        if friend is None:
            friend = dict(name='Friend', canKickBan=False, canAccessInventories=True, canEditWorld=True,
                          canEditBase=True, canExtendBase=True, reservedSlots=0)
            groups.append(friend)
        friend['password'] = room_secret(port, 'join-password', 8)
        write_config(config, json.dumps(saved, indent=2))
        env = wine_room(port)
        args = [WINE64, exe]
    elif game == 'ark-survival-ascended':
        link(install / 'ShooterGame/Saved', world)
        config = world / 'Config/WindowsServer/GameUserSettings.ini'
        config.parent.mkdir(parents=True, exist_ok=True)
        raw = config.read_bytes() if config.is_file() else b''
        encoding = 'utf-16' if raw[:2] in (b'\xff\xfe', b'\xfe\xff') else 'utf-8'
        # The console saves the world before a stop. Its port is never opened to players.
        write_config(config, set_options(raw.decode(encoding, 'replace'), 'ServerSettings', dict(
            ServerPassword=room_secret(port, 'join-password', 8), ServerAdminPassword=room_secret(port, 'admin-password', 40),
            RCONEnabled='True', RCONPort=port + 2)), encoding)
        # The engine names its own log. Start with an empty one, so an old line never counts as ready.
        current = world / 'Logs/ShooterGame.log'
        current.parent.mkdir(exist_ok=True)
        current.unlink(missing_ok=True)
        link(log, current)
        import resource
        most = resource.getrlimit(resource.RLIMIT_NOFILE)[1]
        resource.setrlimit(resource.RLIMIT_NOFILE, (most, most))
        env = wine_room(port)
        args = [WINE64, exe, f'TheIsland_WP?listen?SessionName={name.replace(" ", "-")}?QueryPort={port + 2}',
                f'-port={port}', f'-WinLiveMaxPlayers={limit}', '-server', '-log', '-NoBattlEye']
        return args, install / 'ShooterGame/Binaries/Win64', env
    elif game == 'alien-swarm:alien-swarm-reactive-drop':
        log.touch()
        link(install / 'reactivedrop/console.log', log)
        env = wine_room(port, display=True, bits=32)
        args = ['/usr/bin/wineconsole', exe, '-game', 'reactivedrop', '-console', '-condebug', '-strictportbind',
                '-ip', '0.0.0.0', '-port', str(port), '+clientport', str(port + 1000), '-nohltv',
                '-maxplayers', str(limit), '+hostname', f'"{name}"', '+sv_lan', '0', '+mp_timelimit', '0', '+map', level]
    elif GAMES[game]['steam'].get('totem'):
        cwd = udk_room(install, port, limit)
        env = wine_room(port, mono=install / MONO, directx=install / DIRECTX if game == 'renegade-x' else None, display=True)
        args = [WINE64, 'Binaries/Win64/UDK.exe', 'server', f'{level}?maxplayers={limit}', f'-port={port}',
                '-seekfreeloading' if game == 'renegade-x' else '-seekfreeloadingserver',
                '-unattended', '-nullrhi', '-nosound', '-nosplash', '-log', '-forcelogflush']
        return args, cwd, env
    elif game == 'counter-strike-2':
        env = {'LD_LIBRARY_PATH': str(install / 'game/bin/linuxsteamrt64')}
        args = [exe, '-dedicated', '+ip', '0.0.0.0', '-port', str(port), '-maxplayers', str(limit),
                '+hostname', f'"{name}"', '+sv_lan', '0', '+game_type', '0', '+game_mode', '0',
                '+sv_setsteamaccount', key, '+map', level]
        return args, install / 'game', env
    elif game == 'unturned':
        link(install / 'Servers/PlayBound', world)
        config = world / 'Server/Commands.dat'
        config.parent.mkdir(exist_ok=True)
        ours = dict(Name=name, Map=level, MaxPlayers=limit, Port=port, GSLT=key)
        lines = config.read_text().splitlines() if config.is_file() else ['Perspective Both', 'PvP']
        # Owners can add commands of their own to this file.
        lines = [line for line in lines if line.split(' ')[0].lower() not in {command.lower() for command in ours}]
        write_config(config, '\n'.join([*(f'{k} {v}' for k, v in ours.items()), *lines]) + '\n')
        config.chmod(0o600)
        env = {'LD_LIBRARY_PATH': f'{install}:{install}/linux64'}
        args = [exe, '-batchmode', '-nographics', '-logfile', str(log), '+InternetServer/PlayBound']
    elif game == 'dont-starve-together':
        cluster = world / 'PlayBound/Cluster_1'
        (cluster / 'Master').mkdir(parents=True, exist_ok=True)
        write_private(cluster / 'cluster_token.txt', key.encode())
        for config, sections in ((cluster / 'cluster.ini', {
                'NETWORK': dict(cluster_name=name, lan_only_cluster='false', offline_cluster='false', autosaver_enabled='true'),
                'GAMEPLAY': dict(max_players=limit, pause_when_empty='true'),
                'MISC': dict(console_enabled='true'), 'SHARD': dict(shard_enabled='false')}),
                (cluster / 'Master/server.ini', {
                    'NETWORK': dict(server_port=port), 'SHARD': dict(is_master='true'),
                    'STEAM': dict(master_server_port=port + 1, authentication_port=port + 2)})):
            text = config.read_text() if config.is_file() else ''
            for section, values in sections.items():
                text = set_options(text, section, values)
            write_config(config, text)
        cwd = install / 'bin64'
        env = {'LD_LIBRARY_PATH': f'{cwd}/lib64:{install}/linux64'}
        args = [exe, '-persistent_storage_root', str(world), '-conf_dir', 'PlayBound', '-cluster', 'Cluster_1',
                '-shard', 'Master', '-port', str(port), '-players', str(limit),
                '-steam_master_server_port', str(port + 1), '-steam_authentication_port', str(port + 2)]
        return args, cwd, env
    elif game == 'unfortunate-spacemen':
        cwd = spacemen_room(install, port, limit)
        env = wine_room(port, display=True)
        args = [WINE64, GAMES[game]['steam']['exe'], '-log', '-unattended', f'-port={port}', f'-queryport={port + 1}',
                '-multihome=0.0.0.0', f'-SetSteamAccount={key}']
        return args, cwd, env
    elif game == 'aneurism-iv':
        owner, token = key.split(':')
        env = {'LD_LIBRARY_PATH': str(install / 'linux64'), 'ANIV_COMMUNITY_OWNER_STEAM_ID': owner, 'ANIV_SERVER_NAME': name,
               'ANIV_MAX_PLAYERS': str(limit), 'ANIV_MAP': level, 'ANIV_ROTATION': 'persistent-world',
               'ANIV_SERVER_PASSWORD': '', 'ANIV_DATA_ROOT': str(world)}
        args = [exe, '-batchmode', '-nographics', '-logFile', '-', '-gslt', token]
    else:
        raise ValueError('Missing server launch configuration')
    return args, install, env


def run_steam(port, level):
    # Runs as the room's own process. The game then takes over this process, so
    # the agent keeps one PID from the download to the last save.
    steam_download(port)
    print('Starting the game.', flush=True)
    args, cwd, env = steam_command(port, level)
    if game_for(port) == 'satisfactory':
        claim_factory(port, args, cwd, env)
    os.chdir(cwd)
    os.execve(args[0], args, {**os.environ, **env})



def stop(port):
    proc = ROOMS.get(port)
    if proc and proc.poll() is None:
        if GAMES[game_for(port)].get('steam'):
            if not stop_steam(port, proc):
                return False
        elif game_for(port) == 'rollercoaster-tycoon:openrct2':
            save_park(proc, port)
        elif game_for(port) == 'bombsquad':
            proc.terminate()
            try:
                proc.wait(timeout=15)
            except subprocess.TimeoutExpired:
                try:
                    os.killpg(proc.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
                proc.wait()
        elif GAMES[game_for(port)].get('mod') or game_for(port) in ('battlefield-1943:reborn','sonic-robo-blast-2-kart','0ad','warzone-2100','openspades','bzflag','teeworlds:ddnet','hedgewars','ysoccer','red-eclipse','xonotic','flightgear','hypersomnia','hurry-curry','supertuxkart','assaultcube','battle-for-wesnoth'):
            proc.terminate()
            try:
                proc.wait(timeout=4)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.wait()
        elif game_for(port) in ('openttd','freeciv','mindustry'):
            mind = game_for(port) == 'mindustry'
            civ = game_for(port) == 'freeciv'
            folder = ROOT / str(port) / 'world'
            pending = folder / ('pending.sav.xz' if civ else 'save/pending.sav')
            if mind:
                pending = folder / 'config/saves/pending.msav'
            pending.unlink(missing_ok=True)
            marker = b'Game saved as ' + os.fsencode(pending) if civ else b"successfully saved to 'pending.sav'"
            if mind:
                marker = b'config/saves/pending.msav'
            log = folder.parent / 'console.log'
            with log.open('rb') as tail:
                tail.seek(0, 2)
                proc.stdin.write(b'save pending\n')
                proc.stdin.flush()
                deadline = time.monotonic() + 12
                message = b''
                while marker not in message or not pending.is_file():
                    if proc.poll() is not None or time.monotonic() >= deadline:
                        raise ValueError('Could not confirm save. The previous save is retained.')
                    message = (message + tail.read())[-8192:]
                    time.sleep(.1)
            pending.replace(world_file(folder))
            proc.stdin.write(b'exit\n' if mind else b'quit\n')
            proc.stdin.flush()
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                raise ValueError('Saved. Wait for the game to finish closing.')
        elif game_for(port) == 'terraria':
            if owns_socket(proc,port):
                proc.stdin.write(b'exit\n')
                proc.stdin.flush()
            else:
                proc.terminate()
            try:
                proc.wait(timeout=18)
            except subprocess.TimeoutExpired:
                raise ValueError('The world is still saving. Check status before retrying.')
        elif game_for(port) == 'space-station-14':
            try:
                proc.communicate(b'shutdown\n', timeout=20)
            except subprocess.TimeoutExpired:
                raise ValueError('The station is still shutting down. Check the room log.')
            if proc.returncode != 0:
                raise ValueError('Station shutdown failed. Check the room log before backing up.')
        elif game_for(port) in ('veloren', 'morrowind', 'rimworld:rimworld-together'):
            proc.terminate()
            try:
                proc.wait(timeout=20)
            except subprocess.TimeoutExpired:
                raise ValueError('Wait for the world to finish saving before retrying.')
        elif game_for(port) in ('luanti','factorio'):
            proc.send_signal(signal.SIGINT)
            try:
                proc.wait(timeout=18)
            except subprocess.TimeoutExpired:
                raise ValueError('The world is still saving. Check status before retrying.')
        else:
            try:
                proc.communicate(b'quit\n', timeout=6)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.wait()
    if proc is not None:
        close_terminal(proc)
    LOADED.discard(port)
    LEVELS.pop(port, None)
    ROOMS.pop(port, None)
    return True


def settings(port, backup=False):
    levels = maps_for(port)
    path = ROOT / (str(port) + ('.backup' if backup else '.settings'))
    if not path.exists() and not backup:
        return {'limit': GAMES[game_for(port)].get('max',16), 'map': levels[0]}
    data = json.loads(path.read_text())
    # Earlier installers listed two deathmatch maps absent from the package.
    if game_for(port) == 'teeworlds' and data.get('map') in ('dm4', 'dm5'):
        data['map'] = levels[0]
    if type(data.get('limit')) is not int or not GAMES[game_for(port)].get('min',1) <= data['limit'] <= GAMES[game_for(port)].get('max',16) or data.get('map') not in levels:
        raise ValueError('Invalid room settings')
    return {'limit': data['limit'], 'map': data['map']}


def save(port, data, backup=False):
    path = ROOT / (str(port) + ('.backup' if backup else '.settings'))
    pending = path.with_suffix('.pending')
    pending.unlink(missing_ok=True)
    with pending.open('x') as f:
        json.dump(data, f)
    pending.replace(path)


def recover_world(dest):
    previous = dest.with_name('.' + dest.name + '.previous')
    if dest.parent.is_symlink() or dest.is_symlink() or previous.is_symlink():
        raise ValueError('Unsafe world directory')
    if not dest.exists() and previous.is_dir():
        previous.rename(dest)


def world_entries(root):
    # Unlike rglob, scandir propagates unreadable directories instead of skipping data.
    pending = [root]
    while pending:
        with os.scandir(pending.pop()) as entries:
            for entry in entries:
                path = pathlib.Path(entry.path)
                yield path
                if entry.is_dir(follow_symlinks=False):
                    pending.append(path)


def world_file(folder):
    slug = game_for(int(folder.parent.name))
    saves = {
        'valheim': ['worlds_local/Dedicated.db'],
        'palworld': ['SaveGames/0/*/Level.sav'],
        'rust': ['playbound/*.sav'],
        'project-zomboid': ['Saves/Multiplayer/PlayBound/players.db', 'Saves/Multiplayer/PlayBound/map_t.bin'],
        '7-days-to-die': ['Saves/Navezgane/PlayBound/main.ttw', 'Saves/Navezgane/PlayBound/players.xml'],
        'satisfactory': ['FactoryGame/Saved/SaveGames/server/*.sav'],
        'core-keeper': ['worlds/*.world*'],
        'necesse': ['saves/PlayBound.zip'],
        'ark-survival-evolved': ['SavedArks/TheIsland.ark'],
        'barotrauma': ['serversettings.xml'],
        'enshrouded': ['savegame/*'],
        'ark-survival-ascended': ['SavedArks/TheIsland_WP/TheIsland_WP.ark'],
        'unturned': ['Level/*/**/*'],
        'dont-starve-together': ['PlayBound/Cluster_1/Master/save/session/**/*'],
        'aneurism-iv': ['**/*'],
    }.get(slug)
    if saves:
        return next((path for name in saves for path in folder.glob(name) if path.is_file()), folder / saves[0])
    if slug == 'rollercoaster-tycoon:openrct2':
        return folder / 'save/current.park'
    if slug == 'space-station-14':
        return folder / 'preferences.db'
    if slug == 'rimworld:rimworld-together':
        return folder / 'Assets/Market.json'
    if slug == 'morrowind':
        return folder / 'data/world/world.json'
    if slug == 'veloren':
        return folder / 'server/saves/db.sqlite'
    if slug == 'terraria':
        return folder / 'current.wld'
    if slug == 'factorio':
        return folder / 'current.zip'
    if game_for(int(folder.parent.name)) == 'mindustry':
        return folder / 'config/saves/current.msav'
    if game_for(int(folder.parent.name)) == 'freeciv':
        return folder / 'current.sav.xz'
    return folder / ('save/current.sav' if game_for(int(folder.parent.name)) == 'openttd' else 'world.mt')


def copy_world(src, dest):
    import stat
    if not world_file(src).is_file():
        raise ValueError('No saved world found')
    deadline = time.monotonic() + 20
    remaining = min(8 * 1024**3, shutil.disk_usage(src.parent).free - 512 * 1024**2)
    stage = dest.with_name('.' + dest.name + '.next')
    previous = dest.with_name('.' + dest.name + '.previous')
    for item in (stage, previous):
        if item.is_symlink():
            raise ValueError('Unsafe staging directory')
    if stage.exists():
        shutil.rmtree(stage)
    stage.mkdir()
    try:
        for count, path in enumerate(world_entries(src)):
            if count >= 50000 or time.monotonic() > deadline:
                raise ValueError('World exceeds the snapshot limit')
            target = stage / path.relative_to(src)
            meta = path.lstat()
            if stat.S_ISDIR(meta.st_mode):
                target.mkdir(exist_ok=True)
                continue
            if not stat.S_ISREG(meta.st_mode) or meta.st_nlink != 1:
                raise ValueError('Unsupported world file')
            with open(path, 'rb', opener=lambda p, f: os.open(p, f | getattr(os, 'O_NOFOLLOW', 0))) as reader, target.open('xb') as writer:
                while chunk := reader.read(1024**2):
                    remaining -= len(chunk)
                    if remaining < 0 or time.monotonic() > deadline:
                        raise ValueError('Insufficient space or time to save world')
                    writer.write(chunk)
        if not world_file(stage).is_file():
            raise ValueError('Incomplete world')
        if previous.exists():
            shutil.rmtree(previous)
        if dest.exists():
            dest.rename(previous)
        try:
            stage.rename(dest)
        except OSError:
            recover_world(dest)
            raise
    finally:
        if stage.exists():
            shutil.rmtree(stage)


def start(port, level):
    if level not in maps_for(port):
        raise ValueError('Invalid game map')
    limit = settings(port)['limit']
    folder = ROOT / str(port)
    folder.mkdir(exist_ok=True)
    game = GAMES[game_for(port)]
    if not game.get('tcp'):
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as check:
            check.bind(('0.0.0.0', port))
    if game.get('both') or game.get('tcp'):
        with socket.socket() as check:
            check.setsockopt(socket.SOL_SOCKET,socket.SO_REUSEADDR,1)
            check.bind(('0.0.0.0', port))
    if shutil.disk_usage(ROOT).free < 512 * 1024**2:
        raise ValueError('Less than 512 MB free on the server.')
    if game.get('steam', {}).get('key') and not saved_key(port):
        raise ValueError('Add the key for this game first.')
    if game_for(port) == 'aneurism-iv':
        # Its Steam port is fixed, and Team Fortress 2 uses the same one.
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as check:
            check.bind(('0.0.0.0', 27015))
    with (folder / 'console.log').open('wb') as output:
        engine = pathlib.Path('/usr/local/lib/playbound') / game_for(port)
        cwd = None
        extra_env = {}
        if game.get('steam'):
            if game.get('world'):
                world = folder / 'world'
                recover_world(world)
                world.mkdir(exist_ok=True)
            args = [sys.executable, '-I', '-B', str(pathlib.Path(__file__).resolve()), 'run-steam', str(port), level]
        elif game_for(port) == 'quake-ii-enhanced:original':
            cwd = engine.parent/'quake-ii-original'
            args = [str(cwd/'q2ded'), '+set', 'basedir', str(cwd), '+set', 'port', str(port),
                    '+set', 'public', '0', '+set', 'deathmatch', '1', '+set', 'hostname', 'PlayBound',
                    '+set', 'maxclients', str(limit), '+map', 'q2dm1']
        elif game_for(port) == 'bombsquad':
            cwd = engine
            config = folder/'config.toml'
            config.write_text('party_name = "PlayBound"\nparty_is_public = false\nauthenticate_clients = true\n'
                              f'port = {port}\nmax_party_size = {limit}\nsession_max_players_override = {limit}\n')
            extra_env = {'PYTHONHOME':str(engine/'python'), 'LD_LIBRARY_PATH':str(engine/'python/lib')}
            args = [str(engine/'python/bin/python3.14'), '-OB', 'bombsquad_server', '--noninteractive',
                    '--no-auto-restart', '--config', str(config), '--root', str(folder)]
        elif game_for(port) == 'wolfenstein-enemy-territory':
            cwd = engine
            args = [str(engine/'etlded.x86_64'), '+set', 'fs_basepath', str(engine),
                    '+set', 'fs_homepath', str(folder), '+set', 'fs_game', 'legacy',
                    '+set', 'dedicated', '1', '+set', 'net_port', str(port),
                    '+set', 'sv_maxclients', str(limit), '+set', 'sv_hostname', 'PlayBound ET',
                    '+set', 'sv_master1', '', '+map', 'oasis']
        elif game_for(port) == 'freedoom:zandronum':
            engine = engine.parent/'freedoom'
            cwd = engine
            args = [str(engine/'zandronum-server'), '-iwad', str(engine/'freedoom2.wad'),
                    '-port', str(port), '-config', str(folder/'server.ini'),
                    '+sv_hostname', 'PlayBound Freedoom', '+sv_maxclients', str(limit),
                    '+sv_maxplayers', str(limit), '+sv_updatemaster', '0', '+map', 'MAP01']
        elif game_for(port) == 'battlefield-1943:reborn':
            engine = pathlib.Path('/usr/local/lib/playbound/battlefield-1943-reborn')
            import base64
            if not (ROOT / 'bf1943-data/game/default.xex').is_file():
                raise ValueError('Import your own Battlefield 1943 Xbox 360 package on this host first.')
            game_link = folder / 'game'
            if not game_link.exists():
                game_link.symlink_to(ROOT / 'bf1943-data/game', target_is_directory=True)
            if game_link.resolve() != ROOT / 'bf1943-data/game':
                raise ValueError('Unexpected Reborn data directory')
            cfg = {'version': 3, 'upnp': False, 'auto_update': False, 'web_remote': False,
                   'web_password': {'salt': base64.b64encode(os.urandom(16)).decode(),
                                    'hash': base64.b64encode(os.urandom(32)).decode()},
                   'web_port': port + 1000,
                   'servers': [{'name': f'PlayBound Reborn {port}', 'maps': [level] + [m for m in maps_for(port) if m != level],
                                'port': port, 'max_players': limit, 'listed': True}]}
            (folder / 'server.json').write_text(json.dumps(cfg))
            extra_env = {'BF_SERVER_DATA': str(folder), 'BF_SERVER_LOOPBACK_BASE': str(port - 18200),
                         'BF_SERVER_NO_HANDOVER': '1'}
            args = [str(engine / 'bf1943-server'), 'run', '--no-browser']
        elif game_for(port) == 'rollercoaster-tycoon:openrct2':
            world = folder / 'world'
            recover_world(world)
            world.mkdir(exist_ok=True)
            (world / 'config.ini').write_text(
                '[general]\nautosave = 0\nautosave_amount = 5\n[network]\nadvertise = false\n'
                f'listen_address = "0.0.0.0"\nmaxplayers = {limit}\nserver_name = "PlayBound {port}"\n')
            park = world_file(world)
            if world.is_symlink() or park.parent.is_symlink() or park.is_symlink():
                raise ValueError('Invalid park save path.')
            if not park.exists():
                park = engine / 'start.park'
            args = [str(engine/'openrct2-cli'), 'host', str(park), '--headless',
                    '--address', '0.0.0.0', '--port', str(port), '--user-data-path', str(world),
                    '--openrct2-data-path', str(engine/'data')]
        elif game_for(port) == 'space-station-14':
            world = folder / 'world'
            recover_world(world)
            world.mkdir(exist_ok=True)
            cwd = engine
            extra_env['DOTNET_ROOT'] = str(engine/'dotnet')
            config = folder / 'station.toml'
            config.write_text('[hub]\nadvertise = false\n[console]\nloginlocal = false\n'
                              '[auth]\nmode = 1\nallowlocal = false\n[log]\nenabled = false\n')
            args = [str(engine/'Robust.Server'), '--data-dir', str(world), '--config-file', str(config)]
            for value in (f'net.port={port}', f'status.bind=*:{port}', f'game.hostname=PlayBound {port}',
                          f'net.max_connections={limit}', f'game.soft_max_players={limit}', f'log.path={folder}/logs'):
                args.extend(['--cvar', value])
        elif game_for(port) == 'rimworld:rimworld-together':
            cwd = folder / 'world'
            recover_world(cwd)
            (cwd/'Configs').mkdir(parents=True,exist_ok=True)
            config = cwd/'Configs/ServerConfig.json'
            values = json.loads(config.read_text()) if config.exists() else {}
            values.update(Name=f'PlayBound {port}', IP='0.0.0.0', Port=port, MaxPlayers=limit,
                          UseUPnP=False, EnableServerBrowser=False, EnableServerTelemetry=False)
            temp = config.with_suffix('.new')
            temp.write_text(json.dumps(values))
            temp.replace(config)
            extra_env['DOTNET_BUNDLE_EXTRACT_BASE_DIR'] = str(folder/'runtime')
            args = [str(engine/'RTServer')]
        elif game_for(port) == 'sonic-robo-blast-2-kart':
            extra_env.update(SDL_VIDEODRIVER='dummy', SDL_AUDIODRIVER='dummy', SRB2WADDIR=str(engine))
            args = [str(engine/'srb2kart'), '-dedicated', '-port', str(port), '-home', str(folder),
                    '+servername', f'PlayBound Kart {port}', '+maxplayers', str(limit),
                    '+advertise', '0', '+map', level]
        elif game_for(port) == 'morrowind':
            world = folder / 'world'
            recover_world(world)
            if not world.exists():
                # Keep per-room TES3MP scripts and saves together across restarts.
                stage = folder / '.world.new'
                if stage.exists():
                    shutil.rmtree(stage)
                shutil.copytree(engine/'server', stage)
                stage.rename(world)
            config = folder/'.config/openmw'
            config.mkdir(parents=True, exist_ok=True)
            (config/'tes3mp-server.cfg').write_text(
                f'[General]\nlocalAddress = 0.0.0.0\nport = {port}\nmaximumPlayers = {limit}\n'
                f'hostname = PlayBound {port}\nlogLevel = 1\npassword =\n'
                f'[Plugins]\nhome = {world}\nplugins = serverCore.lua\n'
                '[MasterServer]\nenabled = false\naddress = master.tes3mp.com\nport = 25561\nrate = 10000\n')
            extra_env.update(LD_LIBRARY_PATH=str(engine/'lib'), XDG_CONFIG_HOME=str(folder/'.config'))
            cwd = engine
            args = [str(engine/'tes3mp-server.x86_64')]
        elif game_for(port) == 'veloren':
            world = folder/'world'
            recover_world(world)
            cli = world/'server-cli'
            cli.mkdir(parents=True,exist_ok=True)
            (cli/'settings.ron').write_text(
                f'(web_address:"127.0.0.1:{port+1}",shutdown_signals:[SIGTERM],update_shutdown_grace_period_secs:0,)')
            config = world/'server/server_config'
            config.mkdir(parents=True,exist_ok=True)
            (config/'settings.ron').write_text(
                f'(gameserver_protocols:[Tcp(address:"0.0.0.0:{port}")],query_address:None,'
                f'auth_server_address:Some("https://auth.veloren.net"),max_players:{limit},server_name:"PlayBound {port}",)')
            extra_env.update(VELOREN_USERDATA=str(world), VELOREN_ASSETS=str(engine/'assets'))
            args = [str(engine/'veloren-server-cli')]
        elif game_for(port) == 'unvanquished':
            # The default crash reporter forks, leaving the agent watching the wrong PID.
            cwd = engine
            args = [str(engine/'daemonded'), '-nocrashhandler', '-homepath', str(folder), '-pakpath', str(engine/'pkg'),
                    '-set','net_port',str(port),'-set','sv_hostname',f'PlayBound {port}',
                    '-set','sv_maxclients',str(limit),'-set','sv_private','1',
                    *[arg for i in range(1,6) for arg in ('-set', f'sv_master{i}', '')], '-set','g_bot_defaultFill','0','+map',level]
        elif game_for(port) == '0ad':
            args = ['/usr/games/pyrogenesis', '-autostart=random/' + level,
                    '-autostart-host', f'-autostart-host-players={limit}',
                    '-autostart-playername=PlayBound Server', '-autostart-seed=-1',
                    '-autostart-nonvisual', '-quickstart', '-nosound']
        elif game_for(port) == 'warzone-2100':
            config = folder / 'autohost'
            config.mkdir(exist_ok=True)
            challenge = dict(map=level, maxPlayers=limit, scavengers=0, alliances=0,
                             powerLevel=1, bases=2, name=f'PlayBound {port}', techLevel=1,
                             spectatorHost=True, openSpectatorSlots=0, blindMode='none')
            (config/'room.json').write_text(json.dumps(dict(challenge=challenge,
                locked=dict(alliances=True, scavengers=True, bases=True))))
            (folder/'config').write_text('[General]\nportMapping=0\nmasterserver_name=127.0.0.1\nlobbyserver=127.0.0.1\n')
            args = ['/usr/games/warzone2100.real', f'--configdir={folder}', '--autohost=room.json',
                    f'--gameport={port}', '--startplayers=1', '--headless', '--nosound']
        elif game_for(port) == 'openspades':
            # Run only the generators shipped with the read-only engine.
            extra_env['PYTHONPATH'] = str(engine)
            maps = folder/'maps'
            source = engine/'piqueserver/config/maps'
            if not maps.is_symlink():
                maps.symlink_to(source)
            if maps.resolve(strict=True) != source.resolve(strict=True):
                raise ValueError('Unexpected OpenSpades map directory')
            config = dict(name=f'PlayBound {port}', network_interface='0.0.0.0', port=port,
                          master=False, ip_getter='', release_notifications=False,
                          max_players=limit, game_mode='ctf', rotation=[level], scripts=[],
                          status_server=dict(enabled=False), bans=dict(publish=False),
                          ssh=dict(enabled=False), irc=dict(enabled=False))
            (folder/'config.json').write_text(json.dumps(config))
            args = ['/usr/bin/python3', '-B', '-S', '-P', '-m', 'piqueserver', '-d', str(folder),
                    '-c', str(folder/'config.json')]
        elif game_for(port) == 'red-eclipse':
            cwd = engine
            extra_env['LD_LIBRARY_PATH'] = str(engine/'bin/amd64')
            (folder/'servinit.cfg').write_text(f'serverport {port}\nservertype 1\nhttpserver 0\nsv_serverclients {limit}\nsv_serverspectators 1\nsv_defaultmap {level}\nsv_serverdesc "PlayBound {port}"\n')
            args = [str(engine/'bin/amd64/redeclipse_server_linux'),f'-h{folder}',f'-sp{port}']
        elif game_for(port) == 'xonotic':
            cwd = engine
            args = [str(engine/'xonotic-linux64-dedicated'),'-userdir',str(folder),
                    '+port',str(port),'+hostname',f'PlayBound {port}','+sv_public','0',
                    '+maxplayers',str(limit),'+gametype','dm','+map',level]
        elif game_for(port) == 'flightgear':
            args = [str(engine/'fgms'),'-p',str(port),'-a','0','-b','0','-d']
        elif game_for(port) == 'hypersomnia':
            cwd = engine / 'share/hypersomnia'
            config = folder / 'user/conf.d'
            config.mkdir(exist_ok=True,parents=True)
            (config / '50-playbound.json').write_text(json.dumps({
                'self_update': {'update_on_launch':False},
                'server_start': {'port':port,'slots':limit},
                'server': {'server_name':f'PlayBound {port}','daily_autoupdate':False,
                           'notified_server_list':'','allow_webrtc_clients':False,
                           'sync_all_external_arenas_on_startup':False,'arena':level},
                'num_ranked_servers':0,'num_casual_servers':1}))
            args = [str(engine/'bin/Hypersomnia'),'--no-update-on-launch','--dedicated-server',
                    '--server-port',str(port),'--appdata-dir',str(folder)]
        elif game_for(port) in ('factorio','terraria'):
            world = folder/'world'
            recover_world(world)
            world.mkdir(exist_ok=True)
            saved = world_file(world)
            if game_for(port) == 'terraria':
                cwd = engine
                config = folder/'server.cfg'
                config.write_text(f'world={saved}\nautocreate=1\nworldname=PlayBound{port}\nport={port}\nmaxplayers={limit}\nsecure=1\nupnp=0\n')
                args = [str(engine/'TerrariaServer.bin.x86_64'),'-config',str(config),'-noupnp']
            else:
                config = folder/'config.ini'
                config.write_text(f'[path]\nread-data={engine}/data\nwrite-data={folder}\n')
                mods = folder/'mods'
                mods.mkdir(exist_ok=True)
                (mods/'mod-list.json').write_text(json.dumps({'mods':[
                    {'name':name,'enabled':name=='base'} for name in
                    ('base','quality','space-age','elevated-rails','recycler')]}))
                settings_file = folder/'server-settings.json'
                opts = json.loads((engine/'data/server-settings.example.json').read_text())
                opts.update(name=f'PlayBound {port}',max_players=limit,
                            visibility={'public':False,'lan':False},require_user_verification=True)
                settings_file.write_text(json.dumps(opts))
                args = [str(engine/'bin/x64/factorio'),'-c',str(config)]
                if not saved.exists():
                    pending = folder/'new-world.zip'
                    pending.unlink(missing_ok=True)
                    subprocess.run(args+['--create',str(pending)],cwd=folder,timeout=18,check=True,
                                   stdout=output,stderr=subprocess.STDOUT,env={**os.environ,'HOME':str(folder)})
                    pending.replace(saved)
                args += ['--start-server',str(saved),'--server-settings',str(settings_file),'--port',str(port)]
        elif game.get('mod'):
            mod = game['mod']
            args = ['/usr/local/lib/playbound/'+mod+'/OpenRA.Server',f'Game.Mod={mod}',f'Server.Name=PlayBound {port}',f'Server.ListenPort={port}','Server.AdvertiseOnline=False','Server.EnableSingleplayer=True','Server.OrderLatency=5']
        elif game_for(port) == 'hurry-curry':
            base = '/usr/local/lib/playbound/hc'
            args = [base+'/lib/ld-linux-x86-64.so.2','--library-path',base+'/lib',
                    base+'/server','--listen',f'0.0.0.0:{port}','--data-dir',base+'/data']
        elif game_for(port) == 'ysoccer':
            args = ['/usr/bin/java','-Xmx256m','-jar','/usr/local/lib/playbound/ysoccer.jar',str(port),str(port)]
        elif game_for(port) == 'mindustry':
            world = folder / 'world'
            recover_world(world)
            world.mkdir(exist_ok=True)
            command = 'load current' if world_file(world).is_file() else 'host'
            args = ['/usr/bin/java','-Xmx1g','-jar','/usr/local/lib/playbound/mindustry.jar',
                    f'config port {port},playerlimit {limit},config name PlayBound-{port},{command}']
            folder = world
        elif game_for(port) == 'battle-for-wesnoth':
            config = folder / 'wesnothd.cfg'
            config.write_text(f'fifo_path={folder}/control.fifo\n')
            args = ['/usr/local/lib/playbound/wesnothd','-p',str(port),'-c',str(config)]
        elif game_for(port) == 'assaultcube':
            for part in ('config','packages'):
                if not (folder / part).exists():
                    (folder / part).symlink_to('/var/lib/assaultcube/gamedata/' + part)
            args = ['/usr/lib/games/assaultcube/ac_server',f'-c{limit}',f'-nPlayBound-{port}',f'-f{port}','-mlocalhost']
        elif game_for(port) == 'supertuxkart':
            config = folder / 'supertuxkart/config-0.10/config.xml'
            config.parent.mkdir(parents=True,exist_ok=True)
            config.write_text('<stkconfig version="8"><discord_client_id value="-1" /></stkconfig>')
            args = ['/usr/games/supertuxkart',f'--lan-server=PlayBound-{port}',f'--port={port}','--no-graphics',f'--max-players={limit}']
        elif game_for(port) == 'hedgewars':
            args = ['/usr/local/lib/playbound/hedgewars-server','-p',str(port)]
        elif game_for(port) == 'bzflag':
            args = ['/usr/games/bzfs','-p',str(port),'-offa','-q','-j','+r','+s','10','-mp',str(limit)]
        elif game_for(port) == 'freeciv':
            world = folder / 'world'
            recover_world(world)
            world.mkdir(exist_ok=True)
            config = folder / 'setup.serv'
            config.write_text(f'set maxplayers {limit}\nset aifill {min(5, limit)}\n')
            args = ['/usr/games/freeciv-server','-p',str(port),'-r',str(config),'-s',str(world)]
            if world_file(world).is_file():
                args.extend(['-f',str(world_file(world))])
        elif game_for(port) == 'openttd':
            world = folder / 'world'
            recover_world(world)
            world.mkdir(exist_ok=True)
            config = world / 'server.cfg'
            config.write_text(f'[network]\nmax_clients = {limit}\nserver_game_type = local\nserver_name = PlayBound {port}\n')
            args = ['/usr/games/openttd','-D',f'0.0.0.0:{port}','-c',str(config)]
            saved = world_file(world)
            if saved.is_file():
                args.extend(['-g', str(saved)])
        elif game_for(port) == 'teeworlds:ddnet':
            (folder / 'autoexec_server.cfg').write_text('# Managed by PlayBound\n')
            (folder/'storage.cfg').write_text('add_path $CURRENTDIR\nadd_path /usr/share/games/ddnet/data\n')
            args = ['/usr/games/DDNet-Server', 'sv_register 0', f'sv_port {port}', f'sv_map {level}',
                    f'sv_max_clients {limit}', f'sv_name PlayBound {port}', 'clear_votes', 'sv_sixup 0']
        elif game_for(port) == 'luanti':
            config = folder / 'server.conf'
            config.write_text(f'server_announce = false\nmax_users = {limit}\nsecure.enable_security = true\nserver_name = PlayBound Luanti {port}\n')
            world = folder / 'world'
            recover_world(world)
            args = ['/usr/lib/minetest/minetestserver', '--config', str(config),
                    '--port', str(port), '--world', str(world), '--gameid', 'minetest',
                    '--logfile', '']
        elif game_for(port) == 'teeworlds':
            config = folder / 'server.cfg'
            config.write_text(f'sv_port {port}\nsv_name PlayBound {port}\nsv_register 0\nsv_map {level}\nsv_gametype dm\nsv_max_clients {limit}\n')
            args = ['/usr/games/teeworlds-server', '-f', config.name, f'sv_port {port}']
        elif game_for(port) == 'openarena':
            args = ['/usr/games/openarena-server',
            '+set', 'fs_homepath', str(folder), '+set', 'dedicated', '1',
            '+set', 'net_port', str(port), '+set', 'net_enabled', '1',
            '+set', 'sv_hostname', f'PlayBound Arena {port}',
            '+set', 'sv_maxclients', str(limit), '+set', 'sv_master1', '',
            '+set', 'bot_enable', '1', '+set', 'bot_minplayers', str(min(2, limit - 1)),
            '+map', level]
        else:
            raise ValueError('Missing server launch configuration')
        env = {**os.environ, 'HOME': str(folder), 'XDG_CONFIG_HOME': str(folder),
               'XDG_DATA_HOME': str(folder), **extra_env}
        if port in ROOMS:
            close_terminal(ROOMS[port])
        if game_for(port) == 'rollercoaster-tycoon:openrct2':
            proc = park_process(args, folder, env, output)
        else:
            proc = subprocess.Popen(args, stdin=subprocess.PIPE, stdout=output, env=env,
                start_new_session=game_for(port) == "bombsquad" or bool(game.get("steam")),
                stderr=subprocess.STDOUT, cwd=pathlib.Path(args[0]).parent if game.get('mod') else (cwd or folder))
    LOADED.discard(port)
    ROOMS[port] = proc
    LEVELS[port] = level


def apply(request):
    action = request['action']
    port = request.get('port', 27960)
    levels = maps_for(port)
    spec = GAMES[game_for(port)]
    persistent = bool(spec.get('world'))
    world = ROOT / str(port) / 'world'
    snapshot = world.with_name('snapshot')
    if persistent:
        recover_world(world)
        recover_world(snapshot)
    if spec.get('lobby') and action in ('configure','backup','restore'):
        raise ValueError('Manage the match in the game lobby')
    if not spec['maps'] and action == 'map':
        raise ValueError('This game does not support map switching')
    config = settings(port)
    level = request.get('map', LEVELS.get(port, config['map']))
    if level not in levels:
        raise ValueError('Invalid port or map')
    proc = ROOMS.get(port)
    running = proc is not None and proc.poll() is None
    if spec.get('steam') and getattr(proc, 'stopping', None):
        # A large world can outlast one request. Finish the stop here. Only a
        # game that hangs for minutes after its save request is forced to close.
        if running and action not in ('stop', 'restart'):
            stop_steam(port, proc, 0)
            running = proc.poll() is None
        if not running:
            stop(port)
            proc = None
        elif action == 'start':
            raise ValueError('The world is still saving. Start it again once it has stopped.')
    confirmed = None
    if action == 'kick':
        target = roster(port).get(request.get('player'))
        if not target:
            raise ValueError('Refresh the player list.')
        proc.stdin.write(f'clientkick {target[0]}\n'.encode('ascii'))
        proc.stdin.flush()
        time.sleep(.3)
        if request['player'] in roster(port):
            raise ValueError('Player still connected')
    elif action == 'backup':
        if persistent:
            if running:
                raise ValueError('Stop the world before backing up')
            copy_world(world, snapshot)
        else:
            save(port, {**config, 'map': LEVELS.get(port, config['map'])}, True)
    elif action in ('restore', 'configure'):
        if running:
            raise ValueError('Stop the room first')
        if action == 'restore':
            if persistent:
                copy_world(snapshot, world)
            else:
                config = settings(port, True)
        else:
            limit = request.get('limit')
            if type(limit) is not int or not spec.get('min',1) <= limit <= spec.get('max',16):
                raise ValueError('Invalid player limit')
            config['limit'] = limit
        save(port, config)
    elif action == 'key':
        if running:
            raise ValueError('Stop the game before changing its key')
        save_key(port, request.get('secret'))
        stop(port)  # Clear an earlier failure.
    elif action == 'stop':
        stop(port)
    elif action in ('start', 'map', 'restart'):
        if action == 'map' and not running:
            raise ValueError('Start the room before changing the map.')
        if game_for(port) != 'openarena' and action == 'map':
            action = 'restart'
        if action == 'restart' and stop(port) is False:
            raise ValueError('The world is still saving. Start it again once it has stopped.')
        if not running or action == 'restart':
            start(port, level)
        elif action == 'map':
            proc.stdin.write(f'map {level}\n'.encode('ascii'))
            proc.stdin.flush()
        for _ in range(12 if spec.get('mod') or spec.get('slow') else 90):
            time.sleep(.2)
            result = probe(port)
            if result and ((running and action == 'start') or result['map'] == level):
                confirmed = result
                LEVELS[port] = result['map']
                if result['map'] in levels:
                    config['map'] = result['map']
                    save(port, config)
                break
            if ROOMS[port].poll() is not None:
                if spec.get('steam'):
                    break
                raise ValueError('Server exited. Check Logs.')
        else:
            if not (spec.get('mod') or spec.get('slow')):
                raise ValueError('The game did not confirm readiness. Check the console.')
    elif action != 'status':
        raise ValueError('Unknown operation')
    if action != 'status':
        pending = ROOT / 'rooms.tmp'
        pending.write_text(json.dumps({str(p): LEVELS[p] for p, child in ROOMS.items()
                                      if child.poll() is None and not
                                      (GAMES[game_for(p)].get('steam') and getattr(child, 'stopping', None))}))
        pending.replace(ROOT / 'rooms.json')
    rooms = []
    for p, child in list(ROOMS.items()):
        if request.get('job') and p != port:
            continue
        steam = GAMES[game_for(p)].get('steam')
        secret = saved_key(p) if steam and steam.get('key') else None
        with room_log(p, child).open('rb') as log:
            log.seek(max(0, os.fstat(log.fileno()).st_size - 1800))
            tail = '\n'.join(line for line in log.read().decode('utf8','replace').splitlines() if not re.search('pass(word)?|rcon|secret|token',line,re.I))
        for part in (secret or '').split(':'):
            tail = tail.replace(part, '[key]') if part else tail
        refused = bool(secret) and not getattr(child, 'stopping', None) and key_refused(p, child)
        if refused and child.poll() is None:
            # The game never opened a world. Some engines keep retrying forever.
            end_group(child, signal.SIGKILL)
            child.wait()
            end_wine(p)
        info = (confirmed if p == port and confirmed else probe(p)) if child.poll() is None else None
        resources = None
        try:
            rss = pathlib.Path(f'/proc/{child.pid}/statm').read_text().split()[1]
            ticks = pathlib.Path(f'/proc/{child.pid}/stat').read_text().split()
            hz = os.sysconf('SC_CLK_TCK')
            elapsed = float(pathlib.Path('/proc/uptime').read_text().split()[0]) - int(ticks[21]) / hz
            resources = {'cpuCores': (int(ticks[13]) + int(ticks[14])) / hz / max(.1, elapsed),
                         'rssBytes': int(rss) * os.sysconf('SC_PAGE_SIZE'),
                         'collectedAt': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())}
        except OSError:
            pass
        state = 'online' if info else 'failed' if child.poll() is not None else 'starting'
        extra = {}
        if steam:
            # An exit after a stop request is the stop finishing. The next request clears the room.
            if getattr(child, 'stopping', None):
                state, info = 'stopping', None
            detail = 'key' if refused else 'downloading' if downloading(child) else STEAM_FAILURES.get(child.poll())
            if detail:
                extra['detail'] = detail
            if state == 'online' and steam.get('password'):
                extra['joinPassword'] = room_secret(p, 'join-password', 8)
            if state == 'online' and steam.get('adminPassword'):
                extra['adminPassword'] = room_secret(p, 'admin-password', 12)
        rooms.append({'port': p, 'resources': resources, 'state': state, 'log': tail, **extra, **(info or {})})
    held = subprocess.run(['flock', '-n', '/var/lib/playbound/keep', 'true']).returncode != 0
    members = [{'id': key, 'name': item[1]} for key, item in roster(port).items()] if request.get('job') and action in ('status','kick') else []
    backed_up = world_file(snapshot).is_file() if persistent else (ROOT / (str(port) + '.backup')).is_file()
    extra = {'key': 'saved' if saved_key(port) else 'missing'} if spec.get('steam', {}).get('key') else {}
    return {**extra, 'worldReady': persistent and world_file(world).is_file(), 'roster': members, 'limit': config['limit'], 'savedMap': config['map'],
            'backup': backed_up, 'held': held, 'rooms': rooms, 'maps': levels if game_for(port) == 'battlefield-1943:reborn' else MAPS, 'free': shutil.disk_usage(ROOT).free,
            'ip': (subprocess.check_output(['hostname', '-I'], text=True).split() or ['127.0.0.1'])[0]}


def stop_all():
    from concurrent.futures import ThreadPoolExecutor
    def close(port):
        try:
            deadline = time.monotonic() + 120
            while stop(port) is False and time.monotonic() < deadline:
                pass
        except (OSError, ValueError) as error:
            print(f'Could not close room {port}: {error}', file=sys.stderr)
    with ThreadPoolExecutor(max_workers=16) as pool:
        list(pool.map(close, list(ROOMS)))


class Handler(socketserver.StreamRequestHandler):
    timeout = 10
    def handle(self):
        try:
            request = json.loads(self.rfile.readline(1024))
            job = request.get('job')
            if request.get('action') == 'public-key':
                self.wfile.write(json.dumps({'publicKey': public_key()}).encode())
                return
            if job and request.get('action') != 'status':
                key = str(uuid.UUID(job))
                ledger = ROOT / 'recent-jobs.json'
                history = json.loads(ledger.read_text()) if ledger.exists() else {}
                if key in history:
                    if history[key] != request:
                        raise ValueError('Operation already claimed')
                    request = {'action': 'status', 'port': request.get('port', 27960), 'job': job}
                else:
                    # Reserve before applying. A lost reply must never repeat a restart.
                    history[key] = request
                    pending = ROOT / 'jobs.tmp'
                    pending.write_text(json.dumps(dict(list(history.items())[-128:])))
                    pending.replace(ledger)
            result = apply(request)
        except (ValueError, KeyError, OSError, TypeError, subprocess.SubprocessError) as error:
            result = {'error': str(error)}
        self.wfile.write(json.dumps(result).encode())


if __name__ == '__main__':
    if sys.argv[1:] == ['serve']:
        pathlib.Path(SOCKET).unlink(missing_ok=True)
        signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))
        try:
            with socketserver.UnixStreamServer(SOCKET, Handler) as server:
                saved = ROOT / 'rooms.json'
                if saved.exists():
                    for port, level in json.loads(saved.read_text()).items():
                        try:
                            if game_for(int(port)) == 'teeworlds' and level in ('dm4', 'dm5'):
                                level = 'dm1'
                            if level in maps_for(int(port)):
                                start(int(port), level)
                        except (ValueError, OSError):
                            continue
                server.serve_forever()
        finally:
            stop_all()
    elif sys.argv[1:2] == ['run-steam']:
        run_steam(int(sys.argv[2]), sys.argv[3])
    else:
        with socket.socket(socket.AF_UNIX) as client:
            client.connect(SOCKET)
            client.sendall(sys.stdin.buffer.read(1024) + b'\n')
            print(client.makefile().read())




PB_AGENT
(
if ! dpkg -s teeworlds-server >/dev/null 2>&1; then
  test -z "$(ss -Hlun sport = :8303)"
  export DEBIAN_FRONTEND=noninteractive
  apt-get -o Acquire::Retries=2 update
  systemctl mask teeworlds-server.service
  apt-get -y --no-install-recommends install teeworlds-server
fi
if ! test -x /usr/lib/minetest/minetestserver; then
  test -z "$(ss -Hlun sport = :30000)"
  systemctl mask minetest-server.service
  export DEBIAN_FRONTEND=noninteractive
  apt-get -o Acquire::Retries=2 update
  apt-get -y --no-install-recommends install minetest-server minetest-data
fi
test -x /usr/lib/minetest/minetestserver
test -f /usr/share/games/minetest/games/minetest_game/game.conf
if ! test -f /etc/playbound-extra-games; then
  for pkg in bzflag-server openttd ddnet-server freeciv-server; do if dpkg -s "$pkg" >/dev/null 2>&1; then echo "Existing $pkg installation. Choose a clean host." >&2; exit 1; fi; done
  for port in 5155 3979 28460 5556 28763 15000 2759 6567 24500 27032 34197 7777 8412 5000 26000 28801 28802; do test -z "$(ss -Hltun sport = :$port)"; done
  touch /etc/playbound-extra-games
fi
if ! test -x /usr/games/freeciv-server || ! test -x /usr/games/bzfs || ! test -x /usr/games/openttd || ! test -f /usr/share/games/openttd/baseset/opengfx/opengfx.obg || ! test -x /usr/games/DDNet-Server; then
  systemctl mask bzflag.service
  export DEBIAN_FRONTEND=noninteractive
  apt-get -o Acquire::Retries=2 update
  apt-get -y --no-install-recommends install freeciv-server bzflag-server openttd openttd-opengfx ddnet-server
fi
if ! test -x /usr/local/lib/playbound/hedgewars-server; then
  test -z "$(ss -Hltn sport = :46631)"
  (
    work=$(mktemp -d /tmp/pb-hedgewars.XXXXXXXX)
    trap 'rm -rf -- "$work"' EXIT
    cd "$work"
    apt-get -o Acquire::Retries=2 update
    DEBIAN_FRONTEND=noninteractive apt-get -y --no-install-recommends install libgmp10 libffi8
    apt-get download hedgewars
    dpkg-deb -x hedgewars_*.deb pkg
    install -D -m755 pkg/usr/lib/hedgewars/bin/hedgewars-server /usr/local/lib/playbound/hedgewars-server
  )
fi
test -x /usr/games/freeciv-server && test -x /usr/games/bzfs && test -x /usr/games/openttd && test -x /usr/games/DDNet-Server || exit 1
test -f /usr/share/games/openttd/baseset/opengfx/opengfx.obg
(
  set -euo pipefail
  export DEBIAN_FRONTEND=noninteractive
  prefix=/usr/local/lib/playbound
  install -d -m755 "$prefix"
  work=$(mktemp -d /tmp/playbound-extras.XXXXXXXX)
  trap 'rm -rf -- "$work"' EXIT
  cd "$work"
  apt-get -o Acquire::Retries=2 update
  apt-get -y --no-install-recommends install ca-certificates curl openjdk-21-jre-headless supertuxkart libboost-context1.83.0 libboost-filesystem1.83.0 libboost-iostreams1.83.0 libboost-locale1.83.0 libboost-random1.83.0
  fetch_package(){
    curl -qfLsS --proto '=https' --max-time 240 --retry 3 -o "$1" "$2"
    echo "$3  $1" | sha256sum -c -
  }
  # Mutable upstream URLs must never replace known-good files without an exact digest.
  # Keep the newer loader local to this game. Never upgrade the machine's libc.
  optional(){
    local result
    set +e
    ( set -e; "$@" )
    result=$?
    set -e
    if test "$result" != 0; then
      if test -n "${PB_FORGE_INSTALL_STATUS:-}"; then echo partial >"$PB_FORGE_INSTALL_STATUS"; fi
      echo "Could not install $1 ${2:-}. Check package availability and run maintenance." >&2
    fi
  }
  steam(){
    # Only the Steam downloader is installed here. A game downloads when its owner first starts it.
    if ! test -x /usr/games/steamcmd; then
      dpkg --add-architecture i386
      apt-get -o Acquire::Retries=2 update
      if ! apt-cache show steamcmd:i386 >/dev/null 2>&1; then
        cat >/etc/apt/sources.list.d/playbound-steam.sources <<'PB_STEAM_SOURCE'
Types: deb
URIs: http://archive.ubuntu.com/ubuntu/
Suites: noble
Components: multiverse
Architectures: i386
Signed-By: /usr/share/keyrings/ubuntu-archive-keyring.gpg
PB_STEAM_SOURCE
        apt-get -o Acquire::Retries=2 update
      fi
      # The installer's consent text names the Steam Subscriber Agreement.
      echo 'steam steam/question select I AGREE' | debconf-set-selections
      echo "steam steam/license note ''" | debconf-set-selections
      apt-get -y --no-install-recommends install steamcmd:i386
    fi
    apt-get -y --no-install-recommends install libatomic1 libpulse0 libgdiplus libsqlite3-0
    test -x /usr/games/steamcmd
  }
  optional steam
  steam_libraries(){
    # Core Keeper needs a virtual display. Counter-Strike: Source and No More Room in Hell are 32-bit programs.
    apt-get -y --no-install-recommends install xvfb
    apt-get -y --no-install-recommends install libstdc++6:i386 libgcc-s1:i386 zlib1g:i386 libbz2-1.0:i386 libsdl2-2.0-0:i386
    apt-get -y --no-install-recommends install libcurl3t64-gnutls libcurl3t64-gnutls:i386
    if ! test -e /usr/lib/i386-linux-gnu/libtinfo.so.5; then
      # Ubuntu 24.04 dropped these two. Take only them from Ubuntu 22.04.
      printf '%s\n' 'Package: *' 'Pin: release a=jammy-security' 'Pin-Priority: 1' >/etc/apt/preferences.d/playbound-jammy
      cat >/etc/apt/sources.list.d/playbound-jammy.sources <<'PB_JAMMY_SOURCE'
Types: deb
URIs: http://security.ubuntu.com/ubuntu/
Suites: jammy-security
Components: universe
Architectures: amd64 i386
Signed-By: /usr/share/keyrings/ubuntu-archive-keyring.gpg
PB_JAMMY_SOURCE
      apt-get -o Acquire::Retries=2 update
      apt-get -y --no-install-recommends install libtinfo5:amd64 libtinfo5:i386 libncurses5:amd64 libncurses5:i386
    fi
    test -x /usr/bin/Xvfb
    test -e /usr/lib/i386-linux-gnu/libtinfo.so.5
  }
  optional steam_libraries
  windows_games(){
    # Wine runs the servers that only exist for Windows. Totem Arts publishes its files compressed with xdelta3.
    dpkg --add-architecture i386
    apt-get -o Acquire::Retries=2 update
    apt-get -y --no-install-recommends install wine wine64 wine32:i386 xvfb xdelta3
    test -x /usr/lib/wine/wine64
    test -x /usr/bin/xdelta3
    test -e /usr/lib/i386-linux-gnu/wine/i386-unix/ntdll.so
  }
  optional windows_games
  openspades(){
    # Noble x64, CPython 3.12. No sdists, dependency resolution or system site packages.
    apt-get -y --no-install-recommends install python3-pip
    cat >pique.lock <<'PB_WHEELS'
Cython==0.29.37 --hash=sha256:e8af5975ecfae254d8c0051204fca995dda8f93cf9f0bbf7571e3cda2b0cef4d
aiohappyeyeballs==2.7.1 --hash=sha256:9243213661e29250eb41368e5daa826fc017156c3b8a11440826b2e3ed376472
aiohttp==3.11.18 --hash=sha256:40fbf91f6a0ac317c0a07eb328a1384941872f6761f2e6f7208b63c4cc0a7ff6
aiosignal==1.4.0 --hash=sha256:053243f8b92b990551949e63930a839ff0cf0b0ebbe0597b0f3fb19e1a0fe82e
attrs==26.1.0 --hash=sha256:c647aa4a12dfbad9333ca4e71fe62ddc36f4e63b2d260a37a8b83d2f043ac309
automat==25.4.16 --hash=sha256:04e9bce696a8d5671ee698005af6e5a9fa15354140a87f4870744604dcdd3ba1
constantly==23.10.4 --hash=sha256:3fd9b4d1c3dc1ec9757f3c52aef7e53ad9323dbe39f51dfd4c43853b68dfa3f9
frozenlist==1.8.0 --hash=sha256:494a5952b1c597ba44e0e78113a7266e656b9794eec897b19ead706bd7074383
hyperlink==21.0.0 --hash=sha256:e6b14c37ecb73e89c77d78cdb4c2cc8f3fb59a885c5b3f819ff4ed80f25af1b4
idna==3.22 --hash=sha256:31a31af1332d71003834bba75d6ace36b5c68932a27e803d745d3fb0e78988e4
incremental==24.11.0 --hash=sha256:a34450716b1c4341fe6676a0598e88a39e04189f4dce5dc96f656e040baa10b3
jinja2==3.1.6 --hash=sha256:85ece4451f492d0c13c5dd7c13a64681a86afae63a5f347908daf103ce6d2f67
markupsafe==3.0.4 --hash=sha256:8e124f974786f831d6043728e38296969d3579db8896fe004682f5758e613581
multidict==6.9.1 --hash=sha256:976fd7689d69ec78d67d31d38d396d8adb562f7e8368279f76aed4aa451fa06d
packaging==26.4 --hash=sha256:81383611a09c1bc0b08b76e0fd5829d7c6824c65b27a6aee339da133f4233ea2
pillow==10.4.0 --hash=sha256:86dcb5a1eb778d8b25659d5e4341269e8590ad6b4e8b44d9f4b07f8d136c414a
piqueserver==1.4.2 --hash=sha256:fd95af19510c5bf33a997442ae9cef206a4ea2ffe6fec9261fbae07ac272909a
propcache==0.5.4 --hash=sha256:2814ecd8e818f487bee4b0f921bc4d1c176cc5fc71ac0f072d0fa67eda4ac14b
pyenet==1.3.17 --hash=sha256:8e170c56d9c223c7ea23f56a237298ad4691cc6bdf6f0149728eb4989dec0fff
toml==0.10.2 --hash=sha256:806143ae5bfb6a3c6e736a764057db0e6a0e05e338b5630894a5f779cabb4f9b
twisted==26.10.0 --hash=sha256:3732f42af218925a0fe78d6668db55853f7fb532245a89a2669babe7d3000fa8
typing_extensions==4.16.0 --hash=sha256:481caa481374e813c1b176ada14e97f1f67a4539ce9cfeb3f350d78d6370c2e8
yarl==1.25.1 --hash=sha256:c6f117789d22dce188e5754e8bc65b7e6ebf8cb73963b9fa761f672a5883769d
zope_interface==8.7 --hash=sha256:90aef6e0a9924af18f60528895f2fc50cb634191939d65b10a96d9ced05030b5
PB_WHEELS
    local release="$prefix/releases/pique-$(sha256sum pique.lock | cut -d' ' -f1)"
    if ! test -d "$release"; then
      install -d -m755 "$prefix/releases"
      local stage
      stage=$(mktemp -d "$prefix/releases/.pique.XXXXXXXX")
      trap 'rm -rf -- "$stage"' EXIT
      /usr/bin/python3 -I -m pip --isolated install --no-cache-dir --only-binary=:all: --no-deps --require-hashes --target "$stage/lib" -r pique.lock
      PYTHONPATH="$stage/lib" /usr/bin/python3 -B -S -P -m piqueserver --help >/dev/null
      for name in classicgen random; do test -s "$stage/lib/piqueserver/config/maps/$name.txt"; done
      chmod -R a+rX "$stage/lib"
      mv -T "$stage/lib" "$release"
      rmdir "$stage"
      trap - EXIT
    fi
    ln -s "$release" current-pique
    mv -Tf current-pique "$prefix/openspades"
  }
  arena_shooter(){
    local game=$1 version=$2 target="$prefix/releases/$1-$2" stage
    if ! test -f "$target/.forge-ready"; then
      mkdir "$game"
      case "$game" in
        quake-ii-original)
          fetch_package q2.deb 'https://archive.ubuntu.com/ubuntu/pool/multiverse/y/yquake2/yamagi-quake2-core_8.30+dfsg-1_amd64.deb' b8bcd4c1113ea5da4fac33510f5d3be4962fd55403a5f8df27b7379756fc4f0d
          dpkg-deb -x q2.deb q2
          install -m755 q2/usr/lib/yamagi-quake2/q2ded "$game/"
          mkdir "$game/baseq2"
          install -m644 q2/usr/lib/yamagi-quake2/baseq2/game.so "$game/baseq2/"
          # Only copy the reviewed Original assets. Never import local binaries or configs.
          for pak in pak0.pak pak1.pak pak2.pak; do
            install -m644 "/opt/playbound-import/quake2/baseq2/$pak" "$game/baseq2/"
          done
          (cd "$game/baseq2"; sha256sum -c - <<'Q2_ASSETS'
1ce99eb11e7e251ccdf690858effba79836dbe5e32a4083ad00a13ecda491679  pak0.pak
678210ecd1b27dde1c645660333a1a7b139d849425793859657f804d379b62ad  pak1.pak
cb88d584ef939d08e24433a6cf86274737303fac2bbd94415927a75e6b269dd8  pak2.pak
Q2_ASSETS
          )
          ;;
        bombsquad)
          fetch_package ball.tgz "https://files.ballistica.net/bombsquad/builds/BombSquad_Server_Linux_x86_64_${version}.tar.gz" 4bc3579c29a02e1b17ed71f663eb97146e2f2de83e41c56aba2fdf25667882b0
          fetch_package ball-python.tgz "https://github.com/astral-sh/python-build-standalone/releases/download/20260924/cpython-3.14.7%2B20260924-x86_64-unknown-linux-gnu-install_only.tar.gz" 5539eaf1de20bd9b5f43ea11c3c1f84cbac74fe927ac050318a9210c022618cb
          tar -xzf ball.tgz --strip-components=1 -C "$game"
          tar -xzf ball-python.tgz -C "$game" python/bin/python3.14 python/lib/libpython3.14.so.1.0 python/lib/python3.14
          test -x "$game/dist/bombsquad_headless"
          test -f "$game/bombsquad_server"
          test -x "$game/python/bin/python3.14"
          ;;
        wolfenstein-enemy-territory)
          fetch_package et.tar.gz https://www.etlegacy.com/download/file/785 7f0d5aa3f630cbe6574592d1f41b2feb5542c5e7decada30f84251b3f8908018
          fetch_package et.zip https://mirror.playbound.club/games/wolfenstein-enemy-territory/2.60b/ET-260b-Base-Data.zip 1235e51d8b31f39c45179d6d245ae9d3fe0ee5c9bd61f22bd082959691f8bfa6
          python3 - "$game" <<'PB_ET'
from pathlib import Path
import sys, tarfile, zipfile
root=Path(sys.argv[1])
with tarfile.open('et.tar.gz') as t:
    for item in t:
        name=item.name.removeprefix('etlegacy-v2.86.2-x86_64/')
        if item.isfile() and (name=='etlded.x86_64' or name.startswith(('legacy/','licenses/'))):
            item.name=name
            t.extract(item,root,filter='data')
with zipfile.ZipFile('et.zip') as z:
    for name in ('pak0.pk3','pak1.pk3','pak2.pk3'):
        z.extract(name,root/'etmain')
PB_ET
          chmod 755 "$game/etlded.x86_64"
          test -s "$game/legacy/qagame.mp.x86_64.so"
          ;;
        freedoom)
          apt-get -y --no-install-recommends install libsdl1.2debian
          fetch_package zan.deb https://debian.drdteam.org/pool/multiverse/z/zandronum-server/zandronum-server_3.2.1-1_amd64.deb 9877f51263f5fd5f9b8e41fae1c0d3cd2c43136ad04975857a7e5921a040445c
          fetch_package doom.zip https://github.com/freedoom/freedoom/releases/download/v0.13.0/freedoom-0.13.0.zip 3f9b264f3e3ce503b4fb7f6bdcb1f419d93c7b546f4df3e874dd878db9688f59
          fetch_package zan.tar.bz2 https://zandronum.com/downloads/zandronum3.2.1-linux-x86_64.tar.bz2 9f4b93ed99ab15d2406e697e2a06d956eb808c9ac2e53e62ae9f1affb53c86c0
          dpkg-deb -x zan.deb zan
          install -m755 zan/usr/games/zandronum/zandronum-server "$game/"
          python3 - "$game" <<'PB_WAD'
from pathlib import Path
import sys, tarfile, zipfile
root=Path(sys.argv[1])
with tarfile.open('zan.tar.bz2') as t:
    for name in ('zandronum.pk3','skulltag_actors.pk3'):
        t.extract(name,root,filter='data')
with zipfile.ZipFile('doom.zip') as z:
    (root/'freedoom2.wad').write_bytes(z.read('freedoom-0.13.0/freedoom2.wad'))
PB_WAD
          ;;
        *) return 1;;
      esac
      test -z "$(find "$game" ! -type f ! -type d -print -quit)"
      chmod -R a+rX,go-w "$game"
      touch "$game/.forge-ready"
      install -d -m755 "$prefix/releases"
      stage=$(mktemp -d "$prefix/releases/.staging.XXXXXXXX")
      mv "$game" "$stage/server"
      mv -T "$stage/server" "$target"
      rmdir "$stage"
    fi
    ln -s "$target" "$work/current-$game"
    mv -Tf "$work/current-$game" "$prefix/$game"
  }
  if test -d /opt/playbound-import/quake2/baseq2 || test -f "$prefix/releases/quake-ii-original-8.30/.forge-ready"; then
    optional arena_shooter quake-ii-original 8.30
  fi
  optional arena_shooter bombsquad 1.8.11
  optional arena_shooter freedoom 3.2.1-1
  optional arena_shooter wolfenstein-enemy-territory 2.86.2
  optional openspades
  optional apt-get -y --no-install-recommends install 0ad
  optional apt-get -y --no-install-recommends install warzone2100
  hurry_curry(){
    hc="$prefix/releases/hc-3.1.2-1c743514"
    if ! test -x "$hc/server"; then
      apt-get -y --no-install-recommends install upx-ucl
      fetch_package hc.bin https://hurrycurry-download.metamuffin.org/server-x86_64-unknown-linux-gnu 1c743514b791120e32fc09df5ec084718e90e502b070e3c1fa4a69bba6bfbe43
      fetch_package hc.zip https://hurrycurry-download.metamuffin.org/data.zip 2b6a01efeb84888793ab29c3edbb2dbd7caf5dbc78691d26409e805f07c20a95
      fetch_package hc.deb https://deb.debian.org/debian/pool/main/g/glibc/libc6_2.43-9_amd64.deb 3fc8ff537fff1ef5f01e2d4a8d1002f912c06f3e53ef959996422da554eb70b9
      dpkg-deb -x hc.deb hc-lib
      python3 -m zipfile -e hc.zip package
      test -s package/data/index.yaml
      mv hc-lib/usr/lib/x86_64-linux-gnu package/lib
      upx-ucl -d -o package/server hc.bin
      chmod 755 package/server
      install -d -m755 "$prefix/releases"
      stage=$(mktemp -d "$prefix/releases/.staging.XXXXXXXX")
      mv package "$stage/server"
      mv -T "$stage/server" "$hc"
      rmdir "$stage"
    fi
    ln -s "$hc" current-hc
    mv -Tf current-hc "$prefix/hc"
  }
  optional hurry_curry
  # Ubuntu's 1.16 daemon cannot host a 1.18 match. Extract only the reviewed binary.
  wesnoth(){
    fetch_package wes.deb https://deb.debian.org/debian/pool/main/w/wesnoth-1.18/wesnoth-1.18-server_1.18.5-1_amd64.deb 151d8d96505dee303f6039df89bbcf8fb95ef807e627627935347776a1294e0b
    dpkg-deb -x wes.deb wes
    install -m755 wes/usr/games/wesnothd-1.18 "$prefix/wesnothd.new"
    mv -f "$prefix/wesnothd.new" "$prefix/wesnothd"
  }
  optional wesnoth
  java_server(){
    local jar=$1
    if test -f "$prefix/$jar" && echo "$3  $prefix/$jar" | sha256sum -c -; then return; fi
    fetch_package "$@"
    install -m644 "$jar" "$prefix/$jar.new"
    mv -f "$prefix/$jar.new" "$prefix/$jar"
  }
  optional java_server mindustry.jar https://github.com/Anuken/Mindustry/releases/download/v160.8/server-release.jar faeaf247a8b622de940181a96cb21cb20692d3c3da4e8ac3f79cb4af5059aa6c
  optional java_server ysoccer.jar https://github.com/RyShoe8/playbound/releases/download/ysoccer-online-latest/ysoccer-server.jar 1d34d3a1c6ccd24bd587f8f8190505fcb889b0e466487ccc4b9d24e6f726ea61
  # Use the Ubuntu package's own data verification and avoid starting a desktop client.
  apt-get -y --no-install-recommends install assaultcube
  test -s /var/lib/assaultcube/gamedata/packages/maps/official/ac_africa.cgz
  apt-get -y --no-install-recommends install squashfs-tools libicu74 libssl3t64
  flightgear(){
    local revision=26e3dbd4124a10ea825806b77d32e046527cfe9d
    local dest="$prefix/flightgear"
    if test -x "$dest/fgms" && grep -qx "$revision" "$dest/.revision"; then return; fi
    apt-get -y --no-install-recommends install g++ make cmake zlib1g-dev
    fetch_package fgms.tgz "https://codeload.github.com/FlightGear/fgms/tar.gz/$revision" 3e16751b1394cdeaf297d727111ff72afae38a008b959275a933104a8cbea26a
    tar -xzf fgms.tgz --no-same-owner
    chmod 711 "$work"
    install -d -o nobody -m700 fgbuild
    runuser -u nobody -- cmake -S "fgms-$revision" -B fgbuild -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIB=OFF -DBUILD_SERVER2=OFF -DENABLE_DEBUG_SYMBOLS=OFF
    runuser -u nobody -- cmake --build fgbuild --parallel 2
    test -f fgbuild/fgms && test ! -L fgbuild/fgms || return 1
    install -d -m755 "$dest"
    install -m755 fgbuild/fgms "$dest/fgms.new"
    mv -f "$dest/fgms.new" "$dest/fgms"
    echo "$revision" > "$dest/.revision"
  }
  optional flightgear
  kart_server(){
    local dest="$prefix/releases/srb2kart-1.6-pb1"
    if ! test -x "$dest/srb2kart"; then
      apt-get -y --no-install-recommends install build-essential libsdl2-dev libsdl2-mixer-dev libcurl4-openssl-dev zlib1g-dev pkg-config
      fetch_package kart.tgz 'https://codeload.github.com/STJr/Kart-Public/tar.gz/refs/tags/v1.6' 924489e33ebb7e41bae3b84a65be2aae2ca01e2050938bff1e702b39848958d6
      fetch_package kart.zip 'https://github.com/STJr/Kart-Public/releases/download/v1.6/AssetsLinuxOnly.zip' 7a384fb99d42f0cf41d12e3ed873754f9a5ba2b993d5e54bde7962bea3accdd1
      chmod 711 "$work"
      install -d -o nobody -m700 kartbuild
      runuser -u nobody -- tar --no-same-owner -xz -C kartbuild <kart.tgz
      # Use the engine's single-process signal handler so the supervised PID owns the UDP socket.
      local src=kartbuild/Kart-Public-1.6
      runuser -u nobody -- sed -i '/^#define NEWSIGNALHANDLER$/d' "$src/src/sdl/i_system.c"
      runuser -u nobody -- make -C "$src/src" -j2 LINUX64=1 LINUX=1 NOUPX=1 NOHW=1 NOGME=1 NOPNG=1 NOASM=1
      local exe="$src/bin/Linux64/Release/lsdl2srb2kart"
      test -f "$exe" && test ! -L "$exe" || return 1
      install -d -m755 "$prefix/releases"
      local stage
      stage=$(mktemp -d "$prefix/releases/.kart.XXXXXXXX")
      python3 - "$stage" <<'PY'
import sys,zipfile
with zipfile.ZipFile('kart.zip') as archive:
    for name in ('srb2.srb','maps.kart','gfx.kart','chars.kart','bonuschars.kart',
                 'textures.kart','sounds.kart','music.kart','LICENSE.txt','LICENSE-3RD-PARTY.txt'):
        archive.extract(name,sys.argv[1])
PY
      install -m755 "$exe" "$stage/srb2kart"
      chmod 755 "$stage"
      mv -T "$stage" "$dest"
    fi
    ln -s "$dest" current-kart
    mv -Tf current-kart "$prefix/sonic-robo-blast-2-kart"
  }
  optional kart_server
  # Keep the two large transfers independent of the smaller packages.
  large_server(){
    local game=$1 hash=$2 url=$3 size=$4 target="$prefix/releases/$1-$2" source
    if ! test -d "$target"; then
      curl -qfLsS --proto '=https' --max-filesize "$size" --max-time 480 --retry 1 --retry-max-time 120 -o "$game.archive" "$url"
      case "$game" in
        battlefield-1943-reborn)
          echo "$hash  $game.archive" | sha256sum -c -
          source=BF1943-Reborn-Server-0.4.8.12-linux
          tar --no-same-owner -xzf "$game.archive" "$source"
          test -x "$source/bf1943-server" && test -x "$source/bin/bf1943" || return 1
          ;;
        space-station-14)
          echo "$hash  $game.archive" | sha256sum -c -
          apt-get -y --no-install-recommends install libicu74 libssl3t64 libgssapi-krb5-2 zlib1g libsqlite3-0
          source=station
          python3 -m zipfile -e "$game.archive" "$source"
          chmod 755 "$source/Robust.Server"
          test -s "$source/Resources/Assemblies/Content.Server.dll"
          test -s "$source/build.json"
          # Use the release's required .NET major without changing system packages.
          curl -qfLsS --proto '=https' --max-filesize 40000000 --max-time 240 --retry 1 -o station-runtime.tgz \
            'https://builds.dotnet.microsoft.com/dotnet/Runtime/10.0.16/dotnet-runtime-10.0.16-linux-x64.tar.gz'
          echo 'b4cd850a1a2e35254220372ee825feca202df3f51d869c14e7b98ea348ee125c3bbc4f6fa41270f73041d3a167cac2010f148aa2e3070c7791eeb75ad706265d  station-runtime.tgz' | sha512sum -c -
          mkdir "$source/dotnet"
          tar -xzf station-runtime.tgz -C "$source/dotnet" --no-same-owner
          test -s "$source/dotnet/host/fxr/10.0.16/libhostfxr.so"
          chmod -R a+rX "$source"
          ;;
        rimworld:rimworld-together)
          echo "$hash  $game.archive" | sha256sum -c -
          apt-get -y --no-install-recommends install libicu74 libssl3t64
          source=rtserver
          python3 - "$game.archive" <<'PY'
import sys,zipfile
with zipfile.ZipFile(sys.argv[1]) as archive:
    archive.extract('RTServer', 'rtserver')
PY
          echo "f77acf3c56875bd569b930956f736f0d0d14f64dfe5215e781def62fb111f48e  $source/RTServer" | sha256sum -c -
          chmod 755 "$source/RTServer"
          echo "$hash" >"$source/.verified"
          ;;
        rollercoaster-tycoon:openrct2)
          echo "$hash  $game.archive" | sha256sum -c -
          apt-get -y --no-install-recommends install libzip4t64 libicu74 libcurl4t64 libfontconfig1 libpng16-16t64 libssl3t64
          source=OpenRCT2
          python3 - "$game.archive" <<'PY'
import sys,tarfile,zipfile
from pathlib import Path
with tarfile.open(sys.argv[1], 'r|gz') as archive:
    for member in archive:
        if member.isfile() and member.name.startswith('OpenRCT2/'):
            archive.extract(member,filter='data')
# Keep the title sequence and its community credits intact.
with zipfile.ZipFile('OpenRCT2/data/sequence/openrct2.parkseq') as sequence:
    Path('OpenRCT2/start.park').write_bytes(sequence.read('Electric Fields by BIGAL.park'))
PY
          chmod 755 "$source/openrct2-cli"
          test -s "$source/libopenrct2.so"
          test -s "$source/start.park"
          ;;
        morrowind)
          echo "$hash  $game.archive" | sha256sum -c -
          apt-get -y --no-install-recommends install libluajit-5.1-2
          python3 - "$game.archive" <<'PY'
import sys,tarfile
with tarfile.open(sys.argv[1]) as archive:
    for item in archive:
        if item.name.startswith('TES3MP-server/') and (item.isfile() or item.isdir()):
            archive.extract(item,filter='data')
PY
          source=TES3MP-server
          chmod -R a+rX "$source"
          test -s "$source/server/scripts/serverCore.lua"
          test -s "$source/server/data/requiredDataFiles.json"
          chmod 755 "$source/tes3mp-server.x86_64"
          LD_LIBRARY_PATH="$PWD/$source/lib" ldd "$source/tes3mp-server.x86_64" >tes3mp.libs
          if grep -q 'not found' tes3mp.libs; then return 1; fi
          ;;
        veloren)
          echo "$hash  $game.archive" | sha256sum -c -
          python3 - "$game.archive" <<'PY'
import sys,zipfile
with zipfile.ZipFile(sys.argv[1]) as archive:
    for name in archive.namelist():
        if name.startswith('assets/') or name in ('veloren-server-cli','LICENSE'):
            archive.extract(name,'veloren')
PY
          source=veloren
          chmod 755 "$source/veloren-server-cli"
          test -s "$source/assets/common/abilities/ability_set_manifest.ron"
          ;;
        unvanquished)
          echo "$hash  $game.archive" | sha256sum -c -
          python3 - "$game.archive" <<'PY'
import sys,zipfile,io
with zipfile.ZipFile(sys.argv[1]) as archive:
    prefix='unvanquished_0.56.2/'
    for name in archive.namelist():
        if name.startswith(prefix+'pkg/') or name.startswith(prefix+'LICENSE'):
            archive.extract(name)
    with zipfile.ZipFile(io.BytesIO(archive.read(prefix+'linux-amd64.zip'))) as native:
        for name in ('daemonded','nacl_loader','nacl_helper_bootstrap','irt_core-amd64.nexe'):
            native.extract(name,prefix)
PY
          source=unvanquished_0.56.2
          chmod 755 "$source"/{daemonded,nacl_loader,nacl_helper_bootstrap}
          test -s "$source/pkg/map-plat23_1.14.dpk"
          ;;
        red-eclipse)
          echo "$hash  $game.archive" | sha256sum -c -
          python3 - "$game.archive" <<'PY'
import sys,tarfile
with tarfile.open(sys.argv[1],'r|bz2') as tar:
    for f in tar:
        if f.isfile() and f.name.startswith(('redeclipse-2.0.0/bin/amd64/', 'redeclipse-2.0.0/config/', 'redeclipse-2.0.0/data/')):
            tar.extract(f,filter='data')
PY
          source=redeclipse-2.0.0
          test -x "$source/bin/amd64/redeclipse_server_linux"
          test -s "$source/bin/amd64/libsteam_api.so"
          test -s "$source/data/maps/rift.mpz"
          ;;
        xonotic)
          echo "$hash  $game.archive" | sha512sum -c -
          python3 - "$game.archive" <<'PY'
import sys,zipfile
with zipfile.ZipFile(sys.argv[1]) as archive:
    for f in archive.namelist():
        if f.startswith('Xonotic/data/') or f == 'Xonotic/xonotic-linux64-dedicated':
            archive.extract(f)
PY
          source=Xonotic
          chmod 755 "$source/xonotic-linux64-dedicated"
          test -s "$source/data/xonotic-20230620-maps.pk3"
          ;;
        *) return 1;;
      esac
      rm -f -- "$game.archive"
      test -z "$(find "$source" ! -type f ! -type d -print -quit)"
      chmod -R go-w "$source"
      install -d -m755 "$prefix/releases"
      stage=$(mktemp -d "$prefix/releases/.staging.XXXXXXXX")
      mv "$source" "$stage/server"
      mv -T "$stage/server" "$target"
      rmdir "$stage"
    fi
    ln -s "$target" "$work/current-$game"
    mv -Tf "$work/current-$game" "$prefix/$game"
  }
  standalone(){
    local game=$1 digest=$2 url=$3 target="$prefix/releases/$1-$2" source
    if ! test -d "$target"; then
      fetch_package "$game.download" "$url" "$digest"
      case "$game" in
        factorio)
          tar -xJf "$game.download" --no-same-owner
          source=factorio
          test -x "$source/bin/x64/factorio"
          test -s "$source/data/server-settings.example.json"
          ;;
        terraria)
          python3 -m zipfile -e "$game.download" terraria
          source=terraria/1462/Linux
          chmod 755 "$source/TerrariaServer.bin.x86_64"
          test -s "$source/TerrariaServer.exe"
          ;;
        hypersomnia)
          unsquashfs -no-progress -processors 2 -offset 944632 -d hyper "$game.download" usr
          source=hyper/usr
          test -x "$source/bin/Hypersomnia"
          test -s "$source/share/hypersomnia/default_config.json"
          ;;
        *) return 1;;
      esac
      test -z "$(find "$source" ! -type f ! -type d -print -quit)"
      chown -R root:root "$source"
      chmod -R go-w "$source"
      install -d -m755 "$prefix/releases"
      stage=$(mktemp -d "$prefix/releases/.staging.XXXXXXXX")
      mv "$source" "$stage/server"
      mv -T "$stage/server" "$target"
      rmdir "$stage"
    fi
    ln -s "$target" "$work/current-$game"
    mv -Tf "$work/current-$game" "$prefix/$game"
  }
  optional standalone factorio 78da2f5aa99e9e0af7586d6bf82c04aae91165d53036720dabb26e855688f3ae https://factorio.com/get-download/2.1.25/headless/linux64
  optional standalone terraria 51a1f96c9f2c781cfaa28bd2467d4d11427fad3da90c3e6d21984ba6278deb80 https://terraria.org/api/download/pc-dedicated-server/terraria-server-1462.zip
  optional standalone hypersomnia e909731c3e6cfbb7996ba2ead2e8e503a3f06c0da4c47e8a953795157ae77892 https://hypersomnia.io/builds/latest/Hypersomnia-Headless.AppImage
  strategy(){
    local mod=$1 offset=$2 folder=$3 url=$4 hash=$5
    if test -x "$prefix/$mod/OpenRA.Server" && grep -qx "$hash" "$prefix/$mod/.playbound-version"; then return; fi
    fetch_package "$mod.image" "$url" "$hash"
    unsquashfs -no-progress -processors 2 -offset "$offset" -d "$mod-package" "$mod.image" "usr/lib/$folder"
    local source="$work/$mod-package/usr/lib/$folder"
    test -x "$source/OpenRA.Server"
    test -f "$source/mods/$mod/mod.yaml"
    test -z "$(find "$source" ! -type f ! -type d -print -quit)"
    chown -R root:root "$source"
    chmod -R go-w "$source"
    echo "$hash" > "$source/.playbound-version"
    install -d -m755 "$prefix/releases"
    local target="$prefix/releases/$mod-$hash"
    if ! test -d "$target"; then
      stage=$(mktemp -d "$prefix/releases/.staging.XXXXXXXX")
      mv "$source" "$stage/server"
      mv -T "$stage/server" "$target"
      rmdir "$stage"
    fi
    ln -s "$target" "$work/current-$mod"
    mv -Tf "$work/current-$mod" "$prefix/$mod"
    rm -f -- "$mod.image"
  }
  optional strategy ra 944632 openra 'https://github.com/OpenRA/OpenRA/releases/download/release-20250330/OpenRA-Red-Alert-x86_64.AppImage' 3cb71c7428188c8526dd8916993fc16fa17ba5f28a35968a8267f3db9f2186fe
  optional strategy hv 944632 openhv 'https://github.com/OpenHV/OpenHV/releases/download/20250725/OpenHV-20250725-x86_64.AppImage' 01b1bf1cf86500f61d833e22055a035e56d07b3ddbc83b91446d684b35921aa3
  optional strategy e2140 944632 openra 'https://github.com/OpenE2140/OpenE2140/releases/download/release-20261122/OpenE2140-release-20261122-x86_64.AppImage' 4aa82487376de3ac132c4531a26b5352a7fefd3a91010c44c4f7835074c4aa61
  optional strategy ca 944632 openra 'https://github.com/Inq8/CAmod/releases/download/1.09/CombinedArms-1.09-x86_64.AppImage' 09a56e835cdc22de896bd3731bf975442cbe31769cb04a54f9c444f28ed8049c
  optional strategy cnc 944632 openra 'https://github.com/OpenRA/TiberianDawnHD/releases/download/release-20250330-v4/TiberianDawnHD-release-20250330-x86_64.AppImage' 0703958c92dcd91ceb952a13d4e03f6eca77aa7cdb9ce1a86e69288bf73e1936
  optional strategy rv 193728 openra 'https://github.com/MustaphaTR/Romanovs-Vengeance/releases/download/playtest-20241215/Romanovs.Vengeance-playtest-20241215-x86_64.AppImage' f6f527fd3978ce15e89790ae2b3a165dc5d329e35a84fd90db29b8c4cedd4eed
  optional strategy cn 944632 openra 'https://github.com/DoGyAUT/crystallized-nexus/releases/download/playtest-20260820/CrystallizedNexus-playtest-20260820-x86_64.AppImage' c3db42ad7dd7c369763eb68db241d117a4bc46fe6a292e26db61d905175d2823
  # Only provision the public runtime when this host supplies its own game data.
  if test -f /var/lib/playbound/bf1943-data/game/default.xex || test -f /var/lib/playbound/bf1943-data/package; then
    optional large_server battlefield-1943-reborn 24b91c7b542d68e721a02132d7e7961413723b4ca7a0ebcf980bbc1354bb41ed https://github.com/TekRantGaming/Battlefield-1943-Reborn/releases/download/v0.4.8.12/BF1943-Reborn-Server-0.4.8.12-linux.tar.gz 89513108
    import_reborn(){
      local data=/var/lib/playbound/bf1943-data engine="$prefix/battlefield-1943-reborn"
      test -f "$data/package" && ! test -s "$data/game/default.xex" || return 0
      test -d "$data" && ! test -L "$data" && ! test -L "$data/package" || return 1
      cd "$engine"
      runuser -u pbhost -- env HOME="$data" LD_LIBRARY_PATH="$engine/bin:$engine/lib/desktop" SDL_AUDIO_DRIVER=dummy SDL_VIDEO_DRIVER=offscreen "$engine/bin/bf1943" --server --install_game="$data/package" --game_data_root="$data/game" --user_data_root="$data/import"
      test -s "$data/game/default.xex"
    }
    optional import_reborn
  fi
  optional large_server space-station-14 9d6469f22c624aacdb46bd5ef78931623732d323b23224f6f4d6684d77f2bd59 'https://github.com/space-wizards/space-station-14/releases/download/v2026.07.27.1/SS14.Server_linux-x64.zip' 44000000
  optional large_server rimworld:rimworld-together c42e2d9e7bb87db595a9eb1024cfbff8125076ab7644f2829eda9261a52ed800 'https://github.com/RimWorld-Together/Rimworld-Together/releases/download/26.8.31.1/Server-linux-x64.zip' 29092938
  optional large_server rollercoaster-tycoon:openrct2 70cf72fba07834b92ac0861ef1668ad2f0950839388c97d8a55bc8b750a566ae 'https://github.com/OpenRCT2/OpenRCT2/releases/download/v0.5.8/OpenRCT2-v0.5.8-Linux-noble-x86_64.tar.gz' 92560955
  optional large_server morrowind 106a56e32a00ff7a92b574fae0e25671e90a199f509b16d483a8d7da6fc3bcf0 'https://github.com/TES3MP/TES3MP/releases/download/tes3mp-0.8.1/tes3mp-server-GNU%2BLinux-x86_64-release-0.8.1-68954091c5-6da3fdea59.tar.gz' 11119060
  optional large_server veloren 5fdc9811885b8bba4b1cb4ed66afc71e2b52909a4f93f7823a0c94f33c3d00cb 'https://github.com/veloren/veloren/releases/download/weekly/weekly-linux-x86_64-2026-10-14T20_51.zip' 471239502
  optional large_server unvanquished 81a82712e774a9c11bbe4ad9e34fc6eca0ec92e69a72cb2a9f320fadf5db66ff 'https://github.com/Unvanquished/Unvanquished/releases/download/v0.56.2/unvanquished_0.56.2.zip' 626828717
  optional large_server red-eclipse b15c14214e4b86c232828b39d3531fa9217b41bc695892f10166aef746387190 https://github.com/redeclipse/base/releases/download/v2.0.0/redeclipse_2.0.0_nix.tar.bz2 948705751
  optional large_server xonotic cb39879e96f19abb2877588c2d50c5d3e64dd68153bec3dd1bebedf4d765e506afa419c28381d7005aed664cb1a042571c132b5b319e4308cab67745d996c2a6 https://download.evil-ant-colony.org/xonotic/xonotic-0.8.6.zip 1238439495
)

#!/bin/bash
set -euo pipefail
. /etc/os-release
[[ $ID == ubuntu && $VERSION_ID == 24.04 && $(uname -m) == x86_64 ]]
export DEBIAN_FRONTEND=noninteractive
if ! dpkg -s openarena-server 2>/dev/null | grep -q 'Status: install ok installed'; then
  systemctl mask openarena-server.service
  apt-get -o Acquire::Retries=2 update
  apt-get -y --no-install-recommends install openarena-server python3
fi
# Opens the game keys that owners send to this machine.
if ! command -v openssl >/dev/null; then
  apt-get -o Acquire::Retries=2 update
  apt-get -y --no-install-recommends install openssl
fi
id pbhost >/dev/null 2>&1 || useradd --system --create-home --home-dir /var/lib/playbound --shell /usr/sbin/nologin pbhost
test -x /usr/games/openarena-server

# Only the managed instance should bind the game port.
systemctl stop openarena-server.service || true
systemctl mask openarena-server.service
cat > /etc/systemd/system/playbound-local.service <<'UNIT'
[Unit]
Description=PlayBound local game host
After=network.target

[Service]
User=pbhost
RuntimeDirectory=playbound-local
RuntimeDirectoryMode=0700
WorkingDirectory=/var/lib/playbound
ExecStart=/usr/local/bin/playbound-agent serve
Restart=on-failure
KillMode=mixed
TimeoutStopSec=180
NoNewPrivileges=yes
PrivateTmp=yes
ProtectSystem=strict
ReadWritePaths=/var/lib/playbound
ProtectHome=yes
# A share of this machine, so larger PCs and cloud plans can run larger games.
MemoryMax=85%
OOMPolicy=continue
LimitFSIZE=34359738368
UMask=0077

[Install]
WantedBy=multi-user.target
UNIT
binary=/usr/local/bin/playbound-agent
python3 -c 'import ast, pathlib; ast.parse(pathlib.Path("/usr/local/bin/playbound-agent.new").read_text())'
if test -f "$binary"; then cp "$binary" "$binary.previous"; fi
chmod 0755 "$binary.new"
mv "$binary.new" "$binary"
systemctl daemon-reload
systemctl enable playbound-local.service
systemctl reset-failed playbound-local.service || true
if systemctl restart playbound-local.service; then
  for n in {1..30}; do
    if test -S /run/playbound-local/control && echo '{"action":"status"}' | runuser -u pbhost -- "$binary" | grep -q '"rooms"'; then
      exit 0
    fi
    sleep .3
  done
fi
if test -e "$binary.previous"; then
  mv "$binary.previous" "$binary"
  systemctl reset-failed playbound-local.service || true
  systemctl restart playbound-local.service
fi
echo "Agent failed verification. Check the service before retrying." >&2
exit 1

)
id pbconnector >/dev/null 2>&1 || useradd --system --home-dir /var/lib/playbound-connector --shell /usr/sbin/nologin pbconnector
install -d -o pbconnector -g pbconnector -m 0700 /var/lib/playbound-connector
cat >/usr/local/bin/playbound-connector <<'PB_CONNECTOR'
#!/usr/bin/python3
"""Outbound-only OpenArena pilot transport. Never runs commands from a shell."""
import http.client
import json
GAMES = json.loads('''{"openarena":{"title":"OpenArena","port":27960,"maps":["oa_dm1","oa_dm2","oa_dm3","oa_dm4","oa_dm5","oa_dm6","oa_dm7"],"windows":true},"teeworlds":{"title":"Teeworlds","port":8303,"maps":["dm1","dm2","dm3","dm6","dm7","dm8","dm9"],"windows":true},"luanti":{"title":"Luanti","port":30000,"maps":[],"world":true,"mode":"Minetest Game","windows":true},"assaultcube":{"title":"AssaultCube","windows":true,"access":["udp","udp+1"],"port":28763,"maps":[],"mode":"Server rotation","rooms":1,"min":2},"supertuxkart":{"title":"SuperTuxKart","windows":true,"port":2759,"maps":[],"mode":"Race lobby","min":2,"max":8},"mindustry":{"title":"Mindustry","port":6567,"maps":[],"mode":"Survival","world":true,"both":true,"windows":true},"ysoccer":{"title":"YSoccer","port":24500,"maps":[],"mode":"Match lobby","both":true,"lobby":true,"windows":true},"battle-for-wesnoth":{"title":"The Battle for Wesnoth","port":15000,"maps":[],"mode":"Multiplayer lobby","tcp":true,"lobby":true,"windows":true},"openra":{"title":"OpenRA · Red Alert","port":1234,"windows":true,"mod":"ra","tcp":true,"lobby":true,"mode":"Strategy lobby","maps":[]},"openhv":{"title":"OpenHV","port":1255,"windows":true,"mod":"hv","tcp":true,"lobby":true,"mode":"Strategy lobby","maps":[]},"earth-2140-trilogy:opene2140":{"title":"OpenE2140","port":1275,"windows":true,"mod":"e2140","tcp":true,"lobby":true,"mode":"Strategy lobby","maps":[]},"openra:combined-arms":{"title":"OpenRA · Combined Arms","port":1295,"windows":true,"mod":"ca","tcp":true,"lobby":true,"mode":"Strategy lobby","maps":[]},"openra:tiberian-dawn-hd":{"title":"OpenRA · Tiberian Dawn HD","port":1315,"windows":true,"mod":"cnc","tcp":true,"lobby":true,"mode":"Strategy lobby","maps":[]},"openra:ra2":{"title":"OpenRA · Romanov’s Vengeance","port":1335,"windows":true,"mod":"rv","tcp":true,"lobby":true,"mode":"Strategy lobby","maps":[]},"openra:crystallized-nexus":{"title":"OpenRA · Crystallized Nexus","port":1355,"windows":true,"mod":"cn","tcp":true,"lobby":true,"mode":"Strategy lobby","maps":[]},"hedgewars":{"title":"Hedgewars","port":46631,"maps":[],"mode":"Game lobby","tcp":true,"lobby":true,"windows":true},"freeciv":{"title":"Freeciv","port":5556,"maps":[],"mode":"Civilization","tcp":true,"world":true,"min":2,"windows":true},"bzflag":{"title":"BZFlag","port":5155,"maps":[],"mode":"Random free-for-all","both":true,"min":2,"windows":true},"openttd":{"title":"OpenTTD","port":3979,"maps":[],"mode":"Transport network","both":true,"world":true,"windows":true},"teeworlds:ddnet":{"recipe":"ddnet","title":"DDNet","windows":true,"port":28460,"maps":["Tutorial","LearnToPlay","Gold Mine","Sunny Side Up","Tsunami","coverage"]},"battlefield-1943:reborn":{"recipe":"battlefield-1943-reborn","requiresData":true,"windowsPrepared":true,"title":"Battlefield 1943 Reborn","port":18300,"rooms":10,"maps":["wake","guadalcanal","iwo","coral"],"mode":"Classic","min":2,"max":24},"red-eclipse":{"title":"Red Eclipse","windows":true,"access":["udp","udp+1"],"port":28801,"rooms":1,"maps":["rift","auster","cyanide","ennui","fortitude","institute","octavus","trespass"],"mode":"Arena","min":2},"xonotic":{"title":"Xonotic","port":26000,"maps":["stormkeep","afterslime","darkzone","finalrage","glowplant","fuse"],"mode":"Deathmatch","min":2,"windows":true},"flightgear":{"title":"FlightGear","port":5000,"maps":[],"mode":"Multiplayer relay","lobby":true,"windows":true},"factorio":{"title":"Factorio","port":34197,"maps":[],"mode":"Freeplay","world":true},"terraria":{"title":"Terraria","port":7777,"maps":[],"mode":"Classic world","tcp":true,"world":true,"slow":true,"windows":true},"hypersomnia":{"title":"Hypersomnia","port":8412,"maps":["de_cyberaqua","de_silo","fy_minilab"],"mode":"Casual","min":2,"windows":true},"hurry-curry":{"title":"Hurry Curry!","port":27032,"tcp":true,"maps":[],"mode":"Voting lobby","lobby":true,"windows":true},"0ad":{"title":"0 A.D.","port":20595,"maps":["mainland","alpine_lakes"],"min":2,"max":8,"rooms":1,"slow":true,"windows":true},"warzone-2100":{"title":"Warzone 2100","windows":true,"port":2100,"maps":["Sk-Clover","Sk-MizaMaze","Sk-Manhattan"],"tcp":true,"min":2,"max":8},"openspades":{"title":"OpenSpades","windows":true,"port":32887,"maps":["classicgen","random"],"mode":"Capture the flag","min":2},"morrowind":{"title":"Morrowind · TES3MP","windows":true,"port":25565,"maps":[],"world":true,"mode":"Cooperative world"},"veloren":{"title":"Veloren","windows":true,"port":14004,"tcp":true,"rooms":1,"maps":[],"world":true,"mode":"Adventure","slow":true},"unvanquished":{"title":"Unvanquished","windows":true,"port":27976,"min":2,"maps":["plat23","parpax","chasm"],"slow":true},"sonic-robo-blast-2-kart":{"title":"Sonic Robo Blast 2 Kart","windows":true,"port":5029,"slow":true,"maps":["MAP01","MAP02","MAP03"],"min":2,"mode":"Race"},"space-station-14":{"title":"Space Station 14","windows":true,"port":1212,"maps":[],"both":true,"world":true,"slow":true,"mode":"Station rounds"},"rimworld:rimworld-together":{"recipe":"rimworld-together","title":"RimWorld Together","windows":true,"port":25590,"maps":[],"world":true,"tcp":true,"mode":"Shared planet"},"rollercoaster-tycoon:openrct2":{"recipe":"openrct2","title":"OpenRCT2","port":11753,"maps":[],"world":true,"tcp":true,"mode":"Shared park","windows":true},"valheim":{"title":"Valheim","port":32456,"rooms":1,"maps":[],"mode":"Dedicated world","access":["udp","udp+1"],"world":true,"slow":true,"max":10,"fixed":true,"windowsPrepared":true,"ownerFolder":"Valheim dedicated server","ownerSource":"steam","steam":{"app":896660,"exe":"valheim_server.x86_64","memoryGB":4,"diskGB":5,"password":true}},"palworld":{"title":"Palworld","port":33010,"rooms":1,"maps":[],"mode":"Dedicated world","access":["udp","udp+2"],"world":true,"slow":true,"windowsPrepared":true,"ownerFolder":"PalServer","ownerSource":"steam","windowsMax":8,"steam":{"app":2394010,"exe":"Pal/Binaries/Linux/PalServer-Linux-Shipping","memoryGB":8,"diskGB":25}},"rust":{"title":"Rust","port":32950,"rooms":1,"maps":[],"mode":"Survival map","access":["udp","udp+1"],"world":true,"slow":true,"windowsPrepared":true,"ownerFolder":"RustDedicated","ownerSource":"steam","windowsMax":12,"steam":{"app":258550,"exe":"RustDedicated","memoryGB":6,"diskGB":20}},"project-zomboid":{"title":"Project Zomboid","port":32801,"rooms":1,"maps":[],"mode":"Dedicated world","access":["udp","udp+1"],"world":true,"slow":true,"windowsPrepared":true,"ownerFolder":"Project Zomboid Dedicated Server","ownerSource":"steam","windowsMax":8,"steam":{"app":380870,"exe":"jre64/bin/java","memoryGB":4,"diskGB":10}},"7-days-to-die":{"title":"7 Days to Die","port":32500,"rooms":1,"maps":[],"mode":"Navezgane","access":["tcp","udp","udp+1","udp+2","udp+3"],"world":true,"slow":true,"max":8,"both":true,"windowsPrepared":true,"ownerFolder":"7 Days to Die Dedicated Server","ownerSource":"steam","steam":{"app":294420,"exe":"7DaysToDieServer.x86_64","memoryGB":6,"diskGB":25}},"satisfactory":{"title":"Satisfactory","port":32777,"rooms":1,"maps":[],"mode":"Dedicated world","access":["tcp","udp","tcp+1"],"world":true,"slow":true,"both":true,"max":8,"windowsPrepared":true,"ownerFolder":"SatisfactoryDedicatedServer","ownerSource":"steam","steam":{"app":1690800,"exe":"Engine/Binaries/Linux/FactoryServer-Linux-Shipping","memoryGB":8,"diskGB":15,"adminPassword":true}},"team-fortress-2":{"title":"Team Fortress 2","port":27015,"rooms":1,"maps":["ctf_2fort","cp_dustbowl","cp_badlands","pl_badwater","pl_upward","koth_harvest_final"],"mode":"Casual match","access":["udp"],"slow":true,"min":2,"windowsPrepared":true,"ownerFolder":"Team Fortress 2 Dedicated Server","ownerSource":"steam-lan","windowsMax":16,"steam":{"app":232250,"exe":"srcds_linux64","memoryGB":2,"diskGB":20}},"counter-strike-source":{"title":"Counter-Strike: Source","port":27060,"rooms":1,"maps":["de_dust2","de_dust","de_inferno","de_nuke","de_train","cs_office","cs_italy"],"mode":"Casual match","access":["udp"],"slow":true,"min":2,"windowsPrepared":true,"ownerFolder":"Counter-Strike Source Dedicated Server","ownerSource":"steam-lan","windowsMax":16,"steam":{"app":232330,"exe":"srcds_linux","memoryGB":2,"diskGB":8,"needs":"/usr/lib/i386-linux-gnu/libtinfo.so.5"}},"core-keeper":{"title":"Core Keeper","port":1306,"rooms":1,"maps":[],"mode":"Dedicated world","access":["udp","udp+1"],"world":true,"slow":true,"max":8,"windowsPrepared":true,"ownerFolder":"Core Keeper Dedicated Server","ownerSource":"steam","steam":{"app":1963720,"exe":"CoreKeeperServer","memoryGB":4,"diskGB":4,"password":true,"needs":"/usr/bin/Xvfb"}},"necesse":{"title":"Necesse","port":14160,"rooms":1,"maps":[],"mode":"Dedicated world","access":["udp"],"world":true,"slow":true,"windowsPrepared":true,"ownerFolder":"Necesse Dedicated Server","ownerSource":"steam","windowsMax":8,"steam":{"app":1169370,"exe":"jre/bin/java","memoryGB":2,"diskGB":2}},"ark-survival-evolved":{"title":"ARK: Survival Evolved","port":32970,"rooms":1,"maps":[],"mode":"The Island","access":["udp","udp+1","udp+2"],"world":true,"slow":true,"max":8,"windowsPrepared":true,"ownerFolder":"ARK Survival Evolved Dedicated Server","ownerSource":"steam","steam":{"app":376030,"exe":"ShooterGame/Binaries/Linux/ShooterGameServer","memoryGB":8,"diskGB":30,"password":true}},"barotrauma":{"title":"Barotrauma","port":27220,"rooms":1,"maps":[],"mode":"Submarine crew","access":["udp","udp+1"],"world":true,"slow":true,"windowsPrepared":true,"ownerFolder":"Barotrauma Dedicated Server","ownerSource":"steam","windowsMax":16,"steam":{"app":1026340,"exe":"DedicatedServer","memoryGB":2,"diskGB":4}},"team-fortress-2:tf2-classified":{"recipe":"tf2-classified","title":"Team Fortress 2 Classified","port":28470,"rooms":1,"maps":["ctf_2fort","cp_dustbowl","cp_badlands","pl_badwater","pl_upward","koth_harvest_final","arena_granary","dom_oilcanyon"],"mode":"Casual match","access":["udp"],"slow":true,"min":2,"windowsPrepared":true,"ownerFolder":"TF2 Classified Dedicated Server","ownerSource":"steam-lan","windowsMax":16,"steam":{"app":3557020,"exe":"srcds_linux64","memoryGB":2,"diskGB":10,"base":"team-fortress-2"}},"fistful-of-frags":{"title":"Fistful of Frags","port":27650,"rooms":1,"maps":["fof_depot","fof_fistful","fof_cripplecreek","fof_desperados","fof_robertlee","fof_sweetwater","fof_winterlong"],"mode":"Shootout","access":["udp"],"slow":true,"min":2,"windowsPrepared":true,"ownerFolder":"Fistful of Frags Dedicated Server","ownerSource":"steam-lan","windowsMax":16,"steam":{"app":295230,"exe":"srcds_linux64","memoryGB":2,"diskGB":8}},"no-more-room-in-hell":{"title":"No More Room in Hell","port":27660,"rooms":1,"maps":["nmo_broadway","nmo_cabin","nmo_asylum","nmo_chinatown","nmo_lakeside","nms_arpley","nms_drugstore","nms_northway"],"mode":"Survival","access":["udp"],"slow":true,"min":2,"max":8,"windowsPrepared":true,"ownerFolder":"No More Room in Hell Dedicated Server","ownerSource":"steam-lan","steam":{"app":317670,"exe":"srcds_linux","memoryGB":2,"diskGB":12,"needs":"/usr/lib/i386-linux-gnu/libtinfo.so.5"}},"enshrouded":{"title":"Enshrouded","port":33130,"rooms":1,"maps":[],"mode":"Dedicated world","access":["udp"],"world":true,"slow":true,"windowsPrepared":true,"ownerFolder":"EnshroudedServer","ownerSource":"steam","windowsMax":8,"steam":{"app":2278520,"exe":"enshrouded_server.exe","memoryGB":8,"diskGB":10,"password":true,"wine":true,"needs":"/usr/lib/i386-linux-gnu/wine/i386-unix/ntdll.so"}},"ark-survival-ascended":{"title":"ARK: Survival Ascended","port":33100,"rooms":1,"maps":[],"mode":"The Island","access":["udp","udp+1"],"world":true,"slow":true,"steam":{"app":2430930,"exe":"ShooterGame/Binaries/Win64/ArkAscendedServer.exe","memoryGB":16,"diskGB":20,"password":true,"wine":true,"needs":"/usr/lib/i386-linux-gnu/wine/i386-unix/ntdll.so"}},"alien-swarm:alien-swarm-reactive-drop":{"recipe":"alien-swarm-reactive-drop","title":"Alien Swarm: Reactive Drop","port":28480,"rooms":1,"maps":["lobby","asi-jac1-landingbay_01","asi-jac2-deima","asi-jac3-rydberg","asi-jac4-residential","asi-jac6-sewerjunction","asi-jac7-timorstation","dm_desert"],"mode":"Co-op campaign","access":["udp"],"slow":true,"min":2,"max":8,"windowsPrepared":true,"ownerFolder":"Alien Swarm Reactive Drop","ownerSource":"steam-lan","steam":{"app":582400,"exe":"srcds_console.exe","memoryGB":2,"diskGB":12,"wine":true,"needs":"/usr/lib/i386-linux-gnu/wine/i386-unix/ntdll.so"}},"renegade-x":{"title":"Renegade X","port":28500,"rooms":1,"maps":["CNC-Canyon","CNC-Field","CNC-Islands","CNC-Walls","CNC-Mesa","CNC-Under","CNC-Volcano","CNC-Whiteout"],"mode":"Command & Conquer","access":["udp"],"slow":true,"min":2,"windowsPrepared":true,"ownerFolder":"Renegade X","ownerSource":"renx","windowsMax":8,"steam":{"totem":"release","exe":"Binaries/Win64/UDK.exe","memoryGB":8,"diskGB":22,"wine":true,"needs":"/usr/lib/i386-linux-gnu/wine/i386-unix/ntdll.so"}},"firestorm":{"title":"Firestorm","port":28520,"rooms":1,"maps":["CQ-Rift","CQ-Fissure","CQ-Pharaoh","CQ-Phoenix","CQ-ScrinSite","CQ-Snofall","CQ-StormPoint","CQ-Wasteland","CQ-FiringRange"],"mode":"Conquest","access":["udp"],"slow":true,"min":2,"steam":{"totem":"tsserver","exe":"Binaries/Win64/UDK.exe","memoryGB":4,"diskGB":6,"wine":true,"needs":"/usr/lib/i386-linux-gnu/wine/i386-unix/ntdll.so"}},"counter-strike-2":{"title":"Counter-Strike 2","port":27030,"rooms":1,"maps":["de_dust2","de_mirage","de_inferno","de_nuke","de_ancient","de_anubis","de_overpass","de_vertigo","de_train","cs_office","cs_italy"],"mode":"Casual match","access":["udp"],"slow":true,"min":2,"steam":{"app":730,"exe":"game/bin/linuxsteamrt64/cs2","memoryGB":4,"diskGB":75,"key":{"name":"Steam game server token","url":"https://steamcommunity.com/dev/managegameservers","link":"Open Steam’s game server page","steps":["Open Steam’s game server page and sign in. Your Steam account needs a verified phone number and at least one purchase, and it must own Counter-Strike 2.","Under “Create a new game server account”, enter 730 as the App ID. For the memo, type anything that helps you recognize it, such as PlayBound.","Select Create, then copy the Login Token that appears in the list.","Paste the token below. Use it for this server only."],"fields":[{"label":"Login Token","pattern":"[0-9a-fA-F]{32}","max":32}]}}},"unturned":{"title":"Unturned","port":27075,"rooms":1,"maps":["PEI","Washington","Yukon","Russia","Germany"],"mode":"Survival","access":["udp","udp+1","udp+2"],"world":true,"slow":true,"windowsPrepared":true,"ownerFolder":"U3DS","ownerSource":"steam-lan","windowsMax":16,"steam":{"app":1110390,"exe":"Unturned_Headless.x86_64","memoryGB":2,"diskGB":4,"key":{"name":"Steam game server token","url":"https://steamcommunity.com/dev/managegameservers","link":"Open Steam’s game server page","steps":["Open Steam’s game server page and sign in. Your Steam account needs a verified phone number and at least one purchase, and it must own Unturned.","Under “Create a new game server account”, enter 304930 as the App ID. For the memo, type anything that helps you recognize it, such as PlayBound.","Select Create, then copy the Login Token that appears in the list.","Paste the token below. Use it for this server only."],"fields":[{"label":"Login Token","pattern":"[0-9a-fA-F]{32}","max":32}]}}},"dont-starve-together":{"title":"Don’t Starve Together","port":11020,"windowsPort":10999,"rooms":1,"maps":[],"mode":"Survival world","access":["udp","udp+1","udp+2"],"world":true,"slow":true,"max":8,"windowsPrepared":true,"ownerFolder":"Don't Starve Together Dedicated Server","ownerSource":"steam-lan","windowsMax":6,"steam":{"app":343050,"exe":"bin64/dontstarve_dedicated_server_nullrenderer_x64","memoryGB":2,"diskGB":6,"key":{"name":"Klei server token","url":"https://accounts.klei.com/account/game/servers?game=DontStarveTogether","link":"Open Klei’s game server page","steps":["Open Klei’s game server page and sign in with the Klei account you use for Don’t Starve Together.","Under “Add New Server”, enter any Cluster Name, such as PlayBound, and select Add New Server.","Copy the Server Token that appears in the list. It is long, so copy all of it.","Paste the token below. Use it for this server only."],"fields":[{"label":"Server Token","pattern":"[!-~]{20,170}","max":170}]}}},"unfortunate-spacemen":{"title":"Unfortunate Spacemen","port":28490,"rooms":1,"maps":[],"mode":"Game lobby","access":["udp+1"],"slow":true,"min":2,"windowsPrepared":true,"ownerFolder":"Unfortunate Spacemen Dedicated Server","ownerSource":"steam-lan","windowsMax":16,"steam":{"app":824240,"exe":"UnfortunateSpacemen/Binaries/Win64/UnfortunateSpacemenServer.exe","memoryGB":4,"diskGB":12,"wine":true,"needs":"/usr/lib/i386-linux-gnu/wine/i386-unix/ntdll.so","key":{"name":"Steam game server token","url":"https://steamcommunity.com/dev/managegameservers","link":"Open Steam’s game server page","steps":["Open Steam’s game server page and sign in. Your Steam account needs a verified phone number and at least one purchase, and it must own Unfortunate Spacemen.","Under “Create a new game server account”, enter 408900 as the App ID. For the memo, type anything that helps you recognize it, such as PlayBound.","Select Create, then copy the Login Token that appears in the list.","Paste the token below. Use it for this server only."],"fields":[{"label":"Login Token","pattern":"[0-9a-fA-F]{32}","max":32}]}}},"aneurism-iv":{"title":"ANEURISM IV","port":27016,"rooms":1,"maps":["aneurismiv","misery"],"mode":"Persistent world","access":[],"world":true,"slow":true,"steam":{"app":2832030,"exe":"aniv_server.x86_64","memoryGB":8,"diskGB":4,"key":{"name":"SteamID and game server token","url":"https://steamcommunity.com/dev/managegameservers","link":"Open Steam’s game server page","steps":["In Steam, select your name in the top right, then Account details. Copy the 17-digit Steam ID under your account name. This makes you the server’s owner.","Open Steam’s game server page and sign in. Your Steam account needs a verified phone number and at least one purchase, and it must own ANEURISM IV.","Under “Create a new game server account”, enter 2773280 as the App ID. For the memo, type anything that helps you recognize it, such as PlayBound.","Select Create, then copy the Login Token that appears in the list.","Paste the Steam ID and token below. Use the token for this server only."],"fields":[{"label":"Steam ID (17 digits)","pattern":"76561[0-9]{12}","max":17,"show":true},{"label":"Login Token","pattern":"[0-9a-fA-F]{32}","max":32}]}}},"bombsquad":{"title":"BombSquad","recipe":"bombsquad","access":["udp"],"port":43210,"span":1,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"ubuntuBundle":true,"windows":true,"windowsMaps":[],"min":2,"max":8},"wolfenstein-enemy-territory":{"title":"Wolfenstein: Enemy Territory","recipe":"wolfenstein-enemy-territory","access":["udp"],"port":27950,"span":1,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"ubuntuBundle":true,"windows":true,"windowsMaps":["oasis","battery","goldrush","radar","railgun"],"min":2,"max":16},"freedoom:zandronum":{"title":"Freedoom · Zandronum","recipe":"freedoom","access":["udp"],"port":10666,"span":1,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"ubuntuBundle":true,"windows":true,"windowsMaps":["map01","map02","map03","map04","map05","map06"],"min":2,"max":16},"quake-ii-enhanced:original":{"title":"Quake II · Original","recipe":"quake-ii-original","access":["udp"],"port":27986,"span":1,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"ubuntuBundle":true,"requiresData":true,"max":16,"windowsPrepared":true,"ownerFolder":"Quake II","ownerSource":"gog"}}''')
import os
from pathlib import Path
import re
import secrets
import socket
import shutil
import sys
import time
import uuid

FORGE = json.loads('''{"arma-cold-war-assault-remastered":{"title":"Arma: Cold War Assault Remastered","recipe":"arma-cold-war-assault-remastered","access":["udp"],"port":1985,"span":1,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"windowsPrepared":true,"ownerFolder":"Remastered","max":16,"ownerSource":"gog"},"deus-ex-goty-edition:hx-coop":{"title":"Deus Ex · HX Co-op","recipe":"deus-ex-goty-edition","access":["udp","udp+1"],"port":7790,"span":3,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"windowsPrepared":true,"ownerFolder":"Deus Ex","max":8,"ownerSource":"hx"},"medal-of-honor-allied-assault":{"title":"Medal of Honor: Allied Assault","recipe":"medal-of-honor-allied-assault","access":["udp"],"port":12203,"span":1,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"windowsPrepared":true,"ownerFolder":"OpenMoHAA","max":16,"ownerSource":"mohaa"},"star-wars-jedi-knight-ii":{"title":"Star Wars Jedi Knight II: Jedi Outcast","recipe":"star-wars-jedi-knight-ii","access":["udp"],"port":28070,"span":1,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"windowsPrepared":true,"ownerFolder":"GameData","max":16,"ownerSource":"gog"},"triplea":{"title":"TripleA","recipe":"triplea","access":["tcp"],"port":3303,"span":1,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"windowsPrepared":true,"ownerFolder":"TripleA game-headless","max":16,"ownerSource":"triplea","tcp":true},"bombsquad":{"title":"BombSquad","recipe":"bombsquad","access":["udp"],"port":43210,"span":1,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"ubuntuBundle":true,"windows":true,"windowsMaps":[],"min":2,"max":8},"wolfenstein-enemy-territory":{"title":"Wolfenstein: Enemy Territory","recipe":"wolfenstein-enemy-territory","access":["udp"],"port":27950,"span":1,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"ubuntuBundle":true,"windows":true,"windowsMaps":["oasis","battery","goldrush","radar","railgun"],"min":2,"max":16},"freedoom:zandronum":{"title":"Freedoom · Zandronum","recipe":"freedoom","access":["udp"],"port":10666,"span":1,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"ubuntuBundle":true,"windows":true,"windowsMaps":["map01","map02","map03","map04","map05","map06"],"min":2,"max":16},"re-volt-rvgl:rvgl-online":{"title":"Re-Volt · RVGL Online","recipe":"re-volt-rvgl","access":["udp"],"port":2310,"span":1,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"windowsPrepared":true,"ownerFolder":"RVGL","max":16,"ownerSource":"rvgl"},"quake-ii-enhanced:original":{"title":"Quake II · Original","recipe":"quake-ii-original","access":["udp"],"port":27986,"span":1,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"ubuntuBundle":true,"requiresData":true,"max":16,"windowsPrepared":true,"ownerFolder":"Quake II","ownerSource":"gog"},"soldier-of-fortune-platinum-edition":{"title":"Soldier of Fortune Platinum","recipe":"soldier-of-fortune-platinum-edition","access":["udp","udp+1"],"port":28910,"span":2,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"windowsPrepared":true,"ownerFolder":"Soldier of Fortune","max":16,"ownerSource":"gog"},"team-fortress-2:open-fortress":{"title":"Open Fortress","recipe":"open-fortress","access":["udp"],"port":27150,"span":1,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true},"battlefield-1942-anthology":{"title":"Battlefield 1942","recipe":"battlefield-1942-anthology","access":["udp"],"port":14567,"span":1,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"windowsPrepared":true,"ownerFolder":"Battlefield 1942 Server","max":16,"ownerSource":"bf42"},"goldeneye-source":{"title":"GoldenEye: Source","recipe":"goldeneye-source","access":["udp"],"port":27120,"span":1,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"windowsPrepared":true,"ownerFolder":"Source 2007 Dedicated Server","max":16,"ownerSource":"ges"},"vintage-story":{"title":"Vintage Story","recipe":"vintage-story","access":["tcp","udp"],"port":42420,"span":1,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"windowsPrepared":true,"ownerFolder":"Vintage Story Windows server","max":16,"ownerSource":"vintage","both":true},"trackmania":{"title":"Trackmania","recipe":"trackmania","access":["udp","tcp"],"port":23520,"span":2,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"windowsPrepared":true,"ownerFolder":"TrackmaniaServer","max":16,"ownerSource":"trackmania","both":true},"unreal-tournament":{"title":"Unreal Tournament","recipe":"unreal-tournament","access":["udp","udp+1"],"port":27770,"span":2,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"windowsPrepared":true,"ownerFolder":"Unreal Tournament","max":16,"ownerSource":"oldunreal"},"arma-3":{"title":"Arma 3","recipe":"arma-3","access":["udp","udp+1","udp+2","udp+3","udp+4"],"port":2402,"span":6,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true}}''')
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
        return json.loads(client.makefile().read(65536))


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
    if key == 'bombsquad' and not os.access(root/'python/bin/python3.14', os.X_OK):
        return False
    files = {
        'wolfenstein-enemy-territory': ('etlded.x86_64', 'legacy/qagame.mp.x86_64.so',
                                       'etmain/pak0.pk3', 'etmain/pak1.pk3', 'etmain/pak2.pk3'),
        'quake-ii-enhanced:original': ('q2ded', 'baseq2/game.so', 'baseq2/pak0.pak', 'baseq2/pak1.pak', 'baseq2/pak2.pak'),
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
    info = dict(system="ubuntu", cores=os.cpu_count() or 1, rosterV1=True, settingsV1=True, games=games, rooms=10,
                free=disk.free, diskTotal=disk.total)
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
    if op not in ('status', 'start', 'restart', 'stop', 'map', 'configure', 'backup', 'restore', 'kick', 'key'):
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
    extra = {key: data[key] for key in ('backup', 'limit', 'savedMap', 'roster', 'worldReady', 'key') if key in data}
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

PB_CONNECTOR
chmod 0755 /usr/local/bin/playbound-connector
install -d /etc/systemd/system/playbound-local.service.d
cat >/etc/systemd/system/playbound-local.service.d/connector.conf <<'PB_GROUP'
[Service]
RuntimeDirectoryMode=0750
UMask=0007
PB_GROUP
cat >/etc/systemd/system/playbound-connector.service <<'PB_UNIT'
[Unit]
Description=PlayBound private testing connector
After=network-online.target playbound-local.service
Wants=network-online.target playbound-local.service
[Service]
User=pbconnector
SupplementaryGroups=pbhost
ExecStart=/usr/local/bin/playbound-connector cloud
Restart=on-failure
RestartSec=10
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
ReadWritePaths=/var/lib/playbound-connector
[Install]
WantedBy=multi-user.target
PB_UNIT
systemctl daemon-reload
systemctl restart playbound-local.service

