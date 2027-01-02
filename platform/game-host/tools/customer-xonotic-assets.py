"""Retain a root-owned, reviewed immutable asset directory for namespace bind."""
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import tempfile

OPENRA_BINARIES = {'openra':'OpenRA.Server','openhv':'OpenHV.Server','combined-arms':'OpenRA.Server','earth-2140-trilogy':'OpenE2140','romanovs-vengeance':'OpenRA.Server','tiberian-dawn-hd':'OpenRA.Server','crystallized-nexus':'OpenRA.Server'}

SOURCE_EMPTY_DIRS = {'counter-strike-source':('cstrike/cfg','cstrike/logs'), 'team-fortress-2': ('tf/cfg','tf/logs'), 'counter-strike-2': ('game/csgo/cfg','game/csgo/logs')}
ROOT = Path('/usr/local/libexec/playbound-isolated-xonotic-data-086')
CACHE_ROOT = Path('/var/lib/playbound-customer-runtime/asset-verification-cache')
ROOM_PINS = {
    "cube-2-sauerbraten": "e0645b5a14603ffc8557e51a191a4196077a1381adc9b260ff1c5fdc64d05adf",
    "srb2": "1d75fdc90325c2d2561d55972eb776311deb321237afadf10e5b412f3c35fbbb",
    "dr-robotniks-ring-racers": "1de2d4c96e054af14a2f322f90c853377d26ac553df929d82459fa27d36634a8",
    "nazi-zombies-portable": "138b75caedb5cc6e300f3320edc42eb8bc3631039e549d72026c69d50b568c79",
    "cs2d": "0a1ccca24af442995be024551be0ff9f45c1d826d30cbbe9ae9503174ba731dd",
    "soldat": "fc6bd8eaa6630111b483c46a98f630173782a947c69ac12c23b3761b69a91ca9",
    "pirates-vikings-and-knights-ii": "e1533bad4a7cd29319547c643abf19c12c35ad06918ffe1cc34b1fa82e2e801c",
    "pre-fortress-2": "82db8e04c2d1d92f8af5ad48df1138932ce1c31165f3eefb621f62450a748695",
    "dystopia": "c8e8ab2990b1041a3472969d1d7496a8bce131357ca81ba9baa0f9f397d3a2f6",
    "renegade-x": "abf3110e40e05dd72022e96f465f232502d26041742b157fd6e9d962b461b95b",
    "firestorm": "58e415c2c0215fe1264bbe522a65c2af59bd343c228d38272437e7d2cd7e9a2e",
    "unfortunate-spacemen": "a9dc6c7fbb8061b27f7d6faa0be0ef2849d3cdc33dece18bbd19cfa6cbf6593b",
    "alien-swarm-reactive-drop": "86b67430e49d44958c2dffafd323357c77e28079cef7acc68f5cbece1e71e960",
    "tf2-classified": "e37f14cfcb709352f84f0c4f4f782afc9ea615c42324c2e8c6b4b0fcb570cf53",
    "ddnet": "797456a3432b8eb3f780985d3fc4c1c027b55a4c1f1fb33d4f1668eac570922c",
    "openrct2": "e989ab767bb6d1b241f3e7b85d646b75b50c573aa545d562b52bcca10a659c0e",
    "palworld": "7dc64c0aea4217f5c520267be03f626d44f20eb08d3b229b2d16795e19b2f449",
    "arma-3": "2a0397af2d343badf97940a2b1ba11ef8dcd53bfb76692b1ce58bf832d18b7ae",
    "rust": "29f7240054fa48913a810ba0e11d8ab44a4bc016dd7284d859df50218e0356a9",
    "satisfactory": "9c055c951908fd00e47532fdd134c497a6c540633313047c4d00c61cf5bea85e",
    "project-zomboid": "d9efe6cb585a5c93a36d6f20465a8fa9815334dd06dbc8899f28a60d8f716dd7",
    "enshrouded": "28cc8c480d92dc880cd29191373836a972e9ee6949c419ec780a440f8286d9cc",
    "7-days-to-die": "d152b157e0b308dea0ce216cfed0e9953bfcf6486f61422f8233c3f30da77c65",
    "ark-survival-evolved": "1fde9da070b3089d2e246c11755311634a597d3f512e5b59c5c16468b494469e",
    "ark-survival-ascended": "1bceffda3dae3cc67d56135fdd8c19fd8d35f033fe817641b8af0b0126182e85",
    "valheim": "eead0ee388c6f7b29f49bffae7817c8cf506163a96a30ce4696aef7d2a832d36",
    "sonic-robo-blast-2-kart": "f5909527090687d8498e21a7f4b58af898c304b0ec211b034cd9344d5e0099eb",
    "openspades": "da1d526035480d0c8681dd62fc25b56e63df15300d7ffec0c478a51f3e76a5d8",
    "unreal-tournament": "5f6c2c7c8f9da40a3a7eb9aeaf862c68458320844f59c6be9ad69e143630ae1c",
    "fistful-of-frags": "6bc4d0b2a583f53e6cd253f61077b8ba2240f1354d15a461fa78330998d70541",
    "no-more-room-in-hell": "18479753bf1fc2467d710058178ea09323c3390b5bf9ced9342f6f114d5bf43f"
}
CACHED_FAMILIES = frozenset((*ROOM_PINS,'counter-strike-2','red-eclipse', 'open-fortress', 'team-fortress-2', 'goldeneye-source', 'arma-cold-war-assault-remastered'))


def asset_stamp(info):
    return [info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns,
            info.st_ctime_ns, info.st_mode, info.st_uid, info.st_nlink]


def secure_cache_directory(directory):
    try:
        directory.mkdir(mode=0o700)
    except FileExistsError:
        pass
    info = directory.lstat()
    if not stat.S_ISDIR(info.st_mode) or info.st_uid != 0 or stat.S_IMODE(info.st_mode) != 0o700:
        raise ValueError('Untrusted asset verification cache directory')


def read_asset_cache(directory, game, root, profile_digest):
    try:
        secure_cache_directory(directory)
        file = directory / (game + '.json')
        descriptor = os.open(file, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
        try:
            info = os.fstat(descriptor)
            if not stat.S_ISREG(info.st_mode) or info.st_uid != 0 or info.st_nlink != 1 or stat.S_IMODE(info.st_mode) != 0o600 or info.st_size > (64 if game == 'ark-survival-evolved' else 16) * 1024 * 1024:
                return None
            with os.fdopen(descriptor, 'rb', closefd=False) as stream:
                value = json.load(stream)
        finally:
            os.close(descriptor)
        if value.get('game') == game and value.get('root') == str(root) and value.get('profileDigest') == profile_digest and isinstance(value.get('files'), dict):
            return value['files']
    except (FileNotFoundError, OSError, ValueError, TypeError, json.JSONDecodeError):
        pass
    return None


def write_asset_cache(directory, game, root, profile_digest, files):
    try:
        secure_cache_directory(directory)
        descriptor, temporary = tempfile.mkstemp(prefix='.pb-asset-', dir=directory)
        try:
            with os.fdopen(descriptor, 'w') as stream:
                json.dump({'game': game, 'root': str(root), 'profileDigest': profile_digest, 'files': files}, stream, separators=(',', ':'))
                stream.flush()
                os.fsync(stream.fileno())
            os.replace(temporary, directory / (game + '.json'))
            parent = os.open(directory, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
            try:
                os.fsync(parent)
            finally:
                os.close(parent)
        finally:
            if os.path.exists(temporary):
                os.unlink(temporary)
    except OSError:
        # Verification already succeeded. An unavailable cache never weakens it.
        pass


def open_assets(root=None, game='xonotic', cache_root=None):
    fixed_root = root is None
    package = None
    if game in ROOM_PINS:
        from importlib.machinery import SourceFileLoader
        module = Path(__file__).with_name('steam-room-package.py' if __file__.endswith('.py') else 'playbound-steam-room-package')
        package = SourceFileLoader('room_package', str(module)).load_module().PACKAGES.get(game)
    if game not in ROOM_PINS and game not in OPENRA_BINARIES and game not in ('star-wars-jedi-knight-ii','red-eclipse','xonotic','wolfenstein-enemy-territory','medal-of-honor-allied-assault','freeciv','warzone-2100','bombsquad','bombsquad-python','terraria','factorio','unvanquished','rimworld-together','space-station-14','triplea','necesse','veloren','barotrauma','dont-starve-together','morrowind','team-fortress-2','counter-strike-2','trackmania','unturned','counter-strike-source','open-fortress','goldeneye-source','deus-ex-goty-edition','battlefield-1942-anthology','core-keeper','re-volt-rvgl','aneurism-iv','arma-cold-war-assault-remastered'):raise ValueError('Unsupported immutable asset family')
    if root is None and (game in OPENRA_BINARIES or game in ROOM_PINS):
        root=Path('/usr/local/libexec/playbound-isolated-'+game+'-data-v1')
    if root is None:
        root=Path({'xonotic':str(ROOT),
                   'star-wars-jedi-knight-ii':'/usr/local/libexec/playbound-isolated-jk2-data-v1',
                   'red-eclipse':'/usr/local/libexec/playbound-isolated-red-eclipse-data-v200',
                   'wolfenstein-enemy-territory':'/usr/local/libexec/playbound-isolated-etlegacy-data-285',
                   'medal-of-honor-allied-assault':'/usr/local/libexec/playbound-isolated-openmohaa-data-v1',
                   'freeciv':'/usr/local/libexec/playbound-isolated-freeciv-data-v1',
                   'warzone-2100':'/usr/local/libexec/playbound-isolated-warzone-data-v1',
                   'bombsquad':'/usr/local/libexec/playbound-isolated-bombsquad-data-v1',
                   'bombsquad-python':'/usr/local/libexec/playbound-isolated-bombsquad-python-v1',
                   'dont-starve-together':'/usr/local/libexec/playbound-isolated-dst-data-v1',
                   'arma-cold-war-assault-remastered':'/usr/local/libexec/playbound-isolated-cwr-data-305',
                   're-volt-rvgl':'/usr/local/libexec/playbound-isolated-rvgl-data-v1',
                   'aneurism-iv':'/usr/local/libexec/playbound-isolated-aniv-data-v1',
                   'core-keeper':'/usr/local/libexec/playbound-isolated-corekeeper-data-v1',
                   'battlefield-1942-anthology':'/usr/local/libexec/playbound-isolated-battlefield-data-v1',
                   'open-fortress':'/usr/local/libexec/playbound-isolated-openfortress-data-v1',
                   'goldeneye-source':'/usr/local/libexec/playbound-isolated-goldeneye-data-v1',
                   'deus-ex-goty-edition':'/usr/local/libexec/playbound-isolated-deusex-data-v1',
                   'counter-strike-source':'/usr/local/libexec/playbound-isolated-css-data-v1',
                   'team-fortress-2':'/usr/local/libexec/playbound-isolated-tf2-data-v1',
                   'counter-strike-2':'/usr/local/libexec/playbound-isolated-cs2-data-v1',
                   'unturned':'/usr/local/libexec/playbound-isolated-unturned-data-v1',
                   'trackmania':'/usr/local/libexec/playbound-isolated-trackmania-data-v1',
                   'morrowind':'/usr/local/libexec/playbound-isolated-morrowind-data-v1',
                   'barotrauma':'/usr/local/libexec/playbound-isolated-barotrauma-data-v1',
                   'veloren':'/usr/local/libexec/playbound-isolated-veloren-data-v1',
                   'necesse':'/usr/local/libexec/playbound-isolated-necesse-data-v1',
                   'triplea':'/usr/local/libexec/playbound-isolated-triplea-data-v1',
                   'space-station-14':'/usr/local/libexec/playbound-isolated-ss14-data-v1',
                   'rimworld-together':'/usr/local/libexec/playbound-isolated-rimworld-data-v1',
                   'unvanquished':'/usr/local/libexec/playbound-isolated-unvanquished-data-0562',
                   'factorio':'/usr/local/libexec/playbound-isolated-factorio-data-v1',
                   'terraria':'/usr/local/libexec/playbound-isolated-terraria-data-1458'}[game])
    pattern=r'[A-Za-z0-9_-]{1,100}\.pk3' if game=='xonotic' else r'(?:etmain|legacy)/[A-Za-z0-9_.-]{1,100}\.(?:pk3|so)' if game=='wolfenstein-enemy-territory' else r'(?:main/[A-Za-z0-9_.-]{1,100}\.pk3|game\.so)'
    if game=='red-eclipse':pattern=r'(?:data|config)/(?:[A-Za-z0-9_+.,@ ()!&=-]{1,120}/){0,15}[A-Za-z0-9_+.,@ ()!&=-]{1,120}|bin/amd64/libsteam_api\.so|redeclipse_server_linux|version\.txt'
    if game=='freeciv':
        if root is None: raise ValueError('Missing fixed Freeciv asset root')
        pattern=r'(?:lib|share/freeciv)/(?:[A-Za-z0-9_+.,@ -]{1,100}/){0,15}[A-Za-z0-9_+.,@ -]{1,100}'
    if game=='warzone-2100':pattern=r'data/(?:[A-Za-z0-9_+.,@ -]{1,100}/){0,15}[A-Za-z0-9_+.,@ -]{1,100}'
    if game=='bombsquad':pattern=r'(?:bombsquad_server|dist/(?:[A-Za-z0-9_+.,@ -]{1,100}/){0,15}[A-Za-z0-9_+.,@ -]{1,100})'
    if game=='bombsquad-python':pattern=r'lib/(?:libpython3\.14\.so\.1\.0|python3\.14/(?:[A-Za-z0-9_+.,@ -]{1,100}/){0,15}[A-Za-z0-9_+.,@ -]{1,100})'
    if game in OPENRA_BINARIES:pattern=(r'(?:[A-Za-z0-9_+.,@ ()-]{1,100}/){0,15}[A-Za-z0-9_+.,@ ()-]{1,100}' if game=='openra' else re.escape(OPENRA_BINARIES[game]))
    if game=='dont-starve-together':pattern=r'(?:bin64|data|linux64)/(?:[A-Za-z0-9_+.,@ ()-]{1,100}/){0,15}[A-Za-z0-9_+.,@ ()-]{1,100}'
    if game in SOURCE_EMPTY_DIRS:pattern=r'(?:srcds_linux|srcds_linux64|steam_appid\.txt|(?:bin|hl2|linux64|platform|tf|game|cstrike)/(?:[A-Za-z0-9_+.,@ ()-]{1,100}/){0,15}[A-Za-z0-9_+.,@ ()-]{1,100})'
    if game=='unturned':pattern=r"(?:Unturned_Headless\.x86_64|UnityPlayer\.so|steamclient\.so|libsteamwebrtc\.so|steam_appid\.txt|EconInfo\.bin|(?:BattlEye|Bundles|Content|CuratedMapIcons|LoadingScreens|Localization|Maps|Modules|Sandbox|Unturned_Headless_Data|linux64)/(?:[A-Za-z0-9_+.,@ ()!&'-]{1,120}/){0,15}[A-Za-z0-9_+.,@ ()!&'-]{1,120})"
    if game=='arma-cold-war-assault-remastered':pattern=r"(?:PoseidonServer|(?:BIN|DTA|AddOns|Worlds|fonts|MPMissions|mods)/(?:[\w+.,@ ()!#&'=\[\]\u00b4-]{1,120}/){0,15}[\w+.,@ ()!#&'=\[\]\u00b4-]{1,120})"
    if game=='re-volt-rvgl':pattern=r'(?:rvgl\.64|gamecontrollerdb\.txt|(?:cars|cups|gallery|gfx|icons|levels|lib|licenses|models|packs|redbook|shaders|strings|wavs)/(?:[A-Za-z0-9_+.,@ ()-]{1,120}/){0,15}[A-Za-z0-9_+.,@ ()-]{1,120})'
    if game=='aneurism-iv':pattern=r'(?:GameAssembly\.so|UnityPlayer\.so|UnityClrProfiler\.so|libdecor-0\.so\.0|libdecor-cairo\.so|CoreCLR/native/lib[A-Za-z0-9.]+\.so|aniv_server\.x86_64|libsteamwebrtc\.so|steam_appid\.txt|steamclient\.so|(?:aniv_server_Data|linux64)/(?:[A-Za-z0-9_+.,@ ()-]{1,120}/){0,15}[A-Za-z0-9_+.,@ ()-]{1,200})'
    if game=='core-keeper':pattern=r'(?:CoreKeeperServer|UnityPlayer\.so|steamclient\.so|libsteamwebrtc\.so|libdecor-0\.so\.0|libdecor-cairo\.so|(?:CoreKeeperServer_Data|linux64|localization)/(?:[A-Za-z0-9_+.,@ ()-]{1,120}/){0,15}[A-Za-z0-9_+.,@ ()-]{1,120})'
    if game=='battlefield-1942-anthology':pattern=r'(?:bf1942_lnxded\.static|bf1942_lnxded|settings-seed/(?:[A-Za-z0-9_.-]{1,100}/){0,3}[A-Za-z0-9_.-]{1,100}|mods/bf1942/(?!settings/)(?:[A-Za-z0-9_+.,@ ()-]{1,100}/){0,15}[A-Za-z0-9_+.,@ ()-]{1,100})'
    if game=='open-fortress':pattern=r'(?:open_fortress/materials/(?:[A-Za-z0-9_+.,@ ()!&~{-]{1,120}/){0,15}[A-Za-z0-9_+.,@ ()!&~{-]{1,120}|srcds_linux|sdk-build\.json|(?:bin|hl2|platform|open_fortress|defaults)/(?:[A-Za-z0-9_+.,@ ()!&-]{1,120}/){0,15}[A-Za-z0-9_+.,@ ()!&-]{1,120})'
    if game=='goldeneye-source':pattern=r"(?:srcds\.exe|steam\.dll|steamclient\.dll|tier0_s\.dll|vstdlib_s\.dll|sdk-build\.json|(?:bin|hl2|platform|sourcetest|gesource|defaults)/(?:[A-Za-z0-9_+.,@ ()!&~{}#=;'\[\]-]{1,120}/){0,15}[A-Za-z0-9_+.,@ ()!&~{}#=;'\[\]-]{1,120})"
    if game=='deus-ex-goty-edition':pattern=r'(?:installscript\.vdf|(?:GOTY_1|Help|Manual|Maps|Music|Sounds|System|Textures)/(?:[A-Za-z0-9_+.,@ ()!&-]{1,120}/){0,6}[A-Za-z0-9_+.,@ ()!&-]{1,120})'
    if game=='trackmania':pattern=r'(?:TrackmaniaServer|Packs/[A-Za-z0-9_+.-]{1,100}\.(?:pak|Gbx)|UserData/Maps/(?:Campaigns/Training|MatchSettings)/[A-Za-z0-9_ .-]{1,100}|UserData/Config/dedicated_cfg\.default\.txt)'
    if game=='morrowind':pattern=r'(?:tes3mp-server\.x86_64|tes3mp-server-default\.cfg|lib/libboost_[A-Za-z0-9_]+\.so\.1\.67\.0|server/data/requiredDataFiles\.json|(?:resources|server/scripts|server/lib/lua)/(?:[A-Za-z0-9_+.,@ ()-]{1,100}/){0,15}[A-Za-z0-9_+.,@ ()-]{1,100})'
    if game=='barotrauma':pattern=r'(?:DedicatedServer|[A-Za-z0-9_+.-]{1,100}\.(?:dll|so|pdb|exe|dylib|deps\.json|runtimeconfig\.json)|[A-Za-z0-9_+.-]{1,100}_LICENSE|hintmanager\.xml|Facepunch\.Steamworks\.Posix64\.xml|Icon\.ico|changelog\.txt|daedalic_privacypolicy\.txt|(?:Content|linux64)/(?:[A-Za-z0-9_+.,@ ()-]{1,100}/){0,15}[A-Za-z0-9_+.,@ ()-]{1,100})'
    if game=='veloren':pattern=r'(?:veloren-server-cli|assets/(?:[A-Za-z0-9_+.,@ ()-]{1,100}/){0,15}[A-Za-z0-9_+.,@ ()-]{1,100})'
    if game=='necesse':pattern=r'(?:Server\.jar|jre/bin/java|(?:jre/lib|jre/conf|lib|locale|linux64)/(?:[A-Za-z0-9_+.,@ -]{1,100}/){0,15}[A-Za-z0-9_+.,@ -]{1,100})'
    if game=='triplea':pattern=r'(?:games/triplea/bin/game-headless\.jar|jre/temurin-25/(?:bin/java|(?:lib|conf)/(?:[A-Za-z0-9_+.,@ -]{1,100}/){0,15}[A-Za-z0-9_+.,@ -]{1,100}))'
    if game=='space-station-14':pattern=r'(?:Robust\.Server|build\.json|[A-Za-z0-9_+.-]{1,100}\.(?:dll|so|pdb|deps\.json|runtimeconfig\.json)|(?:Resources|runtimes)/(?:[A-Za-z0-9_+.,@ ()-]{1,100}/){0,15}[A-Za-z0-9_+.,@ ()-]{1,100})'
    if game=='rimworld-together':pattern=r'RTServer'
    if game=='unvanquished':pattern=r'(?:daemonded|nacl_loader|nacl_helper_bootstrap|irt_core-amd64\.nexe|pkg/[A-Za-z0-9_.-]{1,100}\.dpk)'
    if game=='factorio':pattern=r'(?:bin/x64/factorio|data/(?:[A-Za-z0-9_+.,@ -]{1,100}/){0,15}[A-Za-z0-9_+.,@ -]{1,100})'
    if game=='terraria':pattern=r'(?:[A-Za-z0-9_+.,@ -]{1,100}/){0,3}[A-Za-z0-9_+.,@ -]{1,100}'
    if game=='star-wars-jedi-knight-ii':pattern=r'(?:linux-amd64/jk2mvded|base/assets(?:[0125]|mv2?)[.]pk3)'
    if game in ROOM_PINS:pattern=r'(?:[^/\x00-\x1f]{1,255}/){0,30}[^/\x00-\x1f]{1,255}'
    parent=os.open('/',os.O_RDONLY|os.O_DIRECTORY)
    try:
        for component in root.parts[1:]:
            child=os.open(component,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW,dir_fd=parent)
            info=os.fstat(child)
            if info.st_uid!=0 or info.st_mode&0o022:
                os.close(child);raise ValueError('Untrusted asset directory')
            os.close(parent);parent=child
        def read_file(name,maximum,cached_stamp=None,cached_digest=None):
            directory=os.dup(parent)
            try:
                parts=name.split('/')
                for part in parts[:-1]:
                    child=os.open(part,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW,dir_fd=directory)
                    info=os.fstat(child)
                    if info.st_uid!=0 or info.st_mode&0o222:
                        os.close(child);raise ValueError('Untrusted immutable asset subdirectory')
                    os.close(directory);directory=child
                descriptor=os.open(parts[-1],os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK,dir_fd=directory)
            finally:os.close(directory)
            with os.fdopen(descriptor,'rb') as source:
                before=os.fstat(source.fileno())
                if not stat.S_ISREG(before.st_mode) or before.st_uid!=0 or before.st_nlink!=1 or before.st_mode&0o7222 or before.st_size>maximum:
                    raise ValueError('Untrusted immutable asset')
                stamp=asset_stamp(before)
                use_cache=cached_digest is not None and cached_stamp==stamp and name!='profile.json'
                digest=None if use_cache else hashlib.sha256();content=bytearray()
                if not use_cache:
                    while True:
                        block=source.read(1024**2)
                        if not block:break
                        digest.update(block)
                        if name=='profile.json':content+=block
                after=os.fstat(source.fileno())
                if (before.st_size,before.st_mtime_ns,before.st_ctime_ns)!=(after.st_size,after.st_mtime_ns,after.st_ctime_ns):raise ValueError('Asset changed')
                return before.st_size,cached_digest if use_cache else digest.hexdigest(),content,stamp
        _,profile_digest,content,_=read_file('profile.json',package[2]*512 if package else 12*1024*1024 if game=='dystopia' else 3*1024*1024 if game=="alien-swarm-reactive-drop" else 1024*1024 if game in ROOM_PINS or game=='red-eclipse' else 4*1024*1024 if game=='arma-cold-war-assault-remastered' else 16*1024*1024 if game=='goldeneye-source' else 64*1024 if game=='deus-ex-goty-edition' else 8*1024*1024 if game=='open-fortress' else 4*1024*1024 if game in ('veloren','dont-starve-together','unturned') else 1024*1024 if game in ('factorio','openra','space-station-14','barotrauma','morrowind','team-fortress-2','counter-strike-2','trackmania','unturned','counter-strike-source','open-fortress','battlefield-1942-anthology','core-keeper','re-volt-rvgl','aneurism-iv') else 512*1024 if game in ('freeciv','warzone-2100','bombsquad','bombsquad-python') else 32768)
        if game=='star-wars-jedi-knight-ii' and profile_digest!='cc0db1eedbeb4d1fb6206f925b691a5697367bee89f69bf07ca9ba8554b902ec':
            raise ValueError('Outcast master differs from the reviewed Rogly publication')
        if game in ROOM_PINS and profile_digest!=ROOM_PINS[game]:
            raise ValueError('Room installation differs from the reviewed Rogly publication')
        rows=json.loads(content)['files']
        cache_directory=Path(cache_root) if cache_root is not None else CACHE_ROOT if fixed_root and game in CACHED_FAMILIES else None
        cached=read_asset_cache(cache_directory,game,root,profile_digest) if cache_directory is not None else None
        new_cache={} if cache_directory is not None else None
        if not isinstance(rows,list) or not 1<=len(rows)<=(package[2] if package else 49152 if game=='dystopia' else 8192 if game=='red-eclipse' else 16384 if game=='arma-cold-war-assault-remastered' else 65536 if game=='goldeneye-source' else 512 if game=='deus-ex-goty-edition' else 32768 if game=='open-fortress' else 16384 if game in ('veloren','dont-starve-together','unturned') else 1024 if game=='aneurism-iv' else 128 if game=='battlefield-1942-anthology' else 64 if game=='trackmania' else 512 if game=='morrowind' else 256 if game in ('triplea','necesse') else 4096 if game in ('space-station-14','barotrauma','team-fortress-2','counter-strike-2','trackmania','unturned','counter-strike-source','open-fortress','battlefield-1942-anthology','core-keeper','re-volt-rvgl','aneurism-iv') else 1 if game=='rimworld-together' else 4096 if game=='openra' else 1 if game in OPENRA_BINARIES else 128 if game=='unvanquished' else 12288 if game=="alien-swarm-reactive-drop" else 4096 if game=='factorio' or game in ROOM_PINS else 2048 if game in ('bombsquad','bombsquad-python') else 1024 if game in ('freeciv','warzone-2100') else 64 if game=='terraria' else 16):raise ValueError('Invalid immutable asset inventory')
        seen={'profile.json'};total=0
        for row in rows:
            name=row.get('path')
            if not isinstance(name,str) or not re.fullmatch(pattern,name) or name in seen or any(part in ('.','..') for part in name.split('/')):raise ValueError('Invalid immutable asset path')
            if game in SOURCE_EMPTY_DIRS and any(part in ('cfg','logs','addons','custom','download','downloads','downloadlists','replays','workshop','steamapps') for part in name.split('/')):raise ValueError('Private Source content cannot enter the public bundle')
            seen.add(name)
            size,digest,_,stamp=read_file(name,(package[3] if package else 1024 if game in SOURCE_EMPTY_DIRS else 6144 if game=="unfortunate-spacemen" else 1024 if game=="tf2-classified" else 768)*1024**2,
                cached.get(name) if cached is not None else None,row.get('sha256') if cached is not None else None);total+=size
            if total>(package[4] if package else 12 if game=="renegade-x" else 24 if game=="tf2-classified" else 8 if game in ROOM_PINS else 2 if game=='red-eclipse' else 8 if game=='arma-cold-war-assault-remastered' else 80 if game=='counter-strike-2' else 20 if game=='team-fortress-2' else 8 if game in ('open-fortress','goldeneye-source') else 4 if game=='counter-strike-source' else 8 if game=='dont-starve-together' else 2)*1024**3 or size!=row.get('bytes') or digest!=row.get('sha256'):raise ValueError('Immutable assets differ from reviewed pins')
            if new_cache is not None:new_cache[name]=stamp
        if package and package[1] not in seen:
            raise ValueError('Missing dedicated executable')
        if game=='core-keeper':
            for name in ('GameInfo.txt','GameID.txt'):
                size,_,_,_=read_file(name,0)
                if size != 0:raise ValueError('Core Keeper output mountpoint is not empty')
                seen.add(name)
        children={}
        for name in seen:
            parts=name.split('/');prefix=''
            for part in parts:
                children.setdefault(prefix,set()).add(part)
                prefix+=part+'/'
        for empty in ({'unturned':('Servers','Servers/PlayBound','Modules','Sandbox'),'battlefield-1942-anthology':('mods/bf1942/settings',)}.get(game) or SOURCE_EMPTY_DIRS.get(game,())):
            parts=empty.split('/');prefix=''
            for part in parts:
                children.setdefault(prefix,set()).add(part);prefix+=part+'/'
            children.setdefault(prefix,set())
        def verify_tree(directory,prefix=''):
            expected=children[prefix]
            if set(os.listdir(directory))!=expected:raise ValueError('Unlisted immutable asset entry')
            for entry in expected:
                nested=prefix+entry+'/'
                if nested not in children:continue
                child=os.open(entry,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW,dir_fd=directory)
                try:verify_tree(child,nested)
                finally:os.close(child)
        verify_tree(parent)
        if new_cache is not None and cached!=new_cache:write_asset_cache(cache_directory,game,root,profile_digest,new_cache)
        result,parent=parent,None
        return result
    finally:
        if parent is not None:os.close(parent)
