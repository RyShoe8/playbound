"""Fixed launch contracts. Bootstrap runs inside the customer namespace, never as root."""
import json
import os
from pathlib import Path
import re
import shutil

SOURCE = {
    'alien-swarm-reactive-drop': ('reactivedrop', 'srcds_console.exe', ["lobby", "asi-jac1-landingbay_01", "asi-jac2-deima", "asi-jac1-landingbay_02", "asi-jac3-rydberg", "asi-jac4-residential", "asi-jac6-sewerjunction", "asi-jac7-timorstation", "dm_deima", "dm_desert", "dm_residential", "dm_testlab", "rd-acc1_infodep", "rd-acc2_powerhood", "rd-acc3_rescenter", "rd-acc4_confacility", "rd-acc5_j5connector", "rd-acc6_labruins", "rd-acc_complex", "rd-area9800lz", "rd-area9800pp1", "rd-area9800pp2", "rd-area9800wl", "rd-bio1operationx5", "rd-bio2invisiblethreat", "rd-bio3biogenlabs", "rd-bonus10_sewrev", "rd-bonus11_synrev", "rd-bonus12_rydrev", "rd-bonus13_deimrev", "rd-bonus14_cargrev", "rd-bonus15_landrev", "rd-bonus_mission1", "rd-bonus_mission2", "rd-bonus_mission3", "rd-bonus_mission4", "rd-bonus_mission5", "rd-bonus_mission6", "rd-bonus_mission7", "rd-ht-marine_academy", "rd-lan1_bridge", "rd-lan2_sewer", "rd-lan3_maintenance", "rd-lan4_vent", "rd-lan5_complex", "rd-nh01_logisticsarea", "rd-nh02_platformxvii", "rd-nh03_groundworklabs", "rd-ocs1storagefacility", "rd-ocs2landingbay7", "rd-ocs3uscmedusa", "rd-par1unexpected_encounter", "rd-par2hostile_places", "rd-par3close_contact", "rd-par4high_tension", "rd-par5crucial_point", "rd-reduction1", "rd-reduction2", "rd-reduction3", "rd-reduction4", "rd-reduction5", "rd-reduction6", "rd-res1forestentrance", "rd-res2research7", "rd-res3miningcamp", "rd-res4mines", "rd-tft1desertoutpost", "rd-tft2abandonedmaintenance", "rd-tft3spaceport", "rd-til1midnightport", "rd-til2roadtodawn", "rd-til3arcticinfiltration", "rd-til4area9800", "rd-til5coldcatwalks", "rd-til6yanaurusmine", "rd-til7factory", "rd-til8comcenter", "rd-til9syntekhospital"]),
    'tf2-classified': ('tf2classified', 'srcds_linux64', ["ctf_2fort", "4koth_frigid", "4arena_flask", "4arena_floodgate", "4dom_hydro", "4dom_krepost", "4plr_sisyphus", "arena_badlands", "arena_granary", "arena_lumberyard", "arena_nucleus", "arena_offblast_final", "arena_ravine", "arena_sawmill", "arena_watchtower", "arena_well", "cp_5gorge", "cp_amaranth", "cp_badlands", "cp_coldfront", "cp_degrootkeep", "cp_dustbowl", "cp_egypt_final", "cp_fastlane", "cp_foundry", "cp_freight_final1", "cp_furnace_rc", "cp_gorge", "cp_granary", "cp_gravelpit", "cp_gullywash", "cp_junction_final", "cp_manor_event", "cp_mountainlab", "cp_powerhouse", "cp_steel", "cp_tidal_v4", "cp_well", "cp_yukon_final", "ctf_doublecross", "ctf_landfall", "ctf_pelican_peak", "ctf_sawmill", "ctf_turbine", "ctf_well", "dom_oilcanyon", "dom_railway", "dom_sawtooth", "koth_badlands", "koth_harvest_event", "koth_harvest_final", "koth_lakeside_final", "koth_nucleus", "koth_sawmill", "koth_viaduct", "pl_badwater", "pl_barnblitz", "pl_frontier_final", "pl_goldrush", "pl_hoodoo_final", "pl_jinn", "pl_thundermountain", "pl_upward", "plr_hightower", "plr_nightfall_final", "plr_pipeline", "tc_hydro", "td_caper", "td_sunnyside", "td_sunnyside_event", "vip_avanti", "vip_badwater", "vip_harbor", "vip_mineside", "vip_trainyard", "vipr_2bridge", "vipr_chopper", "vipr_drizzle", "vipr_drizzle_event"]),
    'fistful-of-frags': ('fof', 'srcds_linux64', ["fof_depot","fof_impact","fof_fistful","fof_cripplecreek","fof_desperados","fof_nest","fof_overtop","fof_revenge","fof_robertlee","fof_sweetwater","fof_winterlong","fof_nest_12","fof_robertlee_12","fof_sawmill_12","fof_sweetwater_12","fof_tortuga_12","fof_tramonto_12"]),
    'no-more-room-in-hell': ('nmrih', 'srcds_linux', ["nmo_broadway","nmo_cabin","nmo_anxiety","nmo_asylum","nmo_boardwalk","nmo_broadway2","nmo_brooklyn","nmo_chinatown","nmo_cleopas","nmo_fema","nmo_junction","nmo_lakeside","nmo_quarantine","nmo_rockpit","nmo_shelter","nmo_shoreline","nmo_suzhou","nmo_toxteth","nmo_toxtethdark","nmo_underground","nmo_zephyr","nms_arpley","nms_camilla","nms_campblood","nms_drugstore","nms_favela","nms_flooded","nms_isolated","nms_laundry","nms_midwest","nms_northway","nms_notld","nms_ransack","nms_silence"]),
}
# Party games with a rented form. Maps match partyMaps.json.
SOURCE.update({
    'pirates-vikings-and-knights-ii': ('pvkii','srcds_linux32',["bt_island", "bt_forgotten", "bt_glacier", "bt_pinegrove", "bt_townsquare", "comp_arena", "comp_cara", "comp_forgotten", "comp_jade", "comp_vlaanderen", "dm_fort", "duel_arena", "duel_beach", "duel_desertruin", "duel_gravedanger", "duel_sacrilege", "duel_solascriptura", "lts_arena", "lts_cathedral", "lts_gravedanger", "lts_town", "te_cara", "te_mine", "te_sandstorm", "te_tortuga", "tw_desertruin", "tw_fort", "tw_frostbite", "tw_temple", "tw_tortuga"]),
    'pre-fortress-2': ('pf2','srcds_linux',["ctf_2fort", "ad_dustbowl", "ad_gravelpit", "arena_bridge", "arena_trainyard", "arena_well", "cp_badlands", "cp_granary", "cp_staredown", "cp_well", "ctf_2fort_event", "ctf_badlands", "ctf_cloister", "ctf_well", "dom_canalzone", "koth_badlands", "koth_crossover", "pf_target", "pl_goldrush", "plr_chariots", "tc_hydro"]),
    'dystopia': ('dystopia','bin/linux32/srcds',["dys_broadcast", "dys_assemble", "dys_coast", "dys_cybernetic", "dys_detonate", "dys_exodus", "dys_fortress", "dys_fortress_classic", "dys_fusion", "dys_injection", "dys_silo", "dys_undermine", "dys_vaccine"]),
})
SOURCE_LIBRARIES = {
    'pirates-vikings-and-knights-ii': ('.','bin','bin/sniper-runtime/usr/lib/i386-linux-gnu','bin/sniper-runtime/usr/lib32',
                                       'bin/steam','bin/scout-runtime/usr/lib/i386-linux-gnu','bin/scout-runtime/usr/lib32'),
    'pre-fortress-2': ('runtime','pf2/bin','.','bin/linux32','bin'),
    'dystopia': ('.','bin/linux32','bin_linux_extra','bin','dystopia/bin','runtime'),
}
# One loaded file under two names. As separate copies the engine would load each
# library twice, so these links are made in the room, not stored in the package.
PF2_LINKS = {**{name+'.so':'bin/'+name+'_srv.so' for name in ('shaderapiempty','libvstdlib','soundemittersystem','libtier0','engine','vphysics',
                'datacache','dedicated','materialsystem','studiorender','replay','scenefilecache')}, 'server_srv.so':'pf2/bin/server.so'}
PARTY_ENGINES = ('soldat','cs2d','cube-2-sauerbraten','srb2','dr-robotniks-ring-racers','nazi-zombies-portable')
UT_MAPS = ('DM-Deck16][','DM-Agony','DM-Codex','DM-Conveyor','DM-Barricade','CTF-Face','CTF-Coret','CTF-Gauntlet','CTF-LavaGiant','CTF-November')
WORLDS = ("rust", "7-days-to-die", "project-zomboid", "satisfactory", "palworld", "ark-survival-evolved", "ark-survival-ascended", "enshrouded")
PASSWORDS = ('valheim',"7-days-to-die", "project-zomboid", "satisfactory", "palworld", "ark-survival-evolved", "ark-survival-ascended", "enshrouded")
DDNET_MAPS = ["Tutorial","LearnToPlay","dm1","Tsunami","coverage","ctf1","ctf2","ctf3","ctf4","ctf5","ctf6","ctf7","dm2","dm6","dm7","dm8","dm9"]
FIRESTORM_MAPS = ["CQ-Rift", "CQ-Fissure", "CQ-Pharaoh", "CQ-Phoenix", "CQ-ScrinSite", "CQ-Snofall", "CQ-StormPoint", "CQ-Wasteland", "CQ-FiringRange"]
LIMITS = {
    'renegade-x': (28500,28506,3,8),
    'firestorm': (28520,28547,3,16),
    'unfortunate-spacemen': (28490,28498,2,16),
    'alien-swarm-reactive-drop': (28480,28489,1,8),
    'tf2-classified': (28470,28479,1,32),
    'ddnet': (28460,28469,1,64),
    'openrct2': (11753,11762,1,16),
    "rust": (32950,32965,3,12),
    "7-days-to-die": (32500,32516,4,8),
    "project-zomboid": (32801,32819,2,8),
    "satisfactory": (32777,32795,2,8),
    "palworld": (33010,33025,3,8),
    "ark-survival-evolved": (32970,32988,3,8),
    "ark-survival-ascended": (33100,33115,3,8),
    "enshrouded": (33130,33144,2,8),
    'valheim': (32456,32483,3,10),
    'sonic-robo-blast-2-kart': (5029,5049,1,16),
    'openspades': (32887,32905,2,32),
    'unreal-tournament': (27770,27788,2,16),
    'fistful-of-frags': (27650,27659,1,20),
    'no-more-room-in-hell': (27660,27669,1,8),
    'pirates-vikings-and-knights-ii': (29130,29139,1,24),
    'pre-fortress-2': (29140,29149,1,24),
    'dystopia': (29110,29119,1,32),
    'soldat': (29180,29189,1,32),
    'cs2d': (29150,29159,1,32),
    'cube-2-sauerbraten': (29250,29268,2,32),
    'srb2': (29270,29279,1,32),
    'dr-robotniks-ring-racers': (29280,29289,1,15),
    'nazi-zombies-portable': (29160,29169,1,4),
}

# Privileged validation is independent of the panel and agent.
RULES = {
  "fistful-of-frags": {
    "loadout": ["standard","weapon_coltnavy","weapon_shotgun","weapon_sharps","weapon_fists"],
    "fof_sv_currentmode": [1, 2],
    "fof_sv_teambalance_allowed": [1, 0],
    "fof_sv_weapon_drop": [0, 1, 2, 3],
    "fof_sv_weaponmenu": [1, 0]
  },
  "no-more-room-in-hell": {
    "sv_difficulty": ["classic", "casual", "nightmare"]
  },
  "valheim": {
    "combat": ["veryeasy", "easy", "hard", "veryhard"],
    "raids": ["none", "muchless", "less", "more", "muchmore"],
    "resources": ["muchless", "less", "more", "muchmore", "most"]
  },
  "project-zomboid": {
    "population": ["low", "normal", "high"],
    "dayLength": ["short", "normal", "long"],
    "PVP": ["true", "false"],
    "PauseEmpty": ["true", "false"],
    "Open": ["true", "false"],
    "PlayerSafehouse": ["true", "false"]
  },
  "rust": {
    "pve": ["false", "true"],
    "decay": ["1", "0.5", "0.25", "0"],
    "teamSize": ["8", "4", "3", "2", "0"],
    "radiation": ["true", "false"],
    "instantCraft": ["false", "true"],
    "mapChoice": ["20262", "30263", "40264", "50265"]
  },
  "palworld": {
    "ExpRate": ["0.5", "2", "3", "5"],
    "PalCaptureRate": ["0.5", "1.5", "2"],
    "PalSpawnNumRate": ["0.5", "1.5", "2"],
    "CollectionDropRate": ["0.5", "2", "3"],
    "EnemyDropItemRate": ["0.5", "2", "3"],
    "WorkSpeedRate": ["0.5", "2", "3"],
    "DayTimeSpeedRate": ["0.5", "2"],
    "NightTimeSpeedRate": ["0.5", "2", "5"],
    "PlayerStomachDecreaceRate": ["0.5", "0.1"],
    "PalEggDefaultHatchingTime": ["24", "6", "1", "0"],
    "DeathPenalty": ["None", "Item", "ItemAndEquipment", "All"],
    "bEnableInvaderEnemy": ["False"],
    "pvp": ["on"]
  },
  "7-days-to-die": {
    "SandboxCode": re.compile("[A-Za-z0-9]{1,512}"),
    "PlayerKillingMode": ["0", "1", "2"]
  },
  "satisfactory": {
    "DSAutoPause": ["True", "False"],
    "DSAutoSaveOnDisconnect": ["True", "False"],
    "AutosaveInterval": ["300", "600", "900", "1800"],
    "EnableSeasonalEvents": ["True", "False"]
  },
  "ark-survival-evolved": {
    "difficulty": ["official"],
    "HarvestAmountMultiplier": ["0.5", "2", "3", "5"],
    "XPMultiplier": ["0.5", "2", "3", "5"],
    "TamingSpeedMultiplier": ["2", "3", "5", "10"],
    "breeding": ["1", "3", "10", "25"],
    "ServerPVE": ["True"],
    "ShowMapPlayerLocation": ["True", "False"],
    "NightTimeSpeedScale": ["2", "4"]
  },
  "enshrouded": {
    "gameSettingsPreset": ["Relaxed", "Hard", "Survival"]
  }
}
RULES["ark-survival-ascended"] = RULES["ark-survival-evolved"]

RUST_CONVARS = {'pve':'server.pve', 'decay':'decay.scale', 'teamSize':'relationshipmanager.maxteamsize',
                'radiation':'server.radiation', 'instantCraft':'craft.instant'}

def validate_rules(game, rules):
    allowed = RULES.get(game, {})
    if not isinstance(rules, dict) or set(rules) - set(allowed):
        raise ValueError('Unknown room rule')
    for key, value in rules.items():
        choices = allowed[key]
        if isinstance(choices, re.Pattern):
            if not isinstance(value, str) or not choices.fullmatch(value):
                raise ValueError('Invalid room rule')
            continue
        if type(value) is not type(choices[0]) or value not in choices:
            raise ValueError('Invalid room rule')

def valheim_args(rules):
    validate_rules('valheim', rules)
    return [item for key in ('combat','resources','raids') if key in rules
            for item in ('-modifier', key, rules[key])]

def set_ini(text, section, values):
    """Set keys in one section of an Unreal ini. Leaves every other line alone."""
    ours = [f'{key}={value}' for key, value in values.items()]
    names = {key.lower() for key in values}
    lines, inside, found = [], False, False
    for line in text.splitlines():
        if line.strip().startswith('['):
            inside = line.strip().lower() == f'[{section}]'.lower()
            lines.append(line)
            if inside and not found:
                found = True
                lines += ours
        elif not inside or line.partition('=')[0].strip().lower() not in names:
            lines.append(line)
    return '\n'.join(lines if found else [*lines, f'[{section}]', *ours]) + '\n'

def ark_settings(saved, platform, password, rules):
    config = saved/'Config'/platform
    config.mkdir(parents=True, exist_ok=True)
    options = {k:v for k,v in rules.items() if k not in ('difficulty','breeding')}
    if rules.get('difficulty') == 'official':
        options.update(DifficultyOffset='1.0', OverrideOfficialDifficulty='5.0')
    # Without this version the game takes the file for an outdated one and resets
    # all of it at start, the join password included.
    (config/'GameUserSettings.ini').write_text('[ServerSettings]\nServerPassword='+password+'\nRCONEnabled=False\n'
        + ''.join(f'{k}={v}\n' for k,v in options.items())
        + '\n[/Script/ShooterGame.ShooterGameUserSettings]\nVersion=5\n')
    if 'breeding' in rules:
        # Owners can keep their own lines in this file, so change only these two.
        target = config/'Game.ini'
        if target.is_symlink() or (target.exists() and (not target.is_file() or target.stat().st_size > 2097152)):
            raise ValueError('Unsupported game settings file')
        raw = target.read_bytes() if target.exists() else b''
        encoding = 'utf-16' if raw[:2] in (b'\xff\xfe', b'\xfe\xff') else 'utf-8'
        text = set_ini(raw.decode(encoding), '/script/shootergame.shootergamemode',
                       dict(EggHatchSpeedMultiplier=rules['breeding'], BabyMatureSpeedMultiplier=rules['breeding']))
        temp = config/('.game-'+os.urandom(12).hex())
        with temp.open('xb') as out:
            out.write(text.encode(encoding))
        temp.replace(target)

def zomboid_sandbox(directory, rules):
    validate_rules('project-zomboid', rules)
    if 'dayLength' not in rules and 'population' not in rules:
        return
    # Never execute the room's Lua. Only patch literal fields in the game's
    # generated tables. Preserve workshop and unrelated sandbox settings.
    target = directory / 'PlayBound_SandboxVars.lua'
    if target.is_symlink() or (target.exists() and (not target.is_file() or target.stat().st_size > 2097152)):
        raise ValueError('Unsupported sandbox file')
    text = target.read_text() if target.exists() else 'SandboxVars = {\n}\n'
    def update(text, table, key, literal):
        starts = list(re.finditer(r'(?m)^[ \t]*'+table+r'\s*=\s*\{', text))
        if len(starts)!=1:
            raise ValueError('Unsupported sandbox table: '+table)
        start=starts[0].end()
        matches=list(re.finditer(r'(?m)^[ \t]*'+key+r'\s*=\s*', text))
        if not matches:
            return text[:start]+'\n    '+key+' = '+literal+','+text[start:]
        pos=matches[0].end()
        old=re.match(r'[0-9]+(?:\.[0-9]+)?(?=\s*[,}])',text[pos:])
        if len(matches)!=1 or pos<start or not old or (table!='SandboxVars' and '}' in text[start:pos]):
            raise ValueError('Unsupported sandbox value: '+key)
        return text[:pos]+literal+text[pos+old.end():]
    # The game's own numbers: DayLength 2 is 30 minutes, 3 is 1 hour, 5 is 2 hours,
    # and a normal zombie population is 0.65.
    if 'dayLength' in rules:
        text=update(text,'SandboxVars','DayLength',{'short':'2','normal':'3','long':'5'}[rules['dayLength']])
    if 'population' in rules:
        if not re.search(r'(?m)^\s*ZombieConfig\s*=',text):
            text=update(text,'SandboxVars','ZombieConfig','{\n    }')
        text=update(text,'ZombieConfig','PopulationMultiplier',{'low':'0.325','normal':'0.65','high':'1.3'}[rules['population']])
    temp=directory/('.sandbox-'+os.urandom(12).hex())
    with temp.open('x') as out:
        out.write(text)
    temp.replace(target)

def encode(game, port, config):
    start,end,stride,cap = LIMITS[game]
    if type(port) is not int or not start<=port<=end or (port-start)%stride:
        raise ValueError('Invalid room port')
    keys = {'name','maxPlayers','map'}
    if game=='openrct2':
        keys.add('startingPark')
        raw=config.get('startingPark') if isinstance(config,dict) else None
        if not isinstance(raw,str) or len(raw)>4194309 or not re.fullmatch(r'(park|sv6|sc6|sv4|sc4)[.][A-Za-z0-9+/]{14,}={0,2}',raw):
            raise ValueError('Choose a valid starting park')
    if isinstance(config,dict) and 'botFill' in config and game in ('unreal-tournament','fistful-of-frags','tf2-classified'):
        keys.add('botFill')
        if type(config['botFill']) is not int or type(config.get('maxPlayers')) is not int or not 0<=config['botFill']<config['maxPlayers']:
            raise ValueError('Invalid bot target')
    if isinstance(config,dict) and 'rules' in config:
        keys.add('rules')
        validate_rules(game,config['rules'])
    if game in SOURCE:
        keys.update(('mp_timelimit','rconPassword'))
    elif game=='soldat':
        keys.add('rconPassword')
    elif game=='openspades':
        keys.add('gameMode')
    if not isinstance(config,dict) or set(config)!=keys:
        raise ValueError('Unexpected room settings')
    if not isinstance(config['name'],str) or not re.fullmatch(r'[A-Za-z0-9 ._-]{1,30}',config['name']):
        raise ValueError('Invalid room name')
    if type(config['maxPlayers']) is not int or not 2<=config['maxPlayers']<=cap:
        raise ValueError('Invalid slots')
    if game == 'valheim' and config['maxPlayers'] != cap:
        raise ValueError('Valheim requires the full world allocation')
    if 'rconPassword' in keys and (not isinstance(config['rconPassword'],str) or not re.fullmatch(r'[A-Za-z0-9_-]{24,64}',config['rconPassword'])):
        raise ValueError('Missing private console credential')
    if game in SOURCE:
        maps=SOURCE[game][2]
        if type(config['mp_timelimit']) is not int or not 0<=config['mp_timelimit']<=600:
            raise ValueError('Invalid time limit')
    elif game=='renegade-x':
        maps=('CNC-Canyon',)
    elif game=='firestorm':
        maps=FIRESTORM_MAPS
    elif game=='ddnet':
        maps=DDNET_MAPS
    elif game in ('openrct2','unfortunate-spacemen',*PARTY_ENGINES):
        maps=('default',)
    elif game=='openspades':
        maps=('classicgen','random')
        if config['gameMode'] not in ('ctf','tc'):
            raise ValueError('Invalid mode')
    else:
        maps=('default',) if game in WORLDS or game in ('valheim','sonic-robo-blast-2-kart') else UT_MAPS
    if config['map'] not in maps:
        raise ValueError('Unknown map')
    return json.dumps([game,port,config]).encode()

def mirror(source, dest, skip=()):
    dest.mkdir(mode=0o700)
    for entry in source.iterdir():
        if entry.name not in skip:
            (dest/entry.name).symlink_to(entry)

def claim_factory(port, owner, name, password, rules=None):
    """Unprivileged, loopback-only client. Refuse even a local listener with the wrong UID."""
    import http.client
    import ssl
    import time

    def call(function, data, token=None):
        conn = http.client.HTTPSConnection('127.0.0.1', port, timeout=3, context=ssl._create_unverified_context())
        try:
            conn.connect()
            # The server generates a self-signed certificate. Match this exact
            # established connection to the isolated room UID before sending data.
            peer = conn.sock.getsockname()[1]
            pair = [f'0100007F:{v:04X}' for v in (port,peer)]
            mapped = ['0000000000000000FFFF0000'+v for v in pair]
            for table, addresses in (('tcp',pair),('tcp6',mapped)):
                file = Path('/proc/net')/table
                if file.exists() and any(x[1:3]==addresses and x[3]=='01' and x[7]==str(owner)
                                         for x in map(str.split,file.read_text().splitlines()[1:])):
                    break
            else:
                raise ValueError('Unexpected factory endpoint')
            headers = {'Content-Type':'application/json'}
            if token:
                headers['Authorization']='Bearer '+token
            conn.request('POST','/api/v1',json.dumps({'function':function,'data':data}),headers)
            response = conn.getresponse()
            if response.status == 204:
                return True
            if response.status != 200:
                return None
            body = json.loads(response.read(65536) or b'{}').get('data',{})
            return body.get('authenticationToken') or body.get('AuthenticationToken')
        finally:
            conn.close()

    for _ in range(90):
        try:
            initial = call('PasswordlessLogin',{'minimumPrivilegeLevel':'InitialAdmin'})
            if initial:
                call('ClaimServer',{'serverName':name,'adminPassword':password},initial)
            token = call('PasswordLogin',{'minimumPrivilegeLevel':'Administrator','password':password})
            if token:
                if not rules:
                    return True
                try:
                    applied = call('ApplyServerOptions',{'updatedServerOptions':{'FG.'+k:v for k,v in rules.items()}},token) is True
                except (OSError,ValueError,AttributeError,http.client.HTTPException):
                    applied = False
                # The owner has the factory either way. The caller reports refused settings.
                return True if applied else 'settings refused'
        except (OSError,ValueError,AttributeError,http.client.HTTPException):
            pass
        time.sleep(2)
    return False

def world_command(game, port, name, slots, root, work, home, env, password, rules=None):
    # Never execute a customer-writable copy. The helper overlays the original
    # executable read-only in tmpfs for engines that resolve their own path.
    env.update(HOME=str(home), XDG_CONFIG_HOME=str(home/'.config'),
               XDG_DATA_HOME=str(home/'.local/share'),
               LD_LIBRARY_PATH=f'{root}/linux64:{root}')
    runtime = work/'runtime'
    def links(source, target, skip):
        target.mkdir(mode=0o700, parents=True, exist_ok=True)
        for child in source.iterdir():
            if child.name not in skip:
                (target/child.name).symlink_to(child)

    rules = rules or {}
    validate_rules(game, rules)
    if game == 'project-zomboid':
        vm = json.loads((root/'ProjectZomboid64.json').read_text())
        directory = home/'Server'
        directory.mkdir(mode=0o700, exist_ok=True)
        ini = directory/'PlayBound.ini'
        settings = dict(PublicName=name, MaxPlayers=slots, DefaultPort=port, UDPPort=port+1,
                        Public='false', UPnP='false', RCONPort=0, Password=password,
                        Mods='', WorkshopItems='')
        zomboid_sandbox(directory,rules)
        settings.update({k:rules[k] for k in ('PVP','PauseEmpty','Open','PlayerSafehouse') if k in rules})
        lines = ini.read_text().splitlines() if ini.exists() else []
        lines = [line for line in lines if line.partition('=')[0].strip() not in settings]
        ini.write_text('\n'.join(lines+[f'{k}={v}' for k,v in settings.items()])+'\n')
        args = [arg for arg in vm['vmArgs'] if not re.match(r'^-Xm[sx]|^-Dzomboid\.steam=',arg)]
        return root, [str(root/'jre64/bin/java'), *args, '-Xmx2g','-Dzomboid.steam=1',
                      '-cp', ':'.join(vm['classpath']), vm['mainClass'].replace('/','.'),
                      '-cachedir='+str(home), '-servername','PlayBound','-port',str(port),
                      '-udpport',str(port+1)], env

    if game == '7-days-to-die':
        import xml.etree.ElementTree as ET
        tree = ET.parse(root/'serverconfig.xml')
        doc = tree.getroot()
        if doc.tag != 'ServerSettings':
            raise ValueError('Unexpected server XML')
        for key,value in dict(ServerName=name, ServerPort=port, ServerMaxPlayerCount=slots,
                              ServerVisibility=0, TelnetEnabled='false', WebDashboardEnabled='false',
                              UserDataFolder=home/'data', GameWorld='Navezgane', GameName='PlayBound',
                              ServerPassword=password).items():
            matches = doc.findall(f"property[@name='{key}']")
            if len(matches)>1:
                raise ValueError('Duplicate property')
            prop = matches[0] if matches else ET.SubElement(doc,'property',name=key)
            prop.set('value',str(value))
        for key,value in rules.items():
            prop = doc.find(f"property[@name='{key}']")
            # Older versions of the game don't have a sandbox code.
            if prop is None:
                print('PlayBound: this version of the game has no setting named '+key, flush=True)
            else:
                prop.set('value',value)
        tree.write(work/'serverconfig.xml', encoding='utf-8', xml_declaration=True)
        return root,[str(root/'7DaysToDieServer.x86_64'),'-batchmode','-nographics','-dedicated',
                     '-configfile='+str(work/'serverconfig.xml'),'-logfile',str(home/'server.log')],env

    if game == 'rust':
        links(root,runtime,('server','RustDedicated'))
        (home/'server/playbound').mkdir(parents=True,exist_ok=True)
        (runtime/'server').symlink_to(home/'server')
        return runtime,['/runtime/RustDedicated','-batchmode','-nographics',
                        '+server.ip','0.0.0.0','+server.port',str(port),'+server.queryport',str(port+1),
                        '+rcon.port','0','+app.port','1-','+server.identity','playbound',
                        '+server.hostname',name,'+server.maxplayers',str(slots),
                        '+server.worldsize','1000','+server.seed',rules.get('mapChoice','101'),
                        *(part for key,convar in RUST_CONVARS.items() if key in rules for part in ('+'+convar,rules[key])),
                        '-logfile',str(home/'server.log')],env

    if game == 'satisfactory':
        return root,[str(root/'Engine/Binaries/Linux/FactoryServer-Linux-Shipping'),'FactoryGame',
                     '-unattended','-Port='+str(port),'-ReliablePort='+str(port+1),
                     '-ini:Game:[/Script/Engine.GameSession]:MaxPlayers='+str(slots)],env

    wine = game in ('ark-survival-ascended','enshrouded')
    if wine:
        env.update(WINEPREFIX=str(work/'wine'),WINEDEBUG='-all',WINEDLLOVERRIDES='mscoree,mshtml=')
        env.pop('LD_LIBRARY_PATH')
    if game == 'enshrouded':
        links(root,runtime,('enshrouded_server.exe','enshrouded_server.json','savegame','logs'))
        for folder in ('savegame','logs'):
            (home/folder).mkdir(exist_ok=True)
            (runtime/folder).symlink_to(home/folder)
        group = dict(name='Friend',password=password,canKickBan=False,canAccessInventories=True,
                     canEditWorld=True,canEditBase=True,canExtendBase=True,reservedSlots=0)
        (runtime/'enshrouded_server.json').write_text(json.dumps(dict(name=name,queryPort=port,
            slotCount=slots,saveDirectory='./savegame',logDirectory='./logs',userGroups=[group],**rules)))
        return runtime,['/usr/lib/wine/wine64',str(runtime/'enshrouded_server.exe')],env

    pal = game == 'palworld'
    project = 'Pal' if pal else 'ShooterGame'
    platform = 'Win64' if wine else 'Linux'
    engine = 'PalServer-Linux-Shipping' if pal else 'ArkAscendedServer.exe' if wine else 'ShooterGameServer'
    folder = Path(project)/'Binaries'/platform
    links(root,runtime,(project,'Engine') if game=='ark-survival-evolved' else (project,))
    if game=='ark-survival-evolved':
        # The engine stops with signal 11 without these two config files. Steam ships
        # them empty, and packages made from its depot lists left empty files out.
        links(root/'Engine',runtime/'Engine',('Config',))
        links(root/'Engine/Config',runtime/'Engine/Config',())
        for base in ('Base.ini','BaseEditorLayout.ini'):
            if not (runtime/'Engine/Config'/base).exists():
                (runtime/'Engine/Config'/base).touch(mode=0o600)
    links(root/project,runtime/project,('Saved','Binaries'))
    links(root/folder.parent,runtime/folder.parent,(platform,))
    links(root/folder,runtime/folder,(engine,))
    saved = home/project/'Saved'
    saved.mkdir(parents=True,exist_ok=True)
    (runtime/project/'Saved').symlink_to(saved)
    if game == 'ark-survival-evolved':
        runtime = Path('/runtime')
    binary = str(runtime/folder/engine)
    if pal:
        steam = runtime/folder/'steamclient.so'
        if not steam.is_symlink():
            steam.symlink_to(root/'linux64/steamclient.so')
        cfg = saved/'Config/LinuxServer'
        cfg.mkdir(parents=True,exist_ok=True)
        options = {k:v for k,v in rules.items() if k!='pvp'}
        if 'pvp' in rules:
            options.update(bIsPvP='True', bEnablePlayerToPlayerDamage='True')
        extra = ''.join(f',{k}={v}' for k,v in options.items())
        (cfg/'PalWorldSettings.ini').write_text('[/Script/Pal.PalGameWorldSettings]\n'
            f'OptionSettings=(ServerName="{name}",ServerPlayerMaxNum={slots},ServerPassword="{password}",'
            f'PublicPort={port},RESTAPIEnabled=False,RCONEnabled=False{extra})\n')
        return runtime,[str(Path('/runtime')/folder/engine),'Pal','-useperfthreads',f'-port={port}',f'-queryport={port+2}'],env
    level = 'TheIsland_WP' if wine else 'TheIsland'
    ark_settings(saved, 'WindowsServer' if wine else 'LinuxServer', password, rules)
    url = f'{level}?listen?SessionName={name}?Port={port}?QueryPort={port+2}?MaxPlayers={slots}?RCONEnabled=False'
    return runtime/folder,(['/usr/lib/wine/wine64'] if wine else [])+[binary,url,'-server','-log','-NoBattlEye'],env

def set_lines(text, values, joiner):
    """Replace settings the shipped file already has. A missing or repeated one means another version."""
    for key,value in values.items():
        text,count=re.subn(r'(?m)^'+re.escape(key)+(r'=' if joiner=='=' else r' ')+r'[^\r\n]*',lambda _:key+joiner+str(value),text)
        if count!=1:
            raise ValueError('Unexpected server configuration: '+key)
    return text

def private_copy(source, dest):
    """Writable files for engines that read and write beside their program. Modes are not copied."""
    dest.mkdir(mode=0o700)
    for entry in source.iterdir():
        if entry.is_dir():
            private_copy(entry,dest/entry.name)
        else:
            shutil.copyfile(entry,dest/entry.name)

def party_command(game, port, c, root, work, env, server):
    name,slots=c['name'],c['maxPlayers']
    if game in ('cs2d','soldat'):
        # Programs cannot run from the room's temporary folder. Soldat finds its files beside its
        # real program, so its whole copy goes where the sandbox lets one private program run.
        room=server/'runtime' if game=='soldat' else work/'room'
        if game=='soldat' and (room.is_symlink() or room.exists()):
            if room.is_symlink():raise ValueError('Unexpected room folder')
            shutil.rmtree(room)
        private_copy(root,room)
        if game=='soldat':
            # The package leaves out the operator's own ban, admin and address lists.
            # Without the kills folder the server stops with "File not open".
            (room/'logs/kills').mkdir(mode=0o700,parents=True,exist_ok=True)
            for item in ('remote.txt','banned.txt','bannedhw.txt'):
                (room/item).touch(mode=0o600)
        if game=='cs2d':
            engine=room/'cs2d_dedicated'
            engine.unlink()
            engine.symlink_to(root/engine.name)
        else:
            # The one name customer-display-policy.py allows in this folder.
            engine=(room/'soldatserver').rename(room/'rvgl.64')
            engine.chmod(0o500)
        config=room/('sys/server.cfg' if game=='cs2d' else 'soldat.ini')
        text=config.read_bytes().decode('latin1')
        if game=='cs2d':
            text=set_lines(text,dict(sv_name=f'"{name}"',sv_lan=0,sv_maptransfer=0,bot_autofill=0,
                                     bot_keepfreeslots=1,bot_count=0),' ')
            args=['-port',str(port),'-maxplayers',str(slots)]
        else:
            # The console is a TCP listener on the game port. Only UDP is opened to the internet.
            text=set_lines(text,dict(Port=port,Max_Players=slots,Admin_Password=c['rconPassword'],Connection='Internet',
                                     Lobby_Register=0,ASE_Register=0,Server_Name=name,Random_Bots=0,Random_Bots_1=0,
                                     Random_Bots_2=0,Random_Bots_3=0,Random_Bots_4=0),'=')
            args=[]
        config.write_bytes(text.encode('latin1'))
        config.chmod(0o600)
        return room,[str(engine),*args],env
    if game=='cube-2-sauerbraten':
        room=work/'room'
        room.mkdir(mode=0o700)
        (room/'server-init.cfg').write_text(f'updatemaster 0\nserverport {port}\nserverdesc "{name}"\nmaxclients {slots}\n')
        return room,[str(root/'usr/lib/cube2/cube2_server')],env
    if game=='nazi-zombies-portable':
        env['SDL_AUDIODRIVER']='dummy'
        # Capacity is the number after -dedicated. +maxclients is ignored.
        return root,[str(root/'nzportable64'),'-dedicated',str(slots),'-port',str(port),
                     '+hostname',name.replace(' ','_')[:15],'+map','ndu'],env
    ring=game=='dr-robotniks-ring-racers'
    env['LD_LIBRARY_PATH']=str(root/'runtime')
    return root,[str(root/('ringracers' if ring else 'lsdlsrb2')),'-home','/server','-dedicated','-nofork',
                 '-port',str(port),'-noaudio','+advertise','0',*(['+maxconnections',str(slots)] if ring else []),
                 '+maxplayers',str(slots),'+servername',name,'+map','RR_ROBOTNIKCOASTER' if ring else 'map01'],env

def launch(game,port,c,root,work,server=Path("/server")):
    password = None
    if game=='unfortunate-spacemen':
        c=c.copy()
        password=c.pop('privateToken',None)
        if not isinstance(password,str) or not re.fullmatch(r'[a-fA-F0-9]{32}',password):
            raise ValueError('Missing Steam game server token')
    if game in PASSWORDS:
        c = c.copy()
        password = c.pop('privateToken', None)
        if not isinstance(password, str) or not re.fullmatch(r'[A-Za-z0-9_-]{8,32}', password):
            raise ValueError('Missing private world password')
    encode(game,port,c)
    name,level,slots=c['name'],c['map'],c['maxPlayers']
    env={'LANG':'C.UTF-8','PATH':'/usr/bin:/bin','HOME':'/server'}
    rules = c.get('rules',{})
    if game=='renegade-x':
        import runpy
        return runpy.run_path('/rx-start.py')['start'](root, work, port, c)
    if game=='firestorm':
        import runpy
        return runpy.run_path('/firestorm-start.py')['start'](root, work, port, c)
    if game=='unfortunate-spacemen':
        import subprocess,time
        uid=os.getuid()
        if not 40000<=uid<=40255:
            raise ValueError('Reserved room identity required')
        runtime=work/'app'
        folder='UnfortunateSpacemen'
        mirror(root,runtime,(folder,))
        mirror(root/folder,runtime/folder,('Saved','Binaries'))
        mirror(root/folder/'Binaries',runtime/folder/'Binaries',('Win64',))
        mirror(root/folder/'Binaries/Win64',runtime/folder/'Binaries/Win64',('steam_appid.txt',))
        cfg=runtime/folder/'Saved/Config/WindowsServer'
        cfg.mkdir(parents=True,mode=0o700)
        (cfg/'Game.ini').write_text(f'[DedicatedServer]\r\nServerName="{name}"\r\nUseLAN=false\r\nTotalPlayers={slots}\r\nLobbyStartMinPlayers=2\r\n')
        env.update(WINEPREFIX=str(work/'wine'),WINEARCH='win64',CUPS_SERVER='/run/cups/cups.sock',WINEDEBUG='-all',WINEDLLOVERRIDES='mscoree,mshtml=',DISPLAY=':'+str(uid-39000))
        x=subprocess.Popen(['/usr/bin/Xvfb',env['DISPLAY'],'-nolisten','tcp','-screen','0','640x480x16'],env=env)
        for _ in range(50):
            if x.poll() is not None:raise ValueError('Private display stopped')
            if (work/'.X11-unix'/('X'+env['DISPLAY'][1:])).is_socket():break
            time.sleep(.1)
        binary=runtime/folder/'Binaries/Win64/UnfortunateSpacemenServer.exe'
        return runtime,['/usr/bin/wine',str(binary),'-log','-unattended','-port='+str(port),'-queryport='+str(port+1),'-multihome=0.0.0.0','-SetSteamAccount='+password],env
    if game == 'ddnet':
        env.update(XDG_DATA_HOME='/server', XDG_CONFIG_HOME='/server')
        return root, [str(root/'DDNet-Server'),
            f'sv_register 0; bindaddr 0.0.0.0; sv_port {port}; sv_max_clients {slots}; sv_name {name}; sv_map {level}'], env
    if game == 'openrct2':
        home = server/'park'
        home.mkdir(mode=0o700, exist_ok=True)
        if home.is_symlink():
            raise ValueError('Invalid park home')
        import base64
        extension,content=c['startingPark'].split('.',1)
        park=home/('start.'+extension)
        if not park.exists():
            tmp=home/('.start-'+os.urandom(12).hex())
            with tmp.open('xb') as dest:
                dest.write(base64.b64decode(content,validate=True))
            tmp.replace(park)
        if park.is_symlink() or not park.is_file():
            raise ValueError('Invalid park')
        autosaves=home/'save'/'autosave'
        if not autosaves.is_symlink() and not (home/'save').is_symlink():
            saves=[p for p in autosaves.glob('autosave_*.park') if not p.is_symlink() and p.is_file() and p.stat().st_size]
            if saves:
                park=max(saves,key=lambda p:p.stat().st_mtime_ns)
        cfg = home/('.cfg-'+os.urandom(12).hex())
        with cfg.open('x') as out:
            out.write(f'[general]\nautosave = 0\nautosave_amount = 5\n[network]\nadvertise = false\nlisten_address = "0.0.0.0"\nserver_name = "{name}"\nmaxplayers = {slots}\n')
        cfg.replace(home/'config.ini')
        return home, [str(root/'usr/bin/openrct2-cli'), 'host', str(park), '--headless',
                      '--address','0.0.0.0','--port',str(port),'--user-data-path',str(home),
                      '--openrct2-data-path',str(root/'usr/share/openrct2')], env
    if game in PARTY_ENGINES:
        return party_command(game,port,c,root,work,env,server)
    if game in WORLDS:
        return world_command(game,port,name,slots,root,work,Path('/server'),env,password,rules)
    if game == 'valheim':
        env.update(SteamAppId='892970', LD_LIBRARY_PATH=str(root/'linux64'),
                   XDG_CONFIG_HOME='/server/.config', XDG_DATA_HOME='/server/.local/share')
        return root, [str(root/'valheim_server.x86_64'), '-nographics', '-batchmode',
                      '-name', name, '-public', '0', '-port', str(port), '-world', 'Dedicated',
                      '-savedir', '/server', '-password', password, '-logFile', '/server/server.log', *valheim_args(rules)], env
    if game=='sonic-robo-blast-2-kart':
        return root,[str(root/'srb2kart'),'-dedicated','-port',str(port),'-home','/server',
                     '+servername',name,'+maxplayers',str(slots),'+advertise','0'],env
    if game=='openspades':
        maps=work/'maps'
        maps.mkdir(mode=0o700)
        filename=level+'.txt'
        shutil.copyfile(root/'lib/piqueserver/config/maps'/filename,maps/filename)
        config=dict(name=name,network_interface='0.0.0.0',port=port,master=False,
                    ip_getter='',release_notifications=False,max_players=slots,
                    game_mode=c['gameMode'],rotation=[level],scripts=[],
                    status_server=dict(enabled=True,host='127.0.0.1',port=port-1,logging=False),
                    bans=dict(publish=False),ssh=dict(enabled=False),irc=dict(enabled=False))
        (work/'config.json').write_text(json.dumps(config))
        env['PYTHONPATH']=str(root/'lib')
        return work, ['/usr/bin/python3','-B','-S','-P','-m','piqueserver','-d',str(work)], env
    runtime=work/'runtime'
    if game=='unreal-tournament':
        minimum=str(c.get('botFill',0))
        if not (root/'Maps'/(level+'.unr')).is_file():
            raise ValueError('Missing UT map')
        mirror(root,runtime,('System',))
        system=runtime/'System'
        mirror(root/'System',system,('PlayBound.ini','UnrealTournament.log','ucc.log'))
        lines=[]
        for line in (root/'System/Default.ini').read_text('latin1').splitlines():
            if re.match(r'^(?:ServerActors=(?!IpServer\.UdpServerQuery$)|(?:AdminPassword|GamePassword|MaxPlayers|MinPlayers)=)',line,re.I):
                continue
            if line.lower().startswith('servername='): line='ServerName='+name
            if line.lower().startswith('port='): line='Port='+str(port)
            lines.append(line)
            if line.lower()=='[engine.gameinfo]': lines.extend(['MaxPlayers='+str(slots),'MinPlayers='+minimum])
        (system/'PlayBound.ini').write_text('\n'.join(lines)+'\n','latin1')
        mode='CTFGame' if level.startswith('CTF-') else 'DeathMatchPlus'
        env['LD_LIBRARY_PATH']=str(system)
        return system,[str(system/'ucc-bin'),'Engine.ServerCommandlet',level+'.unr?game=Botpack.'+mode+'?MaxPlayers='+str(slots)+'?MinPlayers='+minimum,
                       'ini='+str(system/'PlayBound.ini'),'-nohomedir','-multihome=0.0.0.0','-port='+str(port)],env
    folder,engine,_=SOURCE[game]
    if not (root/folder/'maps'/(level+'.bsp')).is_file():
        raise ValueError('Missing Source map')
    mirror(root,runtime,(folder,))
    mirror(root/folder,runtime/folder,('cfg','logs','gameinfo.txt') if game=='tf2-classified' else ('cfg','logs'))
    cfg=runtime/folder/'cfg'
    party=game in ('pirates-vikings-and-knights-ii','pre-fortress-2','dystopia')
    if party:
        # The shipped server.cfg and autoexec.cfg would override the room's own settings.
        cfg.mkdir(mode=0o700)
        for item in ('valve.rc','config_default.cfg'):
            if (root/folder/'cfg'/item).is_file():
                shutil.copyfile(root/folder/'cfg'/item,cfg/item)
    else:
        shutil.copytree(root/folder/'cfg',cfg)
        cfg.chmod(0o700)
    (runtime/folder/'logs').mkdir(mode=0o700)
    with (cfg/'playbound-private.cfg').open('x') as output:
        output.write('hostname "'+name+'"\nrcon_password "'+c['rconPassword']+'"\nsv_lan 0\nmp_timelimit '+str(c['mp_timelimit'])+'\n')
        if game=='tf2-classified' and 'botFill' in c:
            output.write('tf_bot_join_after_player 0\ntf_bot_quota_mode fill\ntf_bot_quota '+str(c['botFill'])+'\n')
        if game=='fistful-of-frags' and 'botFill' in c:
            output.write('fof_sv_bot_dynamicjoin '+str(int(c['botFill']>0))+'\nfof_sv_bot_slotpct '+str(c['botFill']/slots)+'\n')
        for key,value in rules.items():
            if key == 'loadout':
                if value != 'standard':
                    output.write('fof_sv_force_weapons_list '+value+'\n')
                output.write('fof_sv_force_weapons '+str(int(value != 'standard'))+'\n')
                continue
            output.write(key+' '+str(value)+'\n')
    env['LD_LIBRARY_PATH']=':'.join(map(str,[runtime,runtime/'bin/linux64',runtime/'bin']))
    if party:
        env['LD_LIBRARY_PATH']=':'.join(str(root/item) for item in SOURCE_LIBRARIES[game])
        if game=='pre-fortress-2':
            links=work/'sdk2013'
            links.mkdir(mode=0o700)
            for item,target in PF2_LINKS.items():
                if not (root/target).is_file():
                    raise ValueError('Missing library: '+target)
                (links/item).symlink_to(root/target)
            # The game's own copy in bin is too old, and the server crashes with it.
            (links/'libstdc++.so.6').symlink_to('/usr/lib/i386-linux-gnu/libstdc++.so.6')
            env['LD_LIBRARY_PATH']=str(links)+':'+env['LD_LIBRARY_PATH']
        # Steam locks this file, which the read-only game copy refuses.
        if (root/'steam_appid.txt').is_file():
            (runtime/'steam_appid.txt').unlink()
            (runtime/'steam_appid.txt').write_bytes((root/'steam_appid.txt').read_bytes())
        # Steam looks for its client below the home folder.
        steam=next((root/item for item in ('bin/steamclient.so','bin/steam/steamclient.so','steamclient.so','runtime/steamclient.so','linux32/steamclient.so',
                                         'bin/linux32/steamclient.so') if (root/item).is_file()),None)
        if steam:
            link=server/'.steam/sdk32/steamclient.so'
            link.parent.mkdir(mode=0o700,parents=True,exist_ok=True)
            link.unlink(missing_ok=True)
            link.symlink_to(steam)
        return runtime,[str(runtime/engine),'-console','-game',str(runtime/folder),'-strictportbind','-ip','0.0.0.0','-port',str(port),
                        '+clientport',str(port+1000),'-nohltv','+sv_lan','0','+servercfgfile','playbound-private.cfg',
                        '-maxplayers',str(slots),'+maxplayers',str(slots),'+map',level],env
    if game=='no-more-room-in-hell':
        # Steam locks this file. The mirrored link points into the read-only
        # game copy, where the lock is refused and sign-in fails.
        (runtime/'steam_appid.txt').unlink(missing_ok=True)
        (runtime/'steam_appid.txt').write_text('224260')
    if game=='tf2-classified':
        env['SteamAppId']=env['SteamGameId']='3557020'
        (runtime/folder/'gameinfo.txt').write_bytes((root/folder/'gameinfo.txt').read_bytes())
        (runtime/'steam_appid.txt').write_text('3557020')
        return runtime,[str(runtime/engine),'-condebug','-tf_path',str(root/'tf-base'),'-game',folder,'-console',
            '-strictportbind','-ip','0.0.0.0','-port',str(port),'+clientport',str(port+1000),
            '-nohltv','+sv_lan','0','+servercfgfile','playbound-private.cfg','+exec','playbound-private.cfg',
            '-maxplayers',str(slots),'+map',level],env
    if game=='alien-swarm-reactive-drop':
        uid=os.getuid()
        if not 40000 <= uid <= 40255:
            raise ValueError('Reserved room identity required')
        env.update(WINEPREFIX=str(work/'wine'),WINEARCH='win32',WINEDEBUG='-all',WINEDLLOVERRIDES='mscoree,mshtml=')
        import subprocess,time
        env['DISPLAY']=':'+str(1000+uid-40000)
        x=subprocess.Popen(['/usr/bin/Xvfb',env['DISPLAY'],'-nolisten','tcp','-screen','0','640x480x16'],env=env)
        for _ in range(50):
            if x.poll() is not None:
                raise ValueError('Private display stopped')
            if (work/'.X11-unix'/('X'+env['DISPLAY'][1:])).is_socket():break
            time.sleep(.1)
        return runtime,['/usr/bin/wineconsole',str(runtime/engine),'-game',folder,
            '-clientport',str(port+1000),'-condebug','-console','-strictportbind','-ip','0.0.0.0','-port',str(port),'+clientport',str(port+1000),
            '-nohltv','+sv_lan','0','+servercfgfile','playbound-private.cfg','+exec','playbound-private.cfg',
            '-maxplayers',str(slots),'+map',level],env
    return runtime,[str(runtime/engine),'-game',folder,'-strictportbind','-ip','0.0.0.0','-port',str(port),
                    '+clientport',str(port+1000),'-nohltv','+sv_lan','0','+servercfgfile','playbound-private.cfg',
                    '-maxplayers',str(slots),'+map',level],env

if __name__=='__main__':
    if os.getuid()==0:
        raise SystemExit('Only run in an isolated room')
    import sys
    if sys.argv[1:] == ['claim-factory']:
        details = json.load(sys.stdin)
        validate_rules('satisfactory', details[4] if len(details)>4 else {})
        raise SystemExit({True:0, False:1, 'settings refused':3}[claim_factory(*details)])
    os.umask(0o077)
    game,port,config = json.loads(Path('/server/server.cfg').read_text())
    cwd,args,env=launch(game,port,config,Path('/game-data'),Path('/tmp'))
    os.chdir(cwd)
    if game == 'unfortunate-spacemen':
        # Keep token-bearing argv and Unreal logs out of agent output and bindings.
        import subprocess
        child=subprocess.Popen(args,env=env,stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        raise SystemExit(child.wait())
    if game in WORLDS or game == 'valheim':
        # Keep the supervisor addressable by its fixed command. The host
        # binding must never persist the engine's password-bearing argv.
        import signal
        import subprocess
        zomboid = game == 'project-zomboid'
        child = subprocess.Popen(args, env=env, stdin=subprocess.PIPE if zomboid else subprocess.DEVNULL)
        if zomboid and not Path('/server/db/PlayBound.db').exists():
            import secrets
            child.stdin.write((secrets.token_hex(24)+'\n').encode()*2)
            child.stdin.flush()
        def stop(*_):
            if zomboid:
                try:
                    child.stdin.write(b'save\nquit\n')
                    child.stdin.flush()
                    return
                except BrokenPipeError:
                    pass
            child.send_signal(signal.SIGINT)
        signal.signal(signal.SIGINT, stop)
        signal.signal(signal.SIGTERM, stop)
        raise SystemExit(child.wait())
    os.execve(args[0],args,env)
