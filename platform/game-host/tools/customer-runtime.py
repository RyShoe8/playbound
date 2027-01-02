#!/usr/bin/python3 -I
"""Fixed reviewed native identity handoff. No executable, path, environment or signal
is supplied by the caller. The unprivileged gate owns the cgroup first.
"""
import fcntl
import importlib.machinery
import importlib.util
import json
import os
from pathlib import Path
import pwd
import re
import signal
import stat
import subprocess
import sys
import time

ROOT = Path('/var/lib/playbound-customer-runtime')
LEGACY_ROOT = Path('/var/lib/playbound-host/customer-sandboxes')
ENV = {'PATH': '/usr/bin:/usr/games', 'LANG': 'C.UTF-8'}
PROFILE = 'teeworlds-unix-v1'
GAME = 'teeworlds'
WORLD_ROOMS = ('rust', '7-days-to-die', 'project-zomboid', 'satisfactory', 'palworld', 'ark-survival-evolved', 'ark-survival-ascended', 'enshrouded')
WORLD_PASSWORDS = ('valheim','7-days-to-die', 'project-zomboid', 'satisfactory', 'palworld', 'ark-survival-evolved', 'ark-survival-ascended', 'enshrouded')
# Party games with a rented form. Each room gets the party game's own port range.
PARTY_RENTALS = ('pirates-vikings-and-knights-ii','pre-fortress-2','dystopia','soldat','cs2d','cube-2-sauerbraten','srb2','dr-robotniks-ring-racers','nazi-zombies-portable')
MANAGED_ROOMS = WORLD_ROOMS + PARTY_RENTALS + ('valheim','sonic-robo-blast-2-kart','openspades','unreal-tournament','tf2-classified','alien-swarm-reactive-drop','unfortunate-spacemen','renegade-x','firestorm','ddnet','openrct2','fistful-of-frags','no-more-room-in-hell')
NATIVE_GAMES = {
    'pirates-vikings-and-knights-ii': ('pirates-vikings-and-knights-ii-servers',29130,29139),
    'pre-fortress-2': ('pre-fortress-2-servers',29140,29149),
    'dystopia': ('dystopia-servers',29110,29119),
    'soldat': ('soldat-servers',29180,29189),
    'cs2d': ('cs2d-servers',29150,29159),
    'cube-2-sauerbraten': ('cube-2-sauerbraten-servers',29250,29268),
    'srb2': ('srb2-servers',29270,29279),
    'dr-robotniks-ring-racers': ('dr-robotniks-ring-racers-servers',29280,29289),
    'nazi-zombies-portable': ('nazi-zombies-portable-servers',29160,29169),
    'renegade-x': ('renegade-x-servers',28500,28506),
    'firestorm': ('firestorm-servers',28520,28547),
    'unfortunate-spacemen': ('unfortunate-spacemen-servers',28490,28498),
    'alien-swarm-reactive-drop': ('alien-swarm-reactive-drop-servers',28480,28489),
    'tf2-classified': ('tf2-classified-servers',28470,28479),
    'ddnet': ('ddnet-servers',28460,28469),
    'openrct2': ('openrct2-servers',11753,11762),
    'rust': ('rust-servers',32950,32965),
    '7-days-to-die': ('seven-days-servers',32500,32516),
    'project-zomboid': ('zomboid-servers',32801,32819),
    'satisfactory': ('satisfactory-servers',32777,32795),
    'palworld': ('palworld-servers',33010,33025),
    'ark-survival-evolved': ('ark-evolved-servers',32970,32988),
    'ark-survival-ascended': ('ark-ascended-servers',33100,33115),
    'enshrouded': ('enshrouded-servers',33130,33144),
    'valheim': ('valheim-servers',32456,32483),
    'sonic-robo-blast-2-kart': ('srb2kart-servers',5029,5049),
    'openspades': ('openspades-servers',32887,32905),
    'unreal-tournament': ('unreal-tournament-servers',27770,27788),
    'fistful-of-frags': ('fistful-of-frags-servers',27650,27659),
    'no-more-room-in-hell': ('no-more-room-in-hell-servers',27660,27669),
    'arma-cold-war-assault-remastered': ('arma-cwr-servers',1985,2005),
    'teeworlds': ('customer-sandboxes', 8303, 8323),
    'bzflag': ('bzflag-servers', 5155, 5174),
    'hedgewars': ('hedgewars-servers', 46631, 46650),
    'openttd': ('openttd-servers',3979,3999),
    'luanti': ('luanti-servers',30000,30020),
    'openarena': ('openarena-servers',27960,27980),
    'arma-3': ('arma-3-servers',2402,2420),
    'star-wars-jedi-knight-ii': ('star-wars-jedi-knight-ii-servers',28070,28089),
    'battle-for-wesnoth': ('wesnoth-servers',15000,15020),
    'supertuxkart': ('supertuxkart-servers',2759,2779),
    '0-ad': ('0ad-servers',20595,20595),
    'ysoccer': ('ysoccer-servers',24500,24520),
    'flightgear': ('flightgear-servers',5000,5010),
    'mindustry': ('mindustry',6567,6587),
    'hurry-curry': ('hurry-curry-servers',27032,27052),
    'assaultcube': ('assaultcube-servers',28763,28781),
    'xonotic': ('xonotic-servers',26000,26020),
    'red-eclipse': ('red-eclipse-servers',28801,28839),
    'wolfenstein-enemy-territory': ('et',27950,27959),
    'medal-of-honor-allied-assault': ('openmohaa',12203,12222),
    'freedoom': ('freedoom-servers',10666,10686),
    'freeciv': ('freeciv-servers',5556,5576),
    'warzone-2100': ('warzone-2100-servers',2100,2120),
    'hypersomnia': ('hypersomnia',8412,8432),
    'terraria': ('terraria-servers',7870,7890),
    'factorio': ('factorio-servers',34197,34217),
    'unvanquished': ('unvanquished',27965,27975),
    'openra': ('openra-servers',1234,1250),
    'openhv': ('openhv-servers',1255,1270),
    'earth-2140-trilogy': ('earth-2140-servers',1275,1290),
    'rimworld-together': ('rimworld-together-servers',25590,25610),
    'space-station-14': ('space-station-14-servers',1212,1222),
    'triplea': ('triplea-servers',3303,3323),
    'necesse': ('necesse-servers',14160,14180),
    'veloren': ('veloren-servers',14004,14022),
    'barotrauma': ('barotrauma-servers',27220,27238),
    'morrowind': ('morrowind-servers',25565,25585),
    'bombsquad': ('bombsquad-servers',43210,43230),
    'counter-strike-source': ('counter-strike-source-servers',27060,27070),
    'open-fortress': ('open-fortress-servers',27150,27169),
    'goldeneye-source': ('goldeneye-source-servers',27120,27139),
    'deus-ex-goty-edition': ('deus-ex-servers',7790,7850),
    'battlefield-1942-anthology': ('battlefield-1942-anthology-servers',14567,14586),
    'unturned': ('unturned-servers',27075,27099),
    'trackmania': ('trackmania-servers',23520,23538),
    'team-fortress-2': ('team-fortress-2-servers',27015,27025),
    'counter-strike-2': ('counter-strike-2-servers',27030,27040),
    'dont-starve-together': ('dont-starve-together-servers',11020,11041),
    'core-keeper': ('core-keeper-servers',1300,1320),
    're-volt-rvgl': ('rvgl-servers',2310,2330),
}

def select_game(game):
    global GAME, PROFILE, LEGACY_ROOT
    if game not in NATIVE_GAMES:
        raise ValueError('Unsupported native identity profile')
    GAME, PROFILE = game, game + '-unix-v1'
    LEGACY_ROOT = Path('/var/lib/playbound-host') / NATIVE_GAMES[game][0]

def journal_game(server_id):
    file = ROOT / server_id / 'control' / 'migration.json'
    for parent, mode in [(ROOT, 0o711), (ROOT / server_id, 0o711), (file.parent, 0o700)]:
        info = parent.lstat()
        if not stat.S_ISDIR(info.st_mode) or info.st_uid != 0 or stat.S_IMODE(info.st_mode) != mode:
            raise ValueError('Unsafe native profile journal parent')
    fd = os.open(file, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd) as source:
        info = os.fstat(source.fileno())
        if not stat.S_ISREG(info.st_mode) or info.st_uid != 0 or info.st_nlink != 1 or info.st_mode & 0o077 or info.st_size > 4096:
            raise ValueError('Unsafe native profile journal')
        value = json.load(source)
    if value.get('serverId') != server_id:
        raise ValueError('Native profile journal identity mismatch')
    game = value.get('gameSlug', 'teeworlds')
    if game not in NATIVE_GAMES:
        raise ValueError('Unsupported native journal game')
    return game



def trusted_module(name, filename):
    file = Path('/usr/local/libexec') / filename
    info = file.lstat()
    if not stat.S_ISREG(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o022 or info.st_nlink != 1:
        raise ValueError('Untrusted runtime dependency')
    loader = importlib.machinery.SourceFileLoader(name, str(file))
    spec = importlib.util.spec_from_loader(name, loader)
    module = importlib.util.module_from_spec(spec)
    loader.exec_module(module)
    return module


def request(args):
    if len(args) == 2 and args[0] == 'migration' and re.fullmatch(r'[a-f0-9]{24}', args[1]):
        return 'migration', args[1], None, None, None
    if len(args) == 8 and args[0] == 'run-native':
        game = args[4]
        if game not in NATIVE_GAMES or game == 'teeworlds': raise ValueError('Unsupported native runtime')
        select_game(game)
        result = request(['run', *args[1:4], *args[5:]])
        return result
    if len(args) not in (4, 7) or args[0] not in ('run', 'stop', 'status') or not re.fullmatch(r'[a-f0-9]{24}', args[1]) or not re.fullmatch(r'[1-9][0-9]{0,9}', args[2]) or int(args[2]) <= 1 or not re.fullmatch(r'[a-f0-9-]{36}:[0-9]+', args[3]):
        raise ValueError('Invalid runtime identity')
    action, server_id, raw_pid, identity = args[:4]
    if (action == 'run') != (len(args) == 7):
        raise ValueError('Invalid runtime operation')
    extra = None
    if action == 'run':
        if not all(re.fullmatch(r'[1-9][0-9]{0,4}', value) for value in args[4:]):
            raise ValueError('Invalid runtime allocation')
        port, cpu, memory = map(int, args[4:])
        if not NATIVE_GAMES[GAME][1] <= port <= NATIVE_GAMES[GAME][2] or not 250 <= cpu <= 6000 or not 256 <= memory <= (12288 if GAME == 'ark-survival-ascended' else 8192):
            raise ValueError('Unsupported runtime allocation')
        if GAME == 'arma-3' and (port-2402)%6:raise ValueError('Invalid Arma 3 port group')
        if GAME == 'dont-starve-together' and (port-11020)%3:raise ValueError('Invalid DST port triple')
        if GAME == 'core-keeper' and (port-1300)%2:raise ValueError('Invalid Core Keeper port pair')
        if GAME == 'trackmania' and (port-23520)%2:raise ValueError('Invalid Trackmania port pair')
        if GAME == 'unturned' and (port-27075)%3:raise ValueError('Invalid Unturned port triple')
        if GAME == 'barotrauma' and (port-27220)%2:raise ValueError('Invalid Barotrauma port pair')
        if GAME == 'deus-ex-goty-edition' and (port-7790)%3:raise ValueError('Invalid Deus Ex port triple')
        if GAME == 'assaultcube' and port % 2 != 1: raise ValueError('Invalid AssaultCube port pair')
        if GAME == 'veloren' and port % 2: raise ValueError('Invalid Veloren port pair')
        if GAME == 'red-eclipse' and port % 2 != 1: raise ValueError('Invalid Red Eclipse port pair')
        if GAME == 'flightgear' and port % 2: raise ValueError('Invalid FlightGear port stride')
        if GAME == 'supertuxkart' and (port % 2 != 1 or port > 2777): raise ValueError('Invalid SuperTuxKart port pair')
        extra = port, cpu, memory
    return action, server_id, int(raw_pid), identity, extra


def config_bytes(text, port):
    if GAME != 'teeworlds':
        if not isinstance(text,str) or len(text.encode()) > (4259840 if GAME=="openrct2" else 16384): raise ValueError('Invalid native configuration')
        values = json.loads(text)
        if GAME in MANAGED_ROOMS:
            return trusted_module('pb_rooms','playbound-customer-managed-rooms').encode(GAME,port,values)
        if GAME == 'arma-3':
            if port not in (2402,2408,2414,2420) or not isinstance(values,dict) or set(values) != {'name','password','mission','maxPlayers'}:
                raise ValueError('Invalid Arma 3 fields')
            for key in ('name','password'):
                if not isinstance(values[key],str) or not re.fullmatch(r'[^"\\;{}\x00-\x1f\x7f]{0,100}',values[key]):
                    raise ValueError('Invalid Arma 3 text')
            if not values['name'] or type(values['maxPlayers']) is not int or not 2<=values['maxPlayers']<=32:
                raise ValueError('Invalid Arma 3 limits')
            if values['mission'] not in ('MP_COOP_m01.Stratis','MP_COOP_m02.Stratis','MP_COOP_m03.Altis','MP_COOP_m04.Stratis','MP_Warlords_01.Altis'):
                raise ValueError('Invalid Arma 3 mission')
            # Keep the saved mission ID and translate only in the generated config.
            if values['mission'] == 'MP_Warlords_01.Altis':
                values['mission'] = 'MP_Warlords_official_01.Altis'
            return ('hostname="{name}";\npassword="{password}";\nmaxPlayers={maxPlayers};\n'
                    'verifySignatures=2;\nBattlEye=1;\npersistent=0;\n'
                    'class Missions {{ class PlayBound {{ template="{mission}"; difficulty="Regular"; }}; }};\n').format(**values).encode()
        if GAME == 'star-wars-jedi-knight-ii':
            limits = {'maxPlayers':(2,32),'fraglimit':(0,200),'timelimit':(0,180),'capturelimit':(0,99)}
            optional={"g_weaponDisable":[0,65531],"g_duelWeaponDisable":[65531,0],"g_forcePowerDisable":[0,2,32767],"g_saberLocking":[1,0]}
            if not isinstance(values,dict) or set(values)-set(optional)!=set(limits)|{'name','map','g_gametype','g_friendlyFire','rconPassword'}:
                raise ValueError('Invalid Outcast fields')
            if any(type(values[k]) is not int or values[k] not in optional[k] for k in set(values)&set(optional)):
                raise ValueError('Invalid Outcast fields')
            if any(type(values[k]) is not int or not lo<=values[k]<=hi for k,(lo,hi) in limits.items()):
                raise ValueError('Invalid Outcast limits')
            if type(values['g_friendlyFire']) is not bool or type(values['g_gametype']) is not int or values['g_gametype'] not in (0,5):
                raise ValueError('Invalid Outcast rules')
            for k,pattern in [('name',r'[a-zA-Z0-9 ._-]{1,48}'),('rconPassword',r'[A-Za-z0-9_-]{24,64}'),
                              ('map',r'ffa_(?:bespin|deathstar|imperial|ns_hideout|ns_streets|raven|yavin)|duel_(?:bay|carbon|jedi|pit|bespin|hangar|temple|training)|ctf_(?:bespin|imperial|ns_streets|yavin)')]:
                if not isinstance(values[k],str) or not re.fullmatch(pattern,values[k]):raise ValueError('Invalid Outcast '+k)
            return ('set rconpassword "'+values['rconPassword']+'"\n').encode()
        if GAME == 'red-eclipse':
            if not isinstance(values,dict) or set(values) != {'name','maxPlayers','map'} or not isinstance(values['name'],str) or not 1 <= len(values['name']) <= 100 or re.search(r'[\x00-\x1f\x7f"\\;]',values['name']) or type(values['maxPlayers']) is not int or not 2 <= values['maxPlayers'] <= 16 or not isinstance(values['map'],str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,64}',values['map']):
                raise ValueError('Invalid Red Eclipse typed settings')
            return ('serverport '+str(port)+'\nservertype 1\nhttpserver 0\nsv_serverclients '+str(values['maxPlayers'])+'\nsv_serverspectators 1\nsv_defaultmap '+values['map']+'\nsv_serverdesc "'+values['name']+'"\n').encode()
        if GAME == 'arma-cold-war-assault-remastered':
            value = trusted_module('pb_cwr', 'playbound-customer-arma-cwr').settings(text, port)
            return json.dumps({'configuration':value,'port':port}).encode()
        if GAME == 're-volt-rvgl':
            if values != {}: raise ValueError('RVGL settings are not verified')
            return json.dumps({'configuration':{},'port':port}).encode()
        if GAME == 'core-keeper':
            value = trusted_module('pb_corekeeper', 'playbound-customer-corekeeper').settings(text, port)
            return json.dumps({'configuration': value, 'port': port}).encode()
        if GAME in ('ysoccer','flightgear','triplea'):
            if values != {}: raise ValueError('Undeclared YSoccer setting')
            return text.encode()
        if GAME=='dont-starve-together':
            value=trusted_module('pb_dst','playbound-customer-dst').settings(text,port)
            return json.dumps({'configuration':value,'port':port}).encode()
        if GAME=='deus-ex-goty-edition':
            value=trusted_module('pb_deusex','playbound-customer-deusex').settings(text,port)
            return json.dumps({'configuration':value,'port':port}).encode()
        if GAME=='goldeneye-source':
            value=trusted_module('pb_goldeneye','playbound-customer-goldeneye').settings(text,port)
            return json.dumps({'configuration':value,'port':port}).encode()
        if GAME in ('team-fortress-2','counter-strike-2','counter-strike-source','open-fortress'):
            value=trusted_module('pb_source','playbound-customer-source').settings(text,port,GAME)
            return json.dumps({'configuration':value,'port':port,'game':GAME}).encode()
        if GAME=='trackmania':
            value=trusted_module('pb_trackmania','playbound-customer-trackmania').settings(text,port)
            return json.dumps({'configuration':value,'port':port}).encode()
        if GAME=='unturned':
            value=trusted_module('pb_unturned','playbound-customer-unturned').settings(text,port)
            return json.dumps({'configuration':value,'port':port}).encode()
        if GAME=='battlefield-1942-anthology':
            value=trusted_module('pb_battlefield','playbound-customer-battlefield').settings(text,port)
            return json.dumps({'configuration':value,'port':port}).encode()
        if GAME=='bombsquad':
            value=trusted_module('pb_bombsquad','playbound-customer-bombsquad').settings(text,port)
            return json.dumps({'configuration':value,'port':port}).encode()
        if GAME=='morrowind':
            value=trusted_module('pb_morrowind','playbound-customer-morrowind').settings(text,port)
            return json.dumps({'configuration':value,'port':port}).encode()
        if GAME=='barotrauma':
            value=trusted_module('pb_barotrauma','playbound-customer-barotrauma').settings(text,port)
            return json.dumps({'configuration':value,'port':port}).encode()
        if GAME=='veloren':
            value = trusted_module('pb_veloren','playbound-customer-veloren').settings(text,port)
            if port != 14004: value['port'] = port
            return json.dumps(value).encode()
        if GAME=='necesse':
            if not isinstance(values,dict) or set(values)!={'maxPlayers'} or type(values['maxPlayers']) is not int or not 2<=values['maxPlayers']<=64:raise ValueError('Invalid Necesse settings')
            return text.encode()
        if GAME=='space-station-14':
            value=trusted_module('pb_ss14','playbound-customer-ss14').settings(text,port)
            return json.dumps({'configuration':value,'port':port}).encode()
        if GAME=='rimworld-together':
            value=trusted_module('pb_rimworld','playbound-customer-rimworld').settings(text,port)
            return json.dumps({'configuration':value,'port':port}).encode()
        if GAME in ('openra','openhv','earth-2140-trilogy'):
            return json.dumps(trusted_module('pb_openra','playbound-customer-openra').settings(text,GAME)).encode()
        if GAME == 'unvanquished':
            if not isinstance(values,dict) or set(values)!={'name','maxPlayers','botFill','map'} or not isinstance(values['name'],str) or not 1<=len(values['name'])<=100 or re.search(r'[\x00-\x1f\x7f]',values['name']) or not isinstance(values['map'],str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,64}',values['map']):raise ValueError('Invalid Unvanquished text setting')
            if type(values['maxPlayers']) is not int or not 2<=values['maxPlayers']<=64 or type(values['botFill']) is not int or not 0<=values['botFill']<=32:raise ValueError('Invalid Unvanquished limits')
            return text.encode()
        if GAME == 'factorio':
            module=trusted_module('pb_factorio','playbound-customer-factorio-bootstrap')
            values=module.settings(text)
            if values['port']!=port:raise ValueError('Factorio allocated port differs')
            return text.encode()
        if GAME == 'terraria':
            if not isinstance(values,dict) or set(values)!={'name','maxPlayers'} or not isinstance(values['name'],str) or not 1<=len(values['name'])<=48 or re.search(r'[\x00-\x1f\x7f]',values['name']) or type(values['maxPlayers']) is not int or not 2<=values['maxPlayers']<=64:raise ValueError('Invalid Terraria settings')
            return text.encode()
        if GAME == 'hypersomnia':
            if not isinstance(values,dict) or set(values)!={'name','maxPlayers'} or not isinstance(values['name'],str) or not 1<=len(values['name'])<=40 or re.search(r'[\x00-\x1f\x7f]',values['name']) or type(values['maxPlayers']) is not int or not 2<=values['maxPlayers']<=64:raise ValueError('Invalid Hypersomnia settings')
            return json.dumps({'self_update':{'update_on_launch':False},'server_start':{'port':port,'slots':values['maxPlayers']},'server':{'server_name':values['name'],'daily_autoupdate':False,'sync_all_external_arenas_on_startup':False,'arena':'de_cyberaqua'},'num_ranked_servers':0,'num_casual_servers':1}).encode()
        if GAME == 'warzone-2100':
            keys={'name','map','maxPlayers','techLevel','bases','powerLevel','alliances','scavengers','openSpectatorSlots'}
            if not isinstance(values,dict) or set(values)!=keys or not isinstance(values['name'],str) or not 1<=len(values['name'])<=40 or re.search(r'[\x00-\x1f\x7f]',values['name']) or not re.fullmatch(r'[A-Za-z0-9_-]{1,80}',str(values['map'])):raise ValueError('Invalid Warzone text settings')
            for key,low,high in [('maxPlayers',2,8),('techLevel',1,3),('bases',0,2),('powerLevel',0,2),('alliances',0,2),('scavengers',0,2),('openSpectatorSlots',0,10)]:
                if type(values[key]) is not int or not low<=values[key]<=high:raise ValueError('Invalid Warzone number')
            challenge={k:v for k,v in values.items()};challenge.update({'spectatorHost':True,'blindMode':'none'})
            return json.dumps({'locked':{'alliances':True,'scavengers':True,'bases':True},'challenge':challenge}).encode()
        if GAME == 'freeciv':
            if not isinstance(values,dict) or set(values)!={'maxPlayers'} or type(values['maxPlayers']) is not int or not 2<=values['maxPlayers']<=64:raise ValueError('Invalid Freeciv typed settings')
            return ('set maxplayers '+str(values['maxPlayers'])+'\n').encode()
        if GAME == 'freedoom':
            if not isinstance(values,dict) or set(values)!={'name','maxPlayers','map','mode','skill','fragLimit','timeLimit'} or not isinstance(values['name'],str) or not 1<=len(values['name'])<=100 or re.search(r'[\x00-\x1f\x7f"\\;]',values['name']) or not re.fullmatch(r'MAP(?:0[1-9]|[12][0-9]|3[0-2])',str(values['map'])) or values['mode'] not in ('coop','deathmatch','teamplay','ctf','duel','lastmanstanding'):
                raise ValueError('Invalid Zandronum text settings')
            for key,minimum,maximum in [('maxPlayers',2,64),('skill',1,5),('fragLimit',0,100000),('timeLimit',0,100000)]:
                if type(values[key]) is not int or not minimum<=values[key]<=maximum:raise ValueError('Invalid Zandronum number')
            return ('sv_hostname "'+values['name']+'"\nsv_maxplayers '+str(values['maxPlayers'])+'\nsv_maxclients '+str(values['maxPlayers'])+'\nsv_updatemaster false\nsv_broadcast false\nfraglimit '+str(values['fragLimit'])+'\ntimelimit '+str(values['timeLimit'])+'\n'+('' if values['mode']=='coop' else values['mode']+' 1\n')).encode()
        if GAME == 'medal-of-honor-allied-assault':
            if not isinstance(values,dict) or set(values)!={'name','maxPlayers','bots','map'} or not isinstance(values['name'],str) or not 1<=len(values['name'])<=48 or re.search(r'[\x00-\x1f\x7f"\\;]',values['name']) or type(values['maxPlayers']) is not int or not 2<=values['maxPlayers']<=64 or type(values['bots']) is not int or not 0<=values['bots']<=values['maxPlayers'] or not re.fullmatch(r'dm/mohdm[1-7]',str(values['map'])):
                raise ValueError('Invalid OpenMoHAA typed settings')
            return ('set sv_hostname "'+values['name']+'"\nset sv_maxclients '+str(values['maxPlayers'])+'\nset sv_gamespy 0\nset g_gametype 1\nset sv_maxbots '+str(values['bots'])+'\nset sv_minPlayers '+str(values['bots'])+'\n').encode()
        if GAME == 'wolfenstein-enemy-territory':
            if not isinstance(values,dict) or set(values)!={'name','maxPlayers','rconPassword'} or not isinstance(values['name'],str) or not 1<=len(values['name'])<=100 or re.search(r'[\x00-\x1f\x7f"\\;]',values['name']) or type(values['maxPlayers']) is not int or not 2<=values['maxPlayers']<=64 or not re.fullmatch(r'[A-Za-z0-9_-]{24,64}',str(values['rconPassword'])):
                raise ValueError('Invalid ET typed settings')
            return ('set sv_hostname "'+values['name']+'"\nset sv_maxclients '+str(values['maxPlayers'])+'\nset rconpassword "'+values['rconPassword']+'"\nset sv_master1 ""\nset sv_pure 0\nset omnibot_enable 0\nset g_warmup 10\nset g_antilag 0\n').encode()
        if GAME == 'xonotic':
            if not isinstance(values,dict) or set(values)!={'name','maxPlayers','map','gameType','rconPassword','bots','fragLimit','timeLimit'}:
                raise ValueError('Undeclared Xonotic setting')
            if not isinstance(values['name'],str) or not 1<=len(values['name'])<=100 or re.search(r'[\x00-\x1f\x7f"\\;]',values['name']) or not re.fullmatch(r'[A-Za-z0-9_-]{1,64}',str(values['map'])) or not re.fullmatch(r'[A-Za-z0-9_-]{24,64}',str(values['rconPassword'])) or values['gameType'] not in ('dm','tdm','ctf','ca','duel','lms','kh','dom','as','race','cts','nb','ft','ka','inv'):
                raise ValueError('Invalid Xonotic text setting')
            for key,minimum,maximum in [('maxPlayers',2,64),('bots',0,64),('fragLimit',-1,100000),('timeLimit',-1,100000)]:
                if type(values[key]) is not int or not minimum<=values[key]<=maximum:raise ValueError('Invalid Xonotic number')
            if values['bots']>values['maxPlayers']:raise ValueError('Invalid Xonotic bot limit')
            return ('hostname "'+values['name']+'"\nsv_public 0\nrcon_secure 0\nrcon_password "'+values['rconPassword']+'"\nmaxplayers '+str(values['maxPlayers'])+'\ngametype '+values['gameType']+'\nbot_join_empty 1\nminplayers '+str(values['bots'])+'\nfraglimit_override '+str(values['fragLimit'])+'\ntimelimit_override '+str(values['timeLimit'])+'\n').encode()
        if GAME in ('hurry-curry','assaultcube'):
            if not isinstance(values,dict) or set(values) != {'name','maxPlayers'} or not isinstance(values['name'],str) or not 1 <= len(values['name']) <= 40 or re.search(r'[\x00-\x1f\x7f]',values['name']) or type(values['maxPlayers']) is not int or not 2 <= values['maxPlayers'] <= 64:
                raise ValueError('Invalid game typed settings')
            return b'' if GAME == 'assaultcube' else text.encode()
        if GAME == 'mindustry':
            if not isinstance(values,dict) or set(values) != {'name','maxPlayers'} or not isinstance(values['name'],str) or not re.fullmatch(r"[A-Za-z0-9 ._'\-]{1,80}",values['name']) or type(values['maxPlayers']) is not int or not 2 <= values['maxPlayers'] <= 64:
                raise ValueError('Invalid Mindustry typed settings')
            return text.encode()
        if GAME == '0-ad':
            if not isinstance(values,dict) or set(values) != {'map','maxPlayers'} or not isinstance(values['map'],str) or not re.fullmatch(r'(?:random|scenarios|skirmishes)/[A-Za-z0-9_-]{1,64}',values['map']) or type(values['maxPlayers']) is not int or not 2 <= values['maxPlayers'] <= 8:
                raise ValueError('Invalid 0 A.D. typed settings')
            return text.encode()
        if GAME == 'supertuxkart':
            if not isinstance(values,dict) or set(values) != {'name','maxPlayers','mode','difficulty'} or not isinstance(values['name'],str) or not 1 <= len(values['name']) <= 100 or re.search(r'[\x00-\x1f\x7f]',values['name']):
                raise ValueError('Invalid SuperTuxKart settings')
            for key,minimum,maximum in [('maxPlayers',2,12),('mode',0,8),('difficulty',0,3)]:
                if type(values[key]) is not int or not minimum <= values[key] <= maximum: raise ValueError('Invalid SuperTuxKart allocation')
            if values['mode'] not in (0,1,3,4,6,7,8): raise ValueError('Unsupported SuperTuxKart mode')
            return text.encode()
        if GAME == 'battle-for-wesnoth':
            if values != {}: raise ValueError('Undeclared Wesnoth setting')
            return b'versions_accepted="1.18.*"\n'
        if GAME == 'openarena':
            if not isinstance(values,dict) or set(values) != {'maxPlayers','botPlayers','name','rconPassword'}:
                raise ValueError('Undeclared OpenArena setting')
            if type(values['maxPlayers']) is not int or not 2 <= values['maxPlayers'] <= 64 or type(values['botPlayers']) is not int or not 0 <= values['botPlayers'] <= values['maxPlayers']:
                raise ValueError('Invalid OpenArena player limit')
            if not isinstance(values['name'],str) or not 1 <= len(values['name']) <= 100 or re.search(r'[\x00-\x1f\x7f"\\;]',values['name']) or not isinstance(values['rconPassword'],str) or not re.fullmatch(r'[A-Za-z0-9_-]{24,64}',values['rconPassword']):
                raise ValueError('Invalid OpenArena text setting')
            return ('set sv_hostname "' + values['name'] + '"\nset rconpassword "' + values['rconPassword'] + '"\nset sv_maxclients ' + str(values['maxPlayers']) + '\nset sv_master1 ""\nset bot_enable 1\nset bot_minplayers ' + str(values['botPlayers']) + '\n').encode()
        if not isinstance(values,dict) or set(values) != ({'maxPlayers','scoreLimit'} if GAME == 'bzflag' else {'maxPlayers'} if GAME in ('openttd','luanti') else set()):
            raise ValueError('Undeclared native settings')
        for key, maximum in [('maxPlayers',200),('scoreLimit',100)]:
            if key in values and (type(values[key]) is not int or not (2 if key == 'maxPlayers' else 0) <= values[key] <= maximum):
                raise ValueError('Invalid native setting number')
        if GAME in ('openttd','luanti'):
            if values['maxPlayers'] > 64: raise ValueError('Native player limit exceeded')
            if GAME == 'openttd':
                return ('[network]\nmax_clients = ' + str(values['maxPlayers']) + '\n').encode()
            # Root-generated configuration cannot grant a mod HTTP or insecure
            # Lua access. This is defense in depth, not a fix for engine CVEs.
            return ('server_announce = false\nsecure.enable_security = true\nsecure.trusted_mods =\nsecure.http_mods =\nmax_users = ' + str(values['maxPlayers']) + '\n').encode()
        return text.encode()
    if not isinstance(text, str) or len(text.encode('utf-8')) > 16384 or any(char in text for char in '\0\r;'):
        raise ValueError('Invalid Teeworlds configuration')
    values = {}
    numeric = {'sv_port': (port, port), 'sv_register': (0, 0), 'sv_max_clients': (2, 64), 'sv_spectator_slots': (0, 64), 'sv_scorelimit': (0, 100000), 'sv_timelimit': (0, 100000)}
    for line in text.splitlines():
        if not line.strip(): continue
        key, separator, value = line.partition(' ')
        if not separator or key in values or any(ord(char) < 32 or ord(char) == 127 for char in value):
            raise ValueError('Invalid configuration line')
        if key in numeric:
            lo, hi = numeric[key]
            if not re.fullmatch(r'[0-9]+', value) or not lo <= int(value) <= hi: raise ValueError('Invalid configuration number')
        elif key in ('sv_name', 'sv_motd'):
            if not 1 <= len(value) <= 128 or '"' in value or '\\' in value: raise ValueError('Invalid configuration text')
        elif key == 'sv_map':
            if not re.fullmatch(r'[a-zA-Z0-9_-]{1,64}', value): raise ValueError('Invalid map')
        elif key == 'sv_gametype':
            if value not in ('dm', 'tdm', 'ctf'): raise ValueError('Invalid game mode')
        else:
            raise ValueError('Undeclared configuration key')
        values[key] = value
    if values.get('sv_port') != str(port) or values.get('sv_register') != '0' or 'sv_max_clients' not in values:
        raise ValueError('Missing private server configuration')
    return text.encode('utf-8')


def directory(file, uid=0, mode=0o711):
    try:
        file.mkdir(mode=mode)
        os.chown(file, uid, uid)
    except FileExistsError:
        pass
    info = file.lstat()
    if not stat.S_ISDIR(info.st_mode) or info.st_uid != uid or stat.S_IMODE(info.st_mode) != mode:
        raise ValueError('Unsafe runtime directory')


def workspace(server_id, uid):
    for file in [Path('/'), Path('/var'), Path('/var/lib')]:
        info = file.lstat()
        if not stat.S_ISDIR(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o022: raise ValueError('Unsafe runtime ancestor')
    directory(ROOT)
    root = ROOT / server_id
    directory(root)
    directory(root / 'control', mode=0o700)
    directory(root / 'data', uid=uid, mode=0o700)
    return root


def binding_write(root, value):
    temporary = root / 'control' / ('binding-' + str(os.getpid()) + '.tmp')
    try:
        fd = os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
        with os.fdopen(fd, 'w') as handle:
            json.dump(value, handle)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temporary, root / 'control' / 'current.json')
        directory_fd = os.open(root / 'control', os.O_RDONLY | os.O_DIRECTORY)
        try: os.fsync(directory_fd)
        finally: os.close(directory_fd)
    finally:
        temporary.unlink(missing_ok=True)


def binding_read(server_id, pid, identity):
    # All ancestors must remain root-owned, including the non-writable public
    # traversal directories. No caller path is ever opened.
    for file, mode in [(ROOT, 0o711), (ROOT / server_id, 0o711), (ROOT / server_id / 'control', 0o700)]:
        info = file.lstat()
        if not stat.S_ISDIR(info.st_mode) or info.st_uid != 0 or stat.S_IMODE(info.st_mode) != mode: raise ValueError('Unsafe runtime binding')
    fd = os.open(ROOT / server_id / 'control' / 'current.json', os.O_RDONLY | os.O_NOFOLLOW)
    with os.fdopen(fd) as handle:
        info = os.fstat(handle.fileno())
        if not stat.S_ISREG(info.st_mode) or info.st_uid != 0 or info.st_nlink != 1 or info.st_mode & 0o077 or info.st_size > 4096: raise ValueError('Unsafe runtime binding')
        value = json.load(handle)
    if value.get('serverId') != server_id or value.get('gatePid') != pid or value.get('gateIdentity') != identity or value.get('profile') != PROFILE:
        raise ValueError('Runtime binding identity mismatch')
    return value


def scope_path(server_id, pid):
    return Path('/sys/fs/cgroup/system.slice') / f'playbound-customer-{server_id}-{pid}.scope'


def verify_scope(resources, server_id, pid, identity, cpu, memory):
    uid = pwd.getpwnam('playbound').pw_uid
    resources.verify_process(pid, identity, uid)
    scope = scope_path(server_id, pid)
    if (Path('/proc') / str(pid) / 'cgroup').read_text().strip() != '0::/system.slice/' + scope.name: raise ValueError('Gate is not placed')
    quota, period = (scope / 'cpu.max').read_text().split()
    if quota == 'max' or int(quota) * 1000 != cpu * int(period) or (scope / 'memory.max').read_text().strip() != str(memory * 1024 ** 2) or (scope / 'memory.swap.max').read_text().strip() != '0' or (scope / 'pids.max').read_text().strip() != str(resources.allocation(GAME, (cpu, memory))[2]) or (scope / 'memory.oom.group').read_text().strip() != '1': raise ValueError('Runtime allocation differs')
    return scope


def identity_database(uid,gid):
    if type(uid) is not int or type(gid) is not int or uid!=gid or not 40000<=uid<=40255:
        raise ValueError('Invalid private runtime account')
    descriptor=os.memfd_create('pb-runtime-account',os.MFD_CLOEXEC|os.MFD_ALLOW_SEALING)
    try:
        os.write(descriptor,('playbound-runtime:x:'+str(uid)+':'+str(gid)+':Private game runtime:/server:/usr/sbin/nologin\n').encode())
        os.lseek(descriptor,0,os.SEEK_SET)
        fcntl.fcntl(descriptor,fcntl.F_ADD_SEALS,fcntl.F_SEAL_WRITE|fcntl.F_SEAL_GROW|fcntl.F_SEAL_SHRINK|fcntl.F_SEAL_SEAL)
        return descriptor
    except BaseException:
        os.close(descriptor);raise


def dotnet_gc(memory, game):
    # The reserved region range must be a power of two.
    heap = memory * 1024 ** 2 // 4
    region = 1 << (heap * 2 - 1).bit_length()
    return format(heap, 'x'), format(min(region, 1 << ((memory * 1024 ** 2).bit_length() - 1)), 'x')


DOTNET_GC_GAMES=('barotrauma','space-station-14','rimworld-together','openra','openhv','earth-2140-trilogy')

def barotrauma_binds(asset_directory,data):
    # The game derives its base directory from its own location and writes there, so /game-data becomes the private runtime directory with the read-only bundle overlaid entry by entry.
    result=['--bind',str(data/'runtime'),'/game-data']
    for name in sorted(os.listdir(asset_directory)):
        if name in ('serversettings.xml',):continue
        if not re.fullmatch(r'[A-Za-z0-9_+.-]{1,100}',name):raise ValueError('Unsafe Barotrauma asset entry')
        result+=['--ro-bind','/proc/self/fd/'+str(asset_directory)+'/'+name,'/game-data/'+name]
    return result


WORLD_OVERLAYS = {
    'rust': "RustDedicated",
    'palworld': "Pal/Binaries/Linux/PalServer-Linux-Shipping",
    'ark-survival-evolved': "ShooterGame/Binaries/Linux/ShooterGameServer",
    'ark-survival-ascended': "ShooterGame/Binaries/Win64/ArkAscendedServer.exe",
    'enshrouded': "enshrouded_server.exe",
}

def world_mounts(game, asset_directory):
    if game not in WORLD_OVERLAYS:
        return []
    source = '/proc/self/fd/' + str(asset_directory) + '/'
    # AppArmor permits execution only in trusted mounts. Keep config overlays
    # and per-room saves separate from the read-only binaries.
    if game == 'ark-survival-evolved':
        binary = 'ShooterGame/Binaries'
        links = ('Engine', 'linux64', 'steamclient.so', 'libsteamwebrtc.so', 'PackageInfo.bin',
                 'ShooterGame/Config', 'ShooterGame/Content', 'ShooterGame/AssetRegistry.bin',
                 'ShooterGame/ShooterGame.uproject', 'ShooterGame/Saved')
    elif game == 'palworld':
        binary = WORLD_OVERLAYS[game]
        links = ('Engine', 'linux64', 'steamclient.so', 'libsteamwebrtc.so',
                 'DefaultPalWorldSettings.ini', 'Pal/Plugins', 'Pal/Content', 'Pal/Saved',
                 'Pal/Binaries/Linux/steamclient.so')
    elif game == 'rust':
        binary = WORLD_OVERLAYS[game]
        links = ('RustDedicated_Data', 'UnityPlayer.so', 'steam_appid.txt', 'libsteam_api.so',
                 'steamclient.so', 'Bundles', 'cfg', 'server', 'profile.json', 'libdecor-0.so.0',
                 'libdecor-cairo.so')
    else:
        return ['--ro-bind', source + WORLD_OVERLAYS[game], '/tmp/runtime/' + WORLD_OVERLAYS[game]]
    mounts = ['--ro-bind', source + binary, '/runtime/' + binary]
    for item in links:
        mounts.extend(['--symlink', '/tmp/runtime/' + item, '/runtime/' + item])
    return mounts


def command(data, fd, port, memory, engine_fd=None, native_settings=None, seccomp_fd=None, dns_fd=None, assets=(), asset_directory=None, identity_fd=None, python_directory=None, dependency_directory=None, identity_files=(), writable_files=()):
    if GAME == 'arma-cold-war-assault-remastered' and asset_directory is None:
        raise ValueError('Pinned ARMA engine and content required')
    if GAME == 're-volt-rvgl' and (asset_directory is None or seccomp_fd is not None):
        raise ValueError('Pinned RVGL assets and private display handoff required')
    if GAME == 'core-keeper':
        if (seccomp_fd is not None or asset_directory is None
                or len(identity_files) != 2
                or {name for _, name in identity_files} != {'GameID.txt', 'GameInfo.txt'}
                or any(type(descriptor) is not int or descriptor < 3 for descriptor, _ in identity_files)):
            raise ValueError('Pinned Core Keeper assets and identity mounts required')
    target = '/usr/bin/python3' if GAME in MANAGED_ROOMS else {'arma-3':'/game-data/arma3server_x64','star-wars-jedi-knight-ii':'/game-data/linux-amd64/jk2mvded','teeworlds':'/usr/games/teeworlds-server','bzflag':'/usr/games/bzfs','hedgewars':'/usr/lib/hedgewars/bin/hedgewars-server','openttd':'/usr/games/openttd','luanti':'/usr/games/minetestserver','openarena':'/usr/lib/ioquake3/ioq3ded','battle-for-wesnoth':'/usr/games/wesnothd-1.18','supertuxkart':'/usr/games/supertuxkart','0-ad':'/usr/games/pyrogenesis','ysoccer':'/usr/lib/jvm/java-21-openjdk-amd64/bin/java','flightgear':'/engine-native','mindustry':'/usr/lib/jvm/java-21-openjdk-amd64/bin/java','hurry-curry':'/engine-native','assaultcube':'/engine-native','xonotic':'/engine-native','red-eclipse':'/game-data/redeclipse_server_linux','wolfenstein-enemy-territory':'/engine-native','medal-of-honor-allied-assault':'/engine-native','freedoom':'/game-data/zandronum-server','freeciv':'/engine-native','warzone-2100':'/engine-native','hypersomnia':'/engine-native','terraria':'/game-data/TerrariaServer.bin.x86_64','factorio':'/usr/bin/python3','unvanquished':'/game-data/daemonded','openra':'/game-data/OpenRA.Server','openhv':'/game-data/OpenHV.Server','earth-2140-trilogy':'/game-data/OpenE2140','rimworld-together':'/usr/bin/python3','space-station-14':'/usr/bin/python3','triplea':'/game-data/jre/temurin-25/bin/java','necesse':'/game-data/jre/bin/java','veloren':'/usr/bin/python3','barotrauma':'/usr/bin/python3','morrowind':'/usr/bin/python3','bombsquad':'/usr/bin/python3','counter-strike-source':'/usr/bin/python3','open-fortress':'/usr/bin/python3','goldeneye-source':'/usr/bin/python3','deus-ex-goty-edition':'/usr/bin/python3','battlefield-1942-anthology':'/usr/bin/python3','unturned':'/usr/bin/python3','trackmania':'/usr/bin/python3','team-fortress-2':'/usr/bin/python3','counter-strike-2':'/usr/bin/python3','dont-starve-together':'/usr/bin/python3','core-keeper':'/usr/bin/python3','re-volt-rvgl':'/usr/bin/python3','arma-cold-war-assault-remastered':'/usr/bin/python3'}[GAME]
    settings = native_settings or {}
    game_args = [] if GAME in MANAGED_ROOMS else ['-f','server.cfg','sv_port '+str(port)] if GAME == 'teeworlds' else ['-p',str(port)] if GAME == 'hedgewars' else [] if GAME in ('arma-3','star-wars-jedi-knight-ii','openttd','luanti','openarena','battle-for-wesnoth','supertuxkart','0-ad','ysoccer','flightgear','mindustry','hurry-curry','assaultcube','xonotic','red-eclipse','wolfenstein-enemy-territory','medal-of-honor-allied-assault','freedoom','freeciv','warzone-2100','hypersomnia','terraria','factorio','unvanquished','openra','openhv','earth-2140-trilogy','rimworld-together','space-station-14','triplea','necesse','veloren','barotrauma','dont-starve-together','morrowind','team-fortress-2','counter-strike-2','trackmania','unturned','bombsquad','counter-strike-source','open-fortress','goldeneye-source','deus-ex-goty-edition','battlefield-1942-anthology','core-keeper','re-volt-rvgl','arma-cold-war-assault-remastered') else ['-p',str(port),'-offa','-q','-j','+r','+s',str(settings['scoreLimit']),'-mp',str(settings['maxPlayers'])]
    if GAME in MANAGED_ROOMS:
        if asset_directory is None:raise ValueError('Private room assets missing')
        config_bytes(json.dumps(settings),port)
        game_args=['-I','/room-bootstrap.py']
    if GAME == 'arma-3':
        if asset_directory is None: raise ValueError('Missing pinned Arma 3 installation')
        config_bytes(json.dumps(settings),port)
        game_args=['-port='+str(port),'-config=/server/server.cfg','-profiles=/server','-name=server']
    if GAME == 'star-wars-jedi-knight-ii':
        if asset_directory is None:raise ValueError('Missing reviewed Outcast installation')
        config_bytes(json.dumps(settings),port)
        mode={'ctf':7,'duel':3,'ffa':settings['g_gametype']}[settings['map'].split('_')[0]]
        cvars={'dedicated':1,'net_port':port,'fs_basepath':'/game-data','fs_homepath':'/server',
               'sv_hostname':settings['name'],'sv_allowDownload':0,'sv_maxclients':settings['maxPlayers'],
               'g_gametype':mode,'g_friendlyFire':int(settings['g_friendlyFire']),
               'fraglimit':settings['fraglimit'],'timelimit':settings['timelimit'],'capturelimit':settings['capturelimit']}
        for key in ('g_weaponDisable','g_duelWeaponDisable','g_forcePowerDisable','g_saberLocking'):
            if key in settings:cvars[key]=settings[key]
        game_args=[p for key,value in cvars.items() for p in ('+set',key,str(value))]
        game_args+=['+exec','private.cfg','+map',settings['map']]
    if GAME == 'openarena': game_args = ['+set','com_basegame','baseoa','+set','fs_basepath','/usr/lib/openarena-server','+set','fs_homepath','/server','+set','com_legacyprotocol','71','+set','com_protocol','71','+set','dedicated','1','+set','net_port',str(port),'+exec','playbound.cfg','+map','oa_dm1']
    if GAME == 'flightgear': game_args = ['-p',str(port),'-a',str(port+1),'-b','0','-d']
    if GAME in ('openra','openhv','earth-2140-trilogy'):target,game_args=trusted_module('pb_openra','playbound-customer-openra').arguments(settings,port)
    if GAME=='unvanquished':game_args=['-nocrashhandler','-homepath','/server','-pakpath','/game-data/pkg','-set','net_port',str(port),'-set','sv_hostname',settings['name'],'-set','sv_maxclients',str(settings['maxPlayers']),'-set','g_bot_defaultFill',str(settings['botFill']),'+map',settings['map']]
    if GAME=='arma-cold-war-assault-remastered':game_args=['-I','/cwr-bootstrap.py']
    if GAME=='re-volt-rvgl':game_args=['-I','/rvgl-bootstrap.py']
    if GAME=='core-keeper':game_args=['-I','/corekeeper-bootstrap.py']
    if GAME=='dont-starve-together':game_args=['-I','/dst-bootstrap.py']
    if GAME in ('team-fortress-2','counter-strike-2','counter-strike-source','open-fortress'):game_args=['-I','/source-bootstrap.py']
    if GAME=='trackmania':game_args=['-I','/trackmania-bootstrap.py']
    if GAME=='unturned':game_args=['-I','/unturned-bootstrap.py']
    if GAME=='open-fortress':game_args=['-I','/openfortress-bootstrap.py']
    if GAME=='goldeneye-source':game_args=['-I','/goldeneye-bootstrap.py']
    if GAME=='deus-ex-goty-edition':game_args=['-I','/deusex-bootstrap.py']
    if GAME=='battlefield-1942-anthology':game_args=['-I','/battlefield-bootstrap.py']
    if GAME=='bombsquad':game_args=['-I','/bombsquad-bootstrap.py']
    if GAME=='morrowind':game_args=['-I','/morrowind-bootstrap.py']
    if GAME=='barotrauma':game_args=['-I','/barotrauma-bootstrap.py']
    if GAME=='veloren':game_args=['-I','/veloren-bootstrap.py']
    if GAME=='necesse':game_args=['-Xms64m','-Xmx512M','-XX:MaxMetaspaceSize=128m','-XX:ReservedCodeCacheSize=64m','-XX:CompressedClassSpaceSize=64m','-XX:+UseSerialGC','-XX:+DisableAttachMechanism','-XX:+PerfDisableSharedMem','-Duser.home=/server','-jar','/game-data/Server.jar','-nogui','-world','PlayBound','-port',str(port),'-slots',str(settings['maxPlayers']),'-datadir','/server','-pausewhenempty','0']
    if GAME=='triplea':game_args=['-server','-Xms64m','-Xmx512M','-XX:MaxMetaspaceSize=128m','-XX:ReservedCodeCacheSize=64m','-XX:CompressedClassSpaceSize=64m','-XX:+UseSerialGC','-XX:+DisableAttachMechanism','-Djava.awt.headless=true','-Duser.home=/server','-XX:+PerfDisableSharedMem','-XX:ActiveProcessorCount=1','-jar','/game-data/games/triplea/bin/game-headless.jar','-Ptriplea.server=true','-Ptriplea.server.password=']
    if GAME=='space-station-14':game_args=['-I','/ss14-bootstrap.py']
    if GAME=='rimworld-together':game_args=['-I','/rimworld-bootstrap.py']
    if GAME=='factorio':game_args=['-I','/bootstrap.py']
    if GAME=='terraria':game_args=['-port',str(port),'-maxplayers',str(settings['maxPlayers']),'-world','/server/Worlds/world.wld','-autocreate','2','-worldname',settings['name'],'-noupnp']
    if GAME == 'hypersomnia':game_args=['--appimage-extract-and-run','--no-update-on-launch','--dedicated-server','--server-port',str(port),'--appdata-dir','/server']
    if GAME == 'warzone-2100': game_args=['--datadir=/game-data/data','--configdir=/server','--autohost=playbound.json','--gameport='+str(port),'--startplayers=1','--headless','--nosound']
    if GAME == 'freeciv': game_args = ['-p',str(port),'--read','/server/server.cfg','--saves','/server/saves']
    if GAME == 'freedoom': game_args = ['-host','-port',str(port),'-iwad','/game-data/freedoom2.wad','-config','/server/zandronum.ini','-exec','/server/server.cfg','-skill',str(settings['skill']),'+map',settings['map']]
    if GAME == 'medal-of-honor-allied-assault': game_args = ['+set','fs_basepath','/game-data','+set','fs_homepath','/server','+set','net_port',str(port),'+set','dedicated','1','+exec','playbound.cfg','+map',settings['map']]
    if GAME == 'wolfenstein-enemy-territory': game_args = ['+set','fs_basepath','/game-data','+set','fs_homepath','/server','+set','fs_game','legacy','+set','dedicated','1','+set','net_port',str(port),'+exec','playbound.cfg','+map','oasis']
    if GAME == 'xonotic': game_args = ['-xonotic','-basedir','/game-data','-userdir','/server','+port',str(port),'+exec','server.cfg','+map',settings['map']]
    if GAME == 'red-eclipse': game_args = ['-h/server','-sp'+str(port)]
    if GAME == 'assaultcube': game_args = ['-c'+str(settings['maxPlayers']),'-n'+settings['name'],'-f'+str(port),'-m','-H/server/logs/','-W/server/demos/','-A/server/server.cfg','-r/server/server.cfg','-X/server/server.cfg','-B/server/server.cfg','-G/server/server.cfg','-K/server/server.cfg','-g/server/server.cfg','-U/server/vita']
    if GAME == 'hurry-curry': game_args = ['--listen','0.0.0.0:'+str(port),'--server-name',settings['name'],'--max-players',str(settings['maxPlayers']),'--data-dir','/game-data']
    if GAME == 'mindustry': game_args = ['-Xms64m','-Xmx768m','-XX:MaxMetaspaceSize=128m','-XX:ReservedCodeCacheSize=64m','-XX:CompressedClassSpaceSize=64m','-XX:+UseSerialGC','-XX:ActiveProcessorCount=1','-XX:+PerfDisableSharedMem','-Dorg.jline.terminal.dumb=true','-jar','/engine.jar','config name '+settings['name']+',config port '+str(port)+',playerlimit '+str(settings['maxPlayers'])+',host']
    if GAME == 'ysoccer': game_args = ['-Xms64m','-Xmx512m','-XX:MaxMetaspaceSize=128m','-XX:ReservedCodeCacheSize=64m','-XX:CompressedClassSpaceSize=64m','-XX:+UseSerialGC','-XX:ActiveProcessorCount=1','-XX:+PerfDisableSharedMem','-jar','/engine.jar',str(port),str(port)]
    if GAME == '0-ad': game_args = ['-autostart='+settings['map'],'-autostart-host','-autostart-host-players='+str(settings['maxPlayers']),'-autostart-playername=PlayBound Server','-autostart-seed=-1','-autostart-nonvisual','-quickstart','-nosound']
    if GAME == 'supertuxkart': game_args = ['--lan-server='+settings['name'],'--port='+str(port),'--no-graphics','--max-players='+str(settings['maxPlayers']),'--mode='+str(settings['mode']),'--difficulty='+str(settings['difficulty'])]
    if GAME == 'battle-for-wesnoth': game_args = ['-c','/server/server.cfg','-p',str(port)]
    if GAME == 'openttd': game_args = ['-D','0.0.0.0:'+str(port),'-c','/server/server.cfg']
    if GAME == 'luanti': game_args = ['--port',str(port),'--world','/server/world','--gameid','minetest','--config','/server/server.cfg','--logfile','/server/minetest.log']
    # Wine and some native engines reserve more address space than their
    # working sets. Physical RAM is still capped by each room’s cgroup.
    return ['/usr/bin/prlimit', '--as=' + str(max(256 * 1024 ** 3 if GAME in WORLD_ROOMS or GAME in ('renegade-x','firestorm','unfortunate-spacemen') else 16 * 1024 ** 3 if GAME in ('arma-3','core-keeper','alien-swarm-reactive-drop','unturned','factorio') else 128 * 1024 ** 3 if GAME == 'unvanquished' else 4 * 1024 ** 3 if GAME == 'arma-cold-war-assault-remastered' else 1024 ** 3, memory * (3 if GAME in ('openra','openhv','earth-2140-trilogy') else 2) * 1024 ** 2)), '--nofile=8192' if GAME in WORLD_ROOMS or GAME in ('renegade-x','firestorm') else '--nofile=1024', '--core=0', '--', '/usr/bin/bwrap',
            *(['--seccomp', str(seccomp_fd)] if seccomp_fd is not None else []),
            '--unshare-user', '--unshare-pid', '--unshare-ipc', '--unshare-uts', '--unshare-cgroup', '--disable-userns', '--cap-drop', 'ALL', '--die-with-parent',
            # Never bind all of /usr. It holds every game's download-on-demand volume,
            # and bubblewrap would wait for any that is still downloading.
            # Give the synthetic parent its own mount so it can be sealed after setup.
            '--tmpfs', '/usr',
            *[arg for item in ('/usr/bin','/usr/lib','/usr/lib64','/usr/share',
                *(() if GAME in ('arma-3','star-wars-jedi-knight-ii') or GAME in MANAGED_ROOMS else ('/usr/games',))) for arg in ('--ro-bind',item,item)],
            '--remount-ro', '/usr',
            *(['--ro-bind','/usr/local/libexec/playbound-customer-renegade-x','/rx-start.py',
               '--ro-bind','/usr/local/libexec/playbound-customer-rx-assets','/rx-assets.py'] if GAME=='renegade-x' else []),
            *(['--ro-bind','/usr/local/libexec/playbound-customer-firestorm','/firestorm-start.py'] if GAME=='firestorm' else []),
            *(['--ro-bind','/usr/local/libexec/playbound-customer-managed-rooms','/room-bootstrap.py'] if GAME in MANAGED_ROOMS else []),
            '--symlink', 'usr/lib', '/lib', '--symlink', 'usr/lib64', '/lib64', '--symlink', 'usr/bin', '/bin',
            *(['--perms', '0555', '--ro-bind-data', str(engine_fd), '/engine.jar' if GAME in ('ysoccer','mindustry') else '/python/bin/python3.14' if GAME=='bombsquad' else target] if engine_fd is not None else []),
            *(['--ro-bind','/proc/self/fd/'+str(asset_directory),'/game-data/data' if GAME=='xonotic' else '/game-data'] if asset_directory is not None else []),
            *[part for descriptor,target in assets for part in ['--perms','0444','--ro-bind-data',str(descriptor),target]],
            *(['--ro-bind','/usr/local/libexec/playbound-customer-arma-cwr','/cwr-bootstrap.py'] if GAME=='arma-cold-war-assault-remastered' else []),
            *(['--ro-bind','/usr/local/libexec/playbound-customer-factorio-bootstrap','/bootstrap.py'] if GAME=='factorio' else []),
            *(['--ro-bind','/usr/local/libexec/playbound-customer-rimworld-bootstrap','/rimworld-bootstrap.py','--ro-bind','/usr/local/libexec/playbound-customer-rimworld','/rimworld-contract.py'] if GAME=='rimworld-together' else []),
            *(['--ro-bind','/usr/local/libexec/playbound-customer-ss14','/ss14-bootstrap.py'] if GAME=='space-station-14' else []),
            *(['--ro-bind','/usr/local/libexec/playbound-customer-dst','/dst-bootstrap.py'] if GAME=='dont-starve-together' else []),
            *(['--ro-bind','/usr/local/libexec/playbound-cs2-defaults-v1','/cs2-defaults'] if GAME=='counter-strike-2' else []),
            *(['--ro-bind','/usr/local/libexec/playbound-customer-source','/source-bootstrap.py'] if GAME in ('team-fortress-2','counter-strike-2','counter-strike-source','open-fortress') else []),
            *(['--ro-bind','/usr/local/libexec/playbound-customer-trackmania','/trackmania-bootstrap.py'] if GAME=='trackmania' else []),
            *(['--ro-bind','/usr/local/libexec/playbound-customer-unturned','/unturned-bootstrap.py'] if GAME=='unturned' else []),
            *(['--ro-bind','/usr/local/libexec/playbound-customer-openfortress','/openfortress-bootstrap.py','--ro-bind','/usr/local/libexec/playbound-customer-source','/source-contract.py','--ro-bind','/proc/self/fd/'+str(dependency_directory),'/tf2'] if GAME=='open-fortress' else []),
            *(['--ro-bind','/usr/local/libexec/playbound-customer-battlefield','/battlefield-bootstrap.py','--bind',str(data/'settings'),'/game-data/mods/bf1942/settings'] if GAME=='battlefield-1942-anthology' else []),
            *(['--ro-bind','/usr/local/libexec/playbound-customer-bombsquad','/bombsquad-bootstrap.py','--ro-bind','/proc/self/fd/'+str(python_directory)+'/lib','/python/lib'] if GAME=='bombsquad' else []),
            *(['--ro-bind','/usr/local/libexec/playbound-customer-morrowind','/morrowind-bootstrap.py','--ro-bind','/usr/local/libexec/playbound-customer-morrowind-admin.lua','/morrowind-admin.lua'] if GAME=='morrowind' else []),
            *(['--ro-bind','/usr/local/libexec/playbound-customer-barotrauma','/barotrauma-bootstrap.py'] if GAME=='barotrauma' else []),
            *(['--ro-bind','/usr/local/libexec/playbound-customer-veloren','/veloren-bootstrap.py'] if GAME=='veloren' else []),
            *(['--ro-bind','/usr/local/libexec/playbound-customer-corekeeper','/corekeeper-bootstrap.py','--ro-bind','/usr/local/libexec/playbound-customer-display','/display-helper.py'] if GAME=='core-keeper' else []),
            *[part for descriptor, name in identity_files for part in ('--bind','/proc/self/fd/'+str(descriptor),'/game-data/'+name)],
            *(['--ro-bind','/usr/local/libexec/playbound-customer-rvgl','/rvgl-bootstrap.py','--ro-bind','/usr/local/libexec/playbound-customer-display','/display-helper.py'] if GAME=='re-volt-rvgl' else []),
            '--proc', '/proc', '--dev', '/dev', '--size', '2684354560' if GAME in ('unfortunate-spacemen','renegade-x','firestorm') else '1610612736' if GAME=='alien-swarm-reactive-drop' else '1073741824' if GAME in ('ark-survival-ascended','enshrouded') or GAME in ('openra','openhv','earth-2140-trilogy') and settings['family']!='openra' else '268435456' if GAME in ('hypersomnia','rimworld-together','cs2d','soldat') else '67108864', '--tmpfs', '/tmp', '--bind', str(data), '/server', '--ro-bind-data', str(fd), '/server/base/private.cfg' if GAME=='star-wars-jedi-knight-ii' else '/server/baseoa/playbound.cfg' if GAME == 'openarena' else '/server/data/server.cfg' if GAME == 'xonotic' else '/server/servinit.cfg' if GAME == 'red-eclipse' else '/server/legacy/playbound.cfg' if GAME == 'wolfenstein-enemy-territory' else '/server/main/playbound.cfg' if GAME=='medal-of-honor-allied-assault' else '/server/autohost/playbound.json' if GAME=='warzone-2100' else '/server/user/conf.d/50-playbound.json' if GAME=='hypersomnia' else '/server/server.cfg',
            *world_mounts(GAME, asset_directory),
            # The root Steam library is 32-bit. Keep both x64 lookups on the
            # pinned build and isolate BattlEye's launch directory per room.
            *(['--ro-bind','/proc/self/fd/'+str(asset_directory)+'/linux64/steamclient.so','/server/.steam/sdk64/steamclient.so',
               '--size','67108864','--tmpfs','/game-data/battleye',
               '--ro-bind','/proc/self/fd/'+str(asset_directory)+'/battleye/beserver_x64.so','/game-data/battleye/beserver_x64.so'] if GAME=='arma-3' else []),
            *([*barotrauma_binds(asset_directory,data),'--ro-bind','/proc/self/fd/'+str(asset_directory)+'/linux64/steamclient.so','/server/.steam/sdk64/steamclient.so'] if GAME=='barotrauma' else []),
            *(['--ro-bind','/proc/self/fd/'+str(asset_directory),'/runtime','--bind',str(data/'private-cfg'),'/runtime/'+('tf' if GAME=='team-fortress-2' else 'cstrike' if GAME=='counter-strike-source' else 'game/csgo')+'/cfg','--bind',str(data/'private-logs'),'/runtime/'+('tf' if GAME=='team-fortress-2' else 'cstrike' if GAME=='counter-strike-source' else 'game/csgo')+'/logs'] if GAME in ('team-fortress-2','counter-strike-2','counter-strike-source') else []),
            *(['--ro-bind','/proc/self/fd/'+str(asset_directory)+'/linux64/steamclient.so','/server/.steam/sdk64/steamclient.so'] if GAME in ('tf2-classified','team-fortress-2','counter-strike-2','fistful-of-frags') else []),
            *(['--ro-bind','/proc/self/fd/'+str(asset_directory)+'/Packs','/server/runtime/Packs','--tmpfs','/server/runtime/package','--ro-bind','/proc/self/fd/'+str(asset_directory)+'/Packs','/server/runtime/package/Packs','--ro-bind','/proc/self/fd/'+str(asset_directory)+'/TrackmaniaServer','/server/runtime/package/TrackmaniaServer','--symlink','../UserData','/server/runtime/package/UserData','--symlink','../Logs','/server/runtime/package/Logs','--symlink','../CommonData','/server/runtime/package/CommonData'] if GAME=='trackmania' else []),
            *(['--ro-bind','/proc/self/fd/'+str(asset_directory),'/runtime','--bind',str(data),'/runtime/Servers/PlayBound','--bind',str(data),'/game-data/Servers/PlayBound','--ro-bind','/proc/self/fd/'+str(asset_directory)+'/linux64/steamclient.so','/server/.steam/sdk64/steamclient.so'] if GAME=='unturned' else []),
            # Unnamed copies: the game may write to them, and they vanish when it stops.
            *[part for descriptor,destination in writable_files for part in ('--bind-data',str(descriptor),destination)],
            *(trusted_module('pb_rvgl','playbound-customer-rvgl').mounts(asset_directory) if GAME=='re-volt-rvgl' else []),
            *(trusted_module('pb_openfortress','playbound-customer-openfortress').mounts(asset_directory) if GAME=='open-fortress' else []),
            *(['--ro-bind','/etc/alternatives','/etc/alternatives','--ro-bind','/etc/fonts','/etc/fonts','--ro-bind','/etc/ld.so.cache','/etc/ld.so.cache'] if GAME in ('unfortunate-spacemen','renegade-x','firestorm','alien-swarm-reactive-drop') else []),
            *(['--ro-bind','/sys/devices/system/cpu/online','/sys/devices/system/cpu/online','--ro-bind','/sys/devices/system/cpu/present','/sys/devices/system/cpu/present'] + [item for sub in sorted(Path('/sys/devices/system/cpu').glob('cpu[0-9]*/topology')) for item in ('--ro-bind',str(sub),str(sub))] if GAME=='unfortunate-spacemen' else []),
            # Wine resolves through /etc/alternatives; Xvfb needs the font config.
            *(['--ro-bind','/usr/local/libexec/playbound-customer-goldeneye','/goldeneye-bootstrap.py','--ro-bind','/etc/alternatives','/etc/alternatives','--ro-bind','/etc/fonts','/etc/fonts','--ro-bind','/etc/ld.so.cache','/etc/ld.so.cache',*trusted_module('pb_goldeneye','playbound-customer-goldeneye').mounts(asset_directory)] if GAME=='goldeneye-source' else []),
            *(['--ro-bind','/usr/local/libexec/playbound-customer-deusex','/deusex-bootstrap.py','--ro-bind','/etc/alternatives','/etc/alternatives','--ro-bind','/etc/ld.so.cache','/etc/ld.so.cache',*trusted_module('pb_deusex','playbound-customer-deusex').mounts(asset_directory)] if GAME=='deus-ex-goty-edition' else []),
            *(['--ro-bind','/proc/self/fd/'+str(asset_directory)+'/bin/steamclient.so','/server/.steam/sdk32/steamclient.so'] if GAME=='open-fortress' else []),
            *[part for filename in ['/etc/protocols','/etc/services','/etc/hosts','/etc/resolv.conf','/etc/ssl/certs'] if Path(filename).exists() for part in ['--ro-bind',filename,filename]],
            *(['--ro-bind','/etc/java-21-openjdk','/etc/java-21-openjdk'] if GAME == 'mindustry' else []),
            *(['--ro-bind-data', str(dns_fd), '/etc/resolv.conf'] if dns_fd is not None else []),
            *(['--perms','0444','--ro-bind-data', str(identity_fd), '/etc/passwd'] if identity_fd is not None else []),
            '--clearenv', '--setenv', 'PATH', '/usr/bin:/usr/games', '--setenv', 'HOME', '/server', '--setenv', 'XDG_DATA_HOME', '/server', '--setenv', 'XDG_CONFIG_HOME', '/server', '--setenv', 'LANG', 'C.UTF-8', '--chdir', '/server/runtime' if GAME=='barotrauma' else '/game-data' if GAME in ('arma-3','assaultcube','medal-of-honor-allied-assault','freedoom','unvanquished','openra','openhv','earth-2140-trilogy','space-station-14','necesse','red-eclipse') else '/server',
            *(['--setenv','LD_LIBRARY_PATH','/game-data/linux64:/game-data'] if GAME=='arma-3' else []),
            *(['--setenv','LD_LIBRARY_PATH','/game-data/bin64/lib64:/game-data/linux64'] if GAME=='dont-starve-together' else []),
            *(['--setenv','LD_LIBRARY_PATH','/game-data/bin/amd64'] if GAME=='red-eclipse' else []),
            *(['--setenv','LD_LIBRARY_PATH','/game-data/bin'] if GAME=='counter-strike-source' else []),
            *(['--setenv','LD_LIBRARY_PATH','/server/runtime/bin'] if GAME=='open-fortress' else []),
            *(['--setenv','LD_LIBRARY_PATH','/game-data/bin/linux64:/game-data/linux64'] if GAME in ('tf2-classified','team-fortress-2') else []),
            *(['--setenv','LD_LIBRARY_PATH','/game-data/game/bin/linuxsteamrt64:/game-data/game/csgo/bin/linuxsteamrt64'] if GAME=='counter-strike-2' else []),
            *(['--setenv','LD_LIBRARY_PATH','/game-data:/game-data/linux64'] if GAME=='unturned' else []),
            *(['--setenv','LD_LIBRARY_PATH','/python/lib','--setenv','PYTHONDONTWRITEBYTECODE','1','--setenv','BA_DEVICE_NAME',settings['name']] if GAME=='bombsquad' else []),
            *(['--setenv','LD_LIBRARY_PATH','/game-data/lib','--setenv','XDG_CONFIG_HOME','/server/.config'] if GAME=='morrowind' else []),
            *(['--setenv','DOTNET_EnableDiagnostics','0','--setenv','LD_LIBRARY_PATH','/game-data:/game-data/linux64'] if GAME=='barotrauma' else []),
            *(['--setenv','VELOREN_USERDATA','/server/userdata','--setenv','VELOREN_ASSETS','/game-data/assets','--setenv','SDL_VIDEODRIVER','dummy','--setenv','SDL_AUDIODRIVER','dummy'] if GAME=='veloren' else []),
            *(['--setenv','JAVA_HOME','/game-data/jre'] if GAME=='necesse' else []),
            *(['--setenv','JAVA_HOME','/game-data/jre/temurin-25','--setenv','BOT_COMMENT','automated_host','--setenv','BOT_NAME','Bot_PB_'+str(port),'--setenv','BOT_PORT',str(port),'--setenv','BOT_LOBBY_URI','https://prod.triplea-game.org','--setenv','MAPS_FOLDER','/server/downloadedMaps'] if GAME=='triplea' else []),
            *(['--setenv','DOTNET_ROOT','/usr/lib/dotnet','--setenv','DOTNET_EnableDiagnostics','0'] if GAME=='space-station-14' else []),
            *(['--setenv','DOTNET_EnableDiagnostics','0','--setenv','DOTNET_BUNDLE_EXTRACT_BASE_DIR','/tmp/dotnet'] if GAME=='rimworld-together' else []),
            *(['--setenv','DOTNET_EnableDiagnostics','0'] if GAME in ('openra','openhv','earth-2140-trilogy') else []),
            *(['--setenv','DOTNET_GCHeapHardLimit',dotnet_gc(memory,GAME)[0],'--setenv','DOTNET_GCRegionRange',dotnet_gc(memory,GAME)[1]] if GAME in DOTNET_GC_GAMES else []),
            *(['--setenv','MONO_IOMAP','all','--setenv','LD_LIBRARY_PATH','/game-data/lib64'] if GAME=='terraria' else []),
            *(['--setenv','LD_LIBRARY_PATH','/game-data/lib:/game-data/lib/x86_64-linux-gnu','--setenv','FREECIV_DATA_PATH','/game-data/share/freeciv'] if GAME=='freeciv' else []),
            *(['--setenv', 'PLAYBOUND_STK_DISCOVERY_PORT', str(port+1)] if GAME == 'supertuxkart' else []),
            '--', target, *game_args]


def verify_supervisor_scope(scope):
    if Path('/proc/self/cgroup').read_text().strip() != '0::/system.slice/' + scope.name:
        raise ValueError('Supervisor did not inherit the fenced scope')


# 32-bit engines that open sockets through the socketcall multiplexer. They run inside
# the enforced per-UID AppArmor profile, which keeps Unix sockets to same-label peers.
GUARDED_X86_GAMES = ('renegade-x','firestorm','unfortunate-spacemen','alien-swarm-reactive-drop','unreal-tournament','no-more-room-in-hell','pirates-vikings-and-knights-ii','pre-fortress-2','dystopia','soldat','cs2d','counter-strike-source', 'open-fortress', 'battlefield-1942-anthology', 'goldeneye-source', 'deus-ex-goty-edition')
# Games that use the private-display profile. It admits AF_UNIX stream sockets and
# datagram pairs inside the enforced per-UID AppArmor profile. Valheim, ARK,
# Rust and Palworld need the pairs for Steam networking without a display.
PRIVATE_DISPLAY_GAMES = ('core-keeper','re-volt-rvgl','valheim','ark-survival-evolved','rust','palworld','unturned','counter-strike-2')
# Native engines that need AF_UNIX stream sockets (Daemon's singleton socket), admitted
# only inside the same enforced per-UID AppArmor profile. The 64-bit Wine worlds need
# them too: wine64 reaches its own wineserver over a stream socket and exits without it.
GUARDED_STREAM_GAMES = ('unvanquished','enshrouded','ark-survival-ascended')


def self_test_port(game, port):
    # Project Zomboid probes both DefaultPort and UDPPort during RakNet startup.
    if game == 'project-zomboid':
        return (port, port + 1)
    return port if game in ('morrowind', 'arma-cold-war-assault-remastered', 'rust') else None


def private_display_handoff(arguments, uid, entry_fd, source_fd, guarded_x86=False, guarded_streams=False):
    """Internal root-built command; identity is dropped by Popen before exec."""
    policy = trusted_module('pb_display_policy', 'playbound-customer-display-policy')
    label = policy.verify_enforced(uid)
    entry = trusted_module('pb_display_entry', 'playbound-customer-display-entry')
    entry.verify_source(entry_fd)
    entry.verify_source(source_fd)
    position = arguments.index('/usr/bin/bwrap')
    if '--seccomp' in arguments[:arguments.index('--', position)]:
        raise ValueError('Display filter must be constructed after identity drop')
    return ['/usr/bin/aa-exec', '-p', label, '--', *arguments[:position],
            '/usr/bin/python3', '-I', '/proc/self/fd/'+str(entry_fd), str(source_fd),
            *(['--guarded-x86'] if guarded_x86 else ['--guarded-streams'] if guarded_streams else []),
            *arguments[position+1:]]


def legacy_control_commands(binding):
    """Reconstruct only reviewed graceful commands from an existing binding.

    No caller-selected argv or executable is accepted. This is a read-only
    recovery path; the root-owned persistent binding is never rewritten.
    """
    profile = binding['profile']
    fixed = {
        'core-keeper-unix-v1': ['/usr/bin/python3','-I','/corekeeper-bootstrap.py'],
        'veloren-unix-v1': ['/usr/bin/python3','-I','/veloren-bootstrap.py'],
        'factorio-unix-v1': ['/usr/bin/python3','-I','/bootstrap.py'],
        'unturned-unix-v1': ['/usr/bin/python3','-I','/unturned-bootstrap.py'],
    }
    if profile in fixed:
        commands = [fixed[profile]]
        if profile == 'veloren-unix-v1': commands.append(['/game-data/veloren-server-cli'])
        if profile == 'factorio-unix-v1':
            port = binding.get('socketBindPort')
            if type(port) is not int or not 34197 <= port <= 34217:
                raise ValueError('Legacy Factorio port is missing')
            commands.append(trusted_module('pb_factorio','playbound-customer-factorio-bootstrap').server_args({'port':port}))
        if profile == 'unturned-unix-v1':
            commands.append(trusted_module('pb_unturned','playbound-customer-unturned').arguments())
        return commands
    # Terraria runs the engine directly with typed, positional settings. Read
    # its original wrapper argv, never an arbitrary descendant's suggested argv.
    if profile != 'terraria-unix-v1':
        raise ValueError('Legacy graceful profile requires re-enrollment')
    wrapper = binding['gamePid']
    if game_identity(wrapper) != binding['gameIdentity']:
        raise ValueError('Sandbox wrapper identity changed')
    with (Path('/proc')/str(wrapper)/'cmdline').open('rb') as source:
        raw = source.read(16385)
    if len(raw) > 16384 or not raw.endswith(b'\0'):
        raise ValueError('Invalid legacy wrapper command')
    args = [part.decode('utf-8') for part in raw[:-1].split(b'\0')]
    if not args or args[0] != '/usr/bin/bwrap':
        raise ValueError('Legacy wrapper is not bubblewrap')
    command = args[args.index('--')+1:]
    if (len(command) != 12 or command[0] != '/game-data/TerrariaServer.bin.x86_64'
            or command[1:2] != ['-port'] or command[3:4] != ['-maxplayers']
            or command[5:10] != ['-world','/server/Worlds/world.wld','-autocreate','2','-worldname']
            or command[11] != '-noupnp'):
        raise ValueError('Unrecognized legacy Terraria command')
    port, slots, name = command[2], command[4], command[10]
    if (not re.fullmatch(r'[0-9]+',port) or not 7870 <= int(port) <= 7890
            or int(port) != binding.get('socketBindPort')
            or not re.fullmatch(r'[0-9]+',slots) or not 2 <= int(slots) <= 64
            or not 1 <= len(name) <= 64 or re.search(r'[\x00-\x1f\x7f]',name)):
        raise ValueError('Invalid legacy Terraria settings')
    if game_identity(wrapper) != binding['gameIdentity']:
        raise ValueError('Sandbox wrapper identity changed')
    return [command]


def stop_runtime(server_id, pid, identity):
    binding=binding_read(server_id, pid, identity)
    try:
        if game_identity(pid) != identity: raise ValueError('Gate PID was reused')
    except FileNotFoundError:
        pass  # The root binding still identifies an orphaned scope.
    scope = scope_path(server_id, pid)
    graceful_profiles = {
        **{key+'-unix-v1': (signal.SIGINT, 45) for key in WORLD_ROOMS},
        'valheim-unix-v1': (signal.SIGINT, 30),
        'terraria-unix-v1': (signal.SIGINT, 8),
        'factorio-unix-v1': (signal.SIGINT, 8),
        'veloren-unix-v1': (signal.SIGTERM, 8),
        'arma-cold-war-assault-remastered-unix-v1': (signal.SIGTERM, 8),
        # Display supervisors allow 10s for the engine, 2s to reap a killed
        # engine, then up to 5s for Xvfb. Do not cut that cleanup short at 8s.
        # This does not enroll either game in the independent runtime allowlist.
        'core-keeper-unix-v1': (signal.SIGTERM, 20),
        're-volt-rvgl-unix-v1': (signal.SIGTERM, 20),
        # Saves the world and exits in about a second.
        'unturned-unix-v1': (signal.SIGTERM, 20),
    }
    if isinstance(binding,dict) and binding.get('profile') in graceful_profiles and scope.exists():
        stop_signal, stop_timeout = graceful_profiles[binding['profile']]
        if 'controlPid' not in binding and 'controlIdentity' not in binding:
            commands = legacy_control_commands(binding)
            game_pid, control_identity = scoped_command_identity(
                binding['gamePid'], binding['gameIdentity'], binding['uid'],
                scope, commands[0], commands[1:])
        elif 'controlPid' not in binding or 'controlIdentity' not in binding:
            raise ValueError('Incomplete graceful control identity')
        else:
            game_pid, control_identity = binding['controlPid'], binding['controlIdentity']
        try:
            descriptor=os.pidfd_open(game_pid)
        except ProcessLookupError:descriptor=None
        if descriptor is not None:
            try:
                if game_identity(game_pid)!=control_identity or (Path('/proc')/str(game_pid)).stat().st_uid!=binding['uid'] or (Path('/proc')/str(game_pid)/'cgroup').read_text().strip()!='0::/system.slice/'+scope.name:raise ValueError('Graceful stop identity changed')
                signal.pidfd_send_signal(descriptor,stop_signal)
            except (FileNotFoundError,ProcessLookupError):pass
            finally:os.close(descriptor)
            deadline=time.monotonic()+stop_timeout
            while time.monotonic()<deadline:
                try:
                    if 'populated 0' in (scope/'cgroup.events').read_text().splitlines():return {'stopped':True,'graceful':True}
                except FileNotFoundError:return {'stopped':True,'graceful':True}
                time.sleep(.05)
    # A root-owned binding authorizes this exact scope even after the gate exits.
    # The agent cannot create or replace bindings, cgroups or their controls.
    if scope.exists():
        (scope / 'cgroup.kill').write_text('1')
    deadline = time.monotonic() + 2
    while scope.exists():
        try:
            if 'populated 0' in (scope / 'cgroup.events').read_text().splitlines(): break
        except FileNotFoundError:
            break
        if time.monotonic() >= deadline: raise ValueError('Runtime scope did not empty')
        time.sleep(0.02)
    return {'stopped': True}


def game_identity(pid):
    text = (Path('/proc') / str(pid) / 'stat').read_text()
    return Path('/proc/sys/kernel/random/boot_id').read_text().strip() + ':' + text[text.rfind(')') + 2:].split()[19]


def scoped_command_identity(wrapper_pid, wrapper_identity, uid, scope, expected_command, additional_commands=()):
    """Find only the root-built command below its exact live sandbox wrapper.

    expected_command is internal root-built argv, never a request field. Keep
    wrapper liveness separate from the command which must receive graceful stop.
    """
    commands = [expected_command,*additional_commands]
    if any(not command or not all(isinstance(value,str) for value in command) for command in commands):
        raise ValueError('Trusted supervisor command required')
    encoded_commands = [[part.encode() for part in command] for command in commands]
    expected_group = '0::/system.slice/'+scope.name
    deadline = time.monotonic()+10
    while time.monotonic() < deadline:
        if game_identity(wrapper_pid) != wrapper_identity:
            raise ValueError('Sandbox wrapper identity changed')
        pending = [wrapper_pid]
        seen = set()
        while pending:
            current = pending.pop(0)
            if current in seen:
                continue
            seen.add(current)
            if len(seen) > 128:
                raise ValueError('Sandbox process tree exceeds task policy')
            directory = Path('/proc')/str(current)
            try:
                identity = game_identity(current)
                if directory.stat().st_uid != uid or (directory/'cgroup').read_text().strip() != expected_group:
                    raise ValueError('Sandbox process identity or scope changed')
                with (directory/'cmdline').open('rb') as source:
                    raw = source.read(16385)
                if current != wrapper_pid and len(raw) <= 16384 and raw.rstrip(b'\0').split(b'\0') in encoded_commands:
                    if game_identity(current) != identity:
                        raise ValueError('Supervisor PID was reused')
                    return current, identity
                children = (directory/'task'/str(current)/'children').read_text().split()
                if len(children) > 128:
                    raise ValueError('Sandbox process tree exceeds task policy')
                pending.extend(int(value) for value in children)
            except (FileNotFoundError,ProcessLookupError):
                continue
        time.sleep(.05)
    raise ValueError('Sandbox supervisor did not appear')


def runtime_status(resources, server_id, pid, identity):
    value = binding_read(server_id, pid, identity)
    try:
        resources.verify_process(pid, identity, pwd.getpwnam('playbound').pw_uid)
        resources.verify_process(value['gamePid'], value['gameIdentity'], value['uid'])
        expected = '0::/system.slice/' + scope_path(server_id, pid).name
        if (Path('/proc') / str(value['gamePid']) / 'cgroup').read_text().strip() != expected: raise ValueError('Game scope changed')
        # Legacy bindings remain readable until explicit adoption. A binding
        # which declares a control identity must prove both halves are live;
        # the surviving sandbox wrapper alone is not a healthy controller.
        if 'controlPid' in value or 'controlIdentity' in value:
            control_pid = value['controlPid']
            control_identity = value['controlIdentity']
            if type(control_pid) is not int or control_pid <= 0 or not isinstance(control_identity, str) or not control_identity:
                raise ValueError('Invalid control identity')
            resources.verify_process(control_pid, control_identity, value['uid'])
            if (Path('/proc') / str(control_pid) / 'cgroup').read_text().strip() != expected:
                raise ValueError('Control scope changed')
        network_profile = migration_network_profile(server_id, value['uid'])
        if value.get('networkProfile') != network_profile:
            raise ValueError('Runtime network profile changed')
        if network_profile:
            network = trusted_module('pb_network', 'playbound-customer-network-check')
            network.attached_filters(scope_path(server_id, pid))
        if value.get('hostNetworkGuard') != 'host-egress-v1': raise ValueError('Native host guard is missing')
        guard = trusted_module('pb_host_guard', 'playbound-customer-host-network')
        guard.verify(value['uid'])
        binder = trusted_module('pb_bind', 'playbound-customer-bind-policy')
        if binder.program_ids(scope_path(server_id,pid)) != value.get('bindPrograms'): raise ValueError('Native bind program identities changed')
        value['running'] = True
    except Exception:
        value['running'] = False
    return value


def migration_ready(server_id, uid, allow_pending=False):
    """Incomplete or rolled-back data transactions must never launch a game."""
    root = ROOT / server_id
    for directory, mode in [(ROOT, 0o711), (root, 0o711), (root / 'control', 0o700)]:
        try:
            info = directory.lstat()
        except FileNotFoundError:
            return False
        if not stat.S_ISDIR(info.st_mode) or info.st_uid != 0 or stat.S_IMODE(info.st_mode) != mode:
            raise ValueError('Unsafe migration parent')
    file = root / 'control' / 'migration.json'
    try:
        fd = os.open(file, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    except FileNotFoundError:
        return False
    with os.fdopen(fd) as handle:
        info = os.fstat(handle.fileno())
        if not stat.S_ISREG(info.st_mode) or info.st_uid != 0 or info.st_nlink != 1 or info.st_mode & 0o077 or info.st_size > 4096:
            raise ValueError('Unsafe migration journal')
        value = json.load(handle)
    if not allow_pending and value.get('profileTransition', {}).get('state') == 'pending':
        raise ValueError('Runtime enrollment transition is incomplete')
    data = (root / 'data').lstat()
    if value.get('gameSlug', 'teeworlds') != GAME or value.get('version') != 1 or value.get('serverId') != server_id or value.get('phase') != 'active' or value.get('uid') != uid or not stat.S_ISDIR(data.st_mode) or data.st_uid != uid or value.get('activationInode') != [data.st_dev, data.st_ino]:
        raise ValueError('Customer migration is not ready')
    source = LEGACY_ROOT / (server_id[-16:] if GAME=='wolfenstein-enemy-territory' else 'pb-'+server_id[-8:] if GAME=='medal-of-honor-allied-assault' else 'pb-'+server_id)
    seal = source.lstat()
    if not stat.S_ISDIR(seal.st_mode) or seal.st_uid != 0 or stat.S_IMODE(seal.st_mode) != 0o700 or value.get('sealedSourceInode') != [seal.st_dev, seal.st_ino]:
        raise ValueError('Legacy migration seal changed')
    return True


def migration_network_profile(server_id, uid):
    if not migration_ready(server_id, uid):
        return None
    fd = os.open(ROOT / server_id / 'control' / 'migration.json', os.O_RDONLY | os.O_NOFOLLOW)
    with os.fdopen(fd) as handle:
        value = json.load(handle)
    profile = value.get('networkProfile')
    if profile not in (None, 'public-game-v1'):
        raise ValueError('Unsupported customer network profile')
    return profile


def decode_rental_token(envelope, server_id, game):
    """Open only the sealed token for this game and customer room."""
    import base64
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import padding
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    try:
        if game not in ('unfortunate-spacemen','unturned','dont-starve-together') + WORLD_PASSWORDS or not isinstance(envelope,str) or len(envelope)>6500:
            raise ValueError()
        raw=base64.b64decode(envelope,validate=True)
        key=serialization.load_pem_private_key(Path('/etc/playbound-network/rental-token.pem').read_bytes(),password=None)
        label=(game+':'+server_id).encode()
        aes=key.decrypt(raw[:384],padding.OAEP(mgf=padding.MGF1(hashes.SHA256()),algorithm=hashes.SHA256(),label=label))
        token=AESGCM(aes).decrypt(raw[384:396],raw[396:],label).decode('ascii')
        if not re.fullmatch(r'[A-Za-z0-9_-]{8,32}' if game in WORLD_PASSWORDS else r'[a-fA-F0-9]{32}' if game=='unfortunate-spacemen' else r'[a-fA-F0-9]{20,64}' if game=='unturned' else r'[!-~]{1,4096}',token):
            raise ValueError()
        return token
    except Exception:
        raise ValueError('Private server token unavailable. Save it again in My Servers.') from None

def run_runtime(identities, resources, server_id, pid, identity, extra, text):
    port, cpu, memory = extra
    # Opaque until the scope and caller have been authenticated.
    sealed = None
    if GAME in ('unfortunate-spacemen','unturned','dont-starve-together') + WORLD_PASSWORDS:
        data = json.loads(text)
        sealed = data.pop('sealedToken',None)
        text = json.dumps(data)
    if GAME in WORLD_PASSWORDS + ('unfortunate-spacemen',) and sealed is None:
        raise ValueError('Private world password required')
    config = config_bytes(text, port)
    resources.verify_caller(pid, pwd.getpwnam('playbound').pw_uid)
    scope = verify_scope(resources, server_id, pid, identity, cpu, memory)
    if sealed is not None:
        payload = json.loads(config)
        settings = payload[2] if GAME in WORLD_PASSWORDS + ('unfortunate-spacemen',) else payload
        settings['privateToken'] = decode_rental_token(sealed,server_id,GAME)
        config = json.dumps(payload).encode()
    if GAME in MANAGED_ROOMS or GAME in ('arma-3','star-wars-jedi-knight-ii', 'factorio', 'terraria', 'xonotic', 'counter-strike-2', 'counter-strike-source', 'team-fortress-2', 'barotrauma', 'necesse', 'space-station-14', 'rimworld-together', 'core-keeper', 'open-fortress', 'hypersomnia', 'unvanquished', 'red-eclipse', 'triplea', 'veloren', 'dont-starve-together', 'unturned', 'openra', 'openhv', 'earth-2140-trilogy'):
        fresh=trusted_module('pb_fresh_cwr','playbound-customer-fresh-cwr')
        if fresh.fresh_candidate(server_id,legacy=LEGACY_ROOT):
            fresh.initialize(server_id,sys.modules[__name__],identities,GAME)
    if GAME == 'arma-cold-war-assault-remastered':
        fresh = trusted_module('pb_fresh_cwr', 'playbound-customer-fresh-cwr')
        if fresh.fresh_candidate(server_id):
            fresh.initialize(server_id, sys.modules[__name__], identities)
    if GAME == 're-volt-rvgl':
        fresh = trusted_module('pb_fresh_rvgl', 'playbound-customer-fresh-rvgl')
        if fresh.fresh_candidate(server_id):
            fresh.initialize(server_id, sys.modules[__name__], identities)
    if journal_game(server_id) != GAME: raise ValueError('Runtime game differs from activated data')
    account = identities.ensure_identity(server_id)
    if not migration_ready(server_id, account['uid']): raise ValueError('Customer data migration is required')
    root = workspace(server_id, account['uid'])
    lock = os.open(root / 'control' / 'runtime.lock', os.O_RDWR | os.O_CREAT | os.O_NOFOLLOW, 0o600)
    try:
        identities.secure_stat(os.fstat(lock))
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        if not migration_ready(server_id, account['uid']): raise ValueError('Customer data migration is required')
        fd = os.memfd_create('pb-server-config', os.MFD_CLOEXEC | os.MFD_ALLOW_SEALING)
        child = None
        engine_fd = None
        assets = []
        asset_directory = None
        python_directory = None
        dependency_directory = None
        identity_fd = None
        seccomp_fd = None
        dns_fd = None
        host_guard = None
        guard_installed = False
        identity_files = []
        writable_files = []
        display_entry_fd = None
        display_source_fd = None
        try:
            if GAME=='star-wars-jedi-knight-ii':
                directory(root/'data'/'base',uid=account['uid'],mode=0o700)
            if GAME == 'core-keeper':
                corekeeper = trusted_module('pb_corekeeper', 'playbound-customer-corekeeper')
                trusted_module('pb_display', 'playbound-customer-display')
                identity_files = corekeeper.identity_mounts(root/'data', account['uid'])
            if GAME == 're-volt-rvgl':
                rvgl = trusted_module('pb_rvgl','playbound-customer-rvgl')
                trusted_module('pb_display','playbound-customer-display')
                for name in ('runtime', *('runtime/'+name for name in rvgl.PRIVATE_DIRECTORIES)):
                    directory(root/'data'/name,uid=account['uid'],mode=0o700)
            if GAME=='dont-starve-together':trusted_module('pb_dst','playbound-customer-dst')
            if GAME in ('team-fortress-2','counter-strike-2','counter-strike-source','open-fortress'):
                trusted_module('pb_source','playbound-customer-source')
                for name in ('private-cfg','private-logs','.steam','.steam/sdk64'):
                    directory(root/'data'/name,uid=account['uid'],mode=0o700)
            if GAME=='trackmania':
                trusted_module('pb_trackmania','playbound-customer-trackmania')
                for name in ('runtime','runtime/Packs'):
                    directory(root/'data'/name,uid=account['uid'],mode=0o700)
            if GAME=='unturned':
                trusted_module('pb_unturned','playbound-customer-unturned')
                for name in ('.steam','.steam/sdk64'):
                    directory(root/'data'/name,uid=account['uid'],mode=0o700)
            if GAME=='deus-ex-goty-edition':
                trusted_module('pb_deusex','playbound-customer-deusex')
                for name in ('room','room/System','room/Save','room/CoopSave','room/Cache','wineprefix'):
                    directory(root/'data'/name,uid=account['uid'],mode=0o700)
            if GAME=='goldeneye-source':
                trusted_module('pb_goldeneye','playbound-customer-goldeneye')
                for name in ('runtime','runtime/gesource','runtime/gesource/maps','runtime/gesource/maps/graphs','runtime/gesource/python','wineprefix'):
                    directory(root/'data'/name,uid=account['uid'],mode=0o700)
            if GAME=='open-fortress':
                trusted_module('pb_openfortress','playbound-customer-openfortress')
                for name in ('runtime','runtime/bin','runtime/open_fortress','runtime/open_fortress/bin','runtime/open_fortress/maps','runtime/open_fortress/maps/graphs','.steam/sdk32'):
                    directory(root/'data'/name,uid=account['uid'],mode=0o700)
            if GAME=='battlefield-1942-anthology':
                trusted_module('pb_battlefield','playbound-customer-battlefield')
                for name in ('settings','logs'):
                    directory(root/'data'/name,uid=account['uid'],mode=0o700)
            if GAME=='bombsquad':trusted_module('pb_bombsquad','playbound-customer-bombsquad')
            if GAME=='morrowind':
                trusted_module('pb_morrowind','playbound-customer-morrowind')
                hook=Path('/usr/local/libexec/playbound-customer-morrowind-admin.lua').lstat()
                if not stat.S_ISREG(hook.st_mode) or hook.st_uid!=0 or hook.st_nlink!=1 or hook.st_mode&0o022 or not 1<=hook.st_size<=262144:raise ValueError('Untrusted TES3MP admin hook')
            if GAME=='barotrauma':
                trusted_module('pb_barotrauma','playbound-customer-barotrauma')
                for name in ('runtime','runtime/Data','runtime/Data/Multiplayer','runtime/Data/Saves','runtime/ServerLogs','.steam','.steam/sdk64'):
                    directory(root/'data'/name,uid=account['uid'],mode=0o700)
            if GAME=='veloren':trusted_module('pb_veloren','playbound-customer-veloren')
            if GAME=='triplea':directory(root/'data'/'downloadedMaps',uid=account['uid'],mode=0o700)
            if GAME=='space-station-14':trusted_module('pb_ss14','playbound-customer-ss14')
            if GAME=='rimworld-together':
                trusted_module('pb_rimworld','playbound-customer-rimworld')
                trusted_module('pb_rimworld_bootstrap','playbound-customer-rimworld-bootstrap')
            if GAME=='factorio':
                trusted_module('pb_factorio','playbound-customer-factorio-bootstrap')
                directory(root/'data'/'saves',uid=account['uid'],mode=0o700)
            if GAME=='xonotic':directory(root/'data'/'data',uid=account['uid'],mode=0o700)
            if GAME=='terraria':directory(root/'data'/'Worlds',uid=account['uid'],mode=0o700)
            if GAME == 'hypersomnia':
                for name in ('user','user/conf.d'):directory(root/'data'/name,uid=account['uid'],mode=0o700)
            if GAME == 'warzone-2100':
                directory(root/'data'/'autohost',uid=account['uid'],mode=0o700)
            if GAME == 'freeciv':
                directory(root/'data'/'saves',uid=account['uid'],mode=0o700)
            if GAME in WORLD_ROOMS or GAME in ('freedoom','arma-3'):
                identity_fd=identity_database(account['uid'],account['gid'])
            if GAME == 'freedoom':
                for name in ('.config','.config/zandronum','saves'):
                    directory(root/'data'/name,uid=account['uid'],mode=0o700)
            if GAME == 'assaultcube':
                for name in ('logs','demos'):
                    directory(root/'data'/name,uid=account['uid'],mode=0o700)
            if os.write(fd, config) != len(config): raise ValueError("Incomplete configuration")
            os.lseek(fd, 0, os.SEEK_SET)
            fcntl.fcntl(fd, fcntl.F_ADD_SEALS, fcntl.F_SEAL_WRITE | fcntl.F_SEAL_GROW | fcntl.F_SEAL_SHRINK | fcntl.F_SEAL_SEAL)
            verify_scope(resources, server_id, pid, identity, cpu, memory)
            verify_supervisor_scope(scope)
            network_profile = migration_network_profile(server_id, account['uid'])
            if network_profile:
                network = trusted_module('pb_network', 'playbound-customer-network-check')
                network.apply_current_scope()
            migration = trusted_module('pb_migration', 'playbound-customer-data-migration')
            migration.quiescent(account['uid'])
            host_guard = trusted_module('pb_host_guard', 'playbound-customer-host-network')
            host_guard.install(account['uid'], self_udp=self_test_port(GAME, port))
            guard_installed = True
            binder = trusted_module('pb_bind', 'playbound-customer-bind-policy')
            bind_programs = binder.apply_current(port,stk_discovery=True) if GAME == 'supertuxkart' else binder.apply_current(port,flightgear_status=True) if GAME == 'flightgear' else binder.apply_current(port,assaultcube_query=True) if GAME == 'assaultcube' else binder.apply_current(port,auxiliary_profile=GAME) if (GAME in MANAGED_ROOMS and GAME != 'sonic-robo-blast-2-kart') or GAME in ('veloren','barotrauma','dont-starve-together','team-fortress-2','counter-strike-2','trackmania','unturned','counter-strike-source','open-fortress','goldeneye-source','deus-ex-goty-edition','core-keeper','arma-cold-war-assault-remastered','arma-3','red-eclipse') else binder.apply_current(port)
            dns_fd = os.memfd_create('pb-public-dns',os.MFD_CLOEXEC|os.MFD_ALLOW_SEALING)
            os.write(dns_fd,b'nameserver 1.1.1.1\nnameserver 1.0.0.1\noptions timeout:2 attempts:2\n')
            os.lseek(dns_fd,0,os.SEEK_SET)
            fcntl.fcntl(dns_fd,fcntl.F_ADD_SEALS,fcntl.F_SEAL_WRITE|fcntl.F_SEAL_GROW|fcntl.F_SEAL_SHRINK|fcntl.F_SEAL_SEAL)
            for binary in ['/usr/bin/prlimit', '/usr/bin/bwrap', '/usr/bin/python3' if GAME in MANAGED_ROOMS else {'arma-3':'/usr/local/libexec/playbound-isolated-arma-3-data-v1/arma3server_x64','star-wars-jedi-knight-ii':'/usr/local/libexec/playbound-isolated-jk2-data-v1/linux-amd64/jk2mvded','teeworlds':'/usr/games/teeworlds-server','bzflag':'/usr/games/bzfs','hedgewars':'/usr/lib/hedgewars/bin/hedgewars-server','openttd':'/usr/games/openttd','luanti':'/usr/games/minetestserver','openarena':'/usr/lib/ioquake3/ioq3ded','battle-for-wesnoth':'/usr/games/wesnothd-1.18','supertuxkart':'/usr/games/supertuxkart','0-ad':'/usr/games/pyrogenesis','ysoccer':'/usr/lib/jvm/java-21-openjdk-amd64/bin/java','flightgear':'/usr/local/libexec/playbound-isolated-flightgear/fgms','mindustry':'/usr/lib/jvm/java-21-openjdk-amd64/bin/java','hurry-curry':'/usr/local/libexec/playbound-isolated-hurry/hurrycurry-server','assaultcube':'/usr/local/libexec/playbound-isolated-assaultcube/linux_64_server','xonotic':'/usr/local/libexec/playbound-isolated-xonotic/xonotic-linux64-dedicated','red-eclipse':'/usr/local/libexec/playbound-isolated-red-eclipse-data-v200/redeclipse_server_linux','wolfenstein-enemy-territory':'/usr/local/libexec/playbound-isolated-etlegacy/etlded.x86_64','medal-of-honor-allied-assault':'/usr/local/libexec/playbound-isolated-openmohaa/omohaaded','freedoom':'/usr/local/libexec/playbound-isolated-freedoom/zandronum-server','freeciv':'/usr/local/libexec/playbound-isolated-freeciv/freeciv-server','warzone-2100':'/usr/local/libexec/playbound-isolated-warzone/warzone2100','hypersomnia':'/usr/local/libexec/playbound-isolated-hypersomnia/Hypersomnia-Headless.AppImage','terraria':'/usr/local/libexec/playbound-isolated-terraria-data-1458/TerrariaServer.bin.x86_64','factorio':'/usr/bin/python3','unvanquished':'/usr/local/libexec/playbound-isolated-unvanquished-data-0562/daemonded','openra':'/usr/bin/bwrap','openhv':'/usr/bin/bwrap','earth-2140-trilogy':'/usr/bin/bwrap','rimworld-together':'/usr/bin/python3','space-station-14':'/usr/bin/python3','triplea':'/usr/bin/bwrap','necesse':'/usr/bin/bwrap','veloren':'/usr/bin/python3','barotrauma':'/usr/bin/python3','morrowind':'/usr/bin/python3','bombsquad':'/usr/bin/python3','counter-strike-source':'/usr/bin/python3','open-fortress':'/usr/bin/python3','goldeneye-source':'/usr/bin/python3','deus-ex-goty-edition':'/usr/bin/python3','battlefield-1942-anthology':'/usr/bin/python3','unturned':'/usr/bin/python3','trackmania':'/usr/bin/python3','team-fortress-2':'/usr/bin/python3','counter-strike-2':'/usr/bin/python3','dont-starve-together':'/usr/bin/python3','core-keeper':'/usr/bin/python3','re-volt-rvgl':'/usr/bin/python3','arma-cold-war-assault-remastered':'/usr/bin/python3'}[GAME]]:
                info = Path(binary).stat()
                if not stat.S_ISREG(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o022: raise ValueError('Untrusted runtime executable')
            engines = trusted_module('pb_native_engine', 'playbound-customer-native-engine')
            engine_fd, _target = engines.sealed_engine_for(GAME)
            if GAME in ('openra','openhv','earth-2140-trilogy'):
                asset_directory=trusted_module('pb_assets','playbound-customer-xonotic-assets').open_assets(game=json.loads(text)['family'])
            if GAME in MANAGED_ROOMS or GAME in ('red-eclipse','xonotic','wolfenstein-enemy-territory','medal-of-honor-allied-assault','freeciv','warzone-2100','terraria','factorio','unvanquished','rimworld-together','space-station-14','triplea','necesse','veloren','barotrauma','dont-starve-together','morrowind','team-fortress-2','counter-strike-2','trackmania','unturned','bombsquad','counter-strike-source','open-fortress','goldeneye-source','deus-ex-goty-edition','battlefield-1942-anthology','core-keeper','re-volt-rvgl','arma-cold-war-assault-remastered','arma-3','star-wars-jedi-knight-ii'): asset_directory = trusted_module('pb_assets','playbound-customer-xonotic-assets').open_assets(game=GAME)
            if GAME=='unturned':writable_files=trusted_module('pb_unturned','playbound-customer-unturned').map_files(asset_directory,json.loads(text)['map'])
            if GAME=='open-fortress':dependency_directory=trusted_module('pb_assets','playbound-customer-xonotic-assets').open_assets(game='team-fortress-2')
            if GAME=='bombsquad':python_directory=trusted_module('pb_assets','playbound-customer-xonotic-assets').open_assets(game='bombsquad-python')
            if GAME in ('hurry-curry','assaultcube','freedoom'): assets = trusted_module('pb_assets','playbound-customer-game-assets').seal_assets(game=GAME)
            syscalls = trusted_module('pb_syscalls', 'playbound-customer-seccomp')
            if GAME in PRIVATE_DISPLAY_GAMES or GAME in GUARDED_X86_GAMES or GAME in GUARDED_STREAM_GAMES:
                display_entry_fd = os.open('/usr/local/libexec/playbound-customer-display-entry', os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK)
                display_source_fd = os.open('/usr/local/libexec/playbound-customer-seccomp', os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK)
            else:
                seccomp_fd = syscalls.sealed_filter(legacy_x86=True) if GAME in ('counter-strike-source','open-fortress','battlefield-1942-anthology','goldeneye-source') else syscalls.sealed_filter()
            inherited = tuple(descriptor for descriptor in (fd,engine_fd,seccomp_fd,dns_fd,display_entry_fd,display_source_fd) if descriptor is not None)
            inherited += tuple(descriptor for descriptor, _ in identity_files)
            inherited += tuple(descriptor for descriptor,_ in assets)
            inherited += tuple(descriptor for descriptor,_ in writable_files)
            if asset_directory is not None: inherited += (asset_directory,)
            if identity_fd is not None: inherited += (identity_fd,)
            if python_directory is not None: inherited += (python_directory,)
            if dependency_directory is not None: inherited += (dependency_directory,)
            arguments = command(root / 'data', fd, port, memory, engine_fd, json.loads(text) if GAME != 'teeworlds' else None, seccomp_fd, dns_fd, assets, asset_directory, identity_fd, python_directory, dependency_directory, identity_files, writable_files)
            delimiter = arguments.index('--',arguments.index('/usr/bin/bwrap'))
            expected_command = arguments[delimiter+1:]
            if GAME in PRIVATE_DISPLAY_GAMES or GAME in GUARDED_X86_GAMES or GAME in GUARDED_STREAM_GAMES:
                arguments = private_display_handoff(arguments, account['uid'], display_entry_fd, display_source_fd, guarded_x86=GAME in GUARDED_X86_GAMES, guarded_streams=GAME in GUARDED_STREAM_GAMES)
            child = subprocess.Popen(arguments, user=account['uid'], group=account['gid'], extra_groups=[], env=ENV, cwd='/', stdin=subprocess.PIPE if GAME in ('terraria','rimworld-together') else subprocess.DEVNULL, pass_fds=inherited)
            wrapper_identity = game_identity(child.pid)
            control = {}
            if GAME in WORLD_ROOMS or GAME in ('valheim','core-keeper','re-volt-rvgl','veloren','factorio','terraria','arma-cold-war-assault-remastered','unturned'):
                # These bootstraps exec the engine in place. Either exact argv
                # may be observed; the host PID/start identity is unchanged.
                alternatives = []
                if GAME == 'arma-cold-war-assault-remastered': alternatives = [trusted_module('pb_cwr','playbound-customer-arma-cwr').server_args(json.loads(text),port)]
                if GAME == 'veloren': alternatives = [['/game-data/veloren-server-cli']]
                if GAME == 'unturned': alternatives = [trusted_module('pb_unturned','playbound-customer-unturned').arguments()]
                if GAME == 'factorio':
                    alternatives = [trusted_module('pb_factorio','playbound-customer-factorio-bootstrap').server_args(json.loads(text))]
                control_pid, control_identity = scoped_command_identity(child.pid,wrapper_identity,account['uid'],scope,expected_command,alternatives)
                control = {'controlPid':control_pid,'controlIdentity':control_identity}
            binding_write(root, {'profile': PROFILE, 'serverId': server_id, 'gatePid': pid, 'gateIdentity': identity, 'uid': account['uid'], 'gid': account['gid'], 'gamePid': child.pid, 'gameIdentity': wrapper_identity, **control, 'networkProfile': network_profile, 'hostNetworkGuard': 'host-egress-v1', 'socketBindPort': port, 'bindPrograms': bind_programs})
            if GAME == 'satisfactory':
                # Keep credentials off the command line. This client has no root
                # privileges and grants no extra egress to the game sandbox.
                client = pwd.getpwnam('nobody')
                result = subprocess.run(['/usr/bin/python3','-I','-B','/usr/local/libexec/playbound-customer-managed-rooms','claim-factory'],
                    input=json.dumps([port, account['uid'], settings['name'], settings['privateToken'], settings.get('rules',{})]).encode(),
                    user=client.pw_uid, group=client.pw_gid, extra_groups=[], env=ENV, cwd='/',
                    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=240)
                if result.returncode == 3:
                    print('PlayBound: the factory did not accept the settings from the control panel', flush=True)
                if result.returncode not in (0,3) or child.poll() is not None:
                    child.terminate()
                    raise ValueError('Factory administrator login was not confirmed')
                binding = binding_read(server_id,pid,identity)
                binding_write(root,{**binding, 'factoryClaimed': True})
            while child.poll() is None:
                try:
                    resources.verify_process(pid, identity, pwd.getpwnam('playbound').pw_uid)
                except Exception:
                    # Kill the complete fenced tree if its unprivileged owner
                    # disappeared, including this supervisor. Never orphan a game.
                    (scope / 'cgroup.kill').write_text('1')
                    raise ValueError('Runtime gate disappeared')
                time.sleep(0.1)
            return child.returncode if child.returncode >= 0 else 1
        finally:
            for descriptor, _ in (*identity_files, *writable_files): os.close(descriptor)
            if display_entry_fd is not None: os.close(display_entry_fd)
            if display_source_fd is not None: os.close(display_source_fd)
            os.close(fd)
            if engine_fd is not None: os.close(engine_fd)
            for descriptor,_ in assets: os.close(descriptor)
            if asset_directory is not None: os.close(asset_directory)
            if identity_fd is not None: os.close(identity_fd)
            if python_directory is not None: os.close(python_directory)
            if dependency_directory is not None: os.close(dependency_directory)
            if seccomp_fd is not None: os.close(seccomp_fd)
            if dns_fd is not None: os.close(dns_fd)
            if child is not None and child.poll() is None:
                (scope / 'cgroup.kill').write_text('1')
            if guard_installed: host_guard.remove(account['uid'])
    finally:
        os.close(lock)


if __name__ == '__main__':
    try:
        identities = trusted_module('pb_identities', 'playbound-customer-identities')
        identities.verify_caller()
        action, server_id, pid, identity, extra = request(sys.argv[1:])
        if action != 'run': select_game(journal_game(server_id))
        if action == 'run':
            maximum = 4259840 if GAME=='openrct2' else 16384
            text = sys.stdin.buffer.read(maximum+1)
            if len(text) > maximum: raise ValueError('Configuration exceeds limit')
            resources = trusted_module('pb_resources', 'playbound-customer-resources')
            sys.exit(run_runtime(identities, resources, server_id, pid, identity, extra, text.decode('utf-8')))
        elif action == 'migration':
            account = identities.ensure_identity(server_id)
            print(json.dumps({'serverId': server_id, 'migrationReady': migration_ready(server_id, account['uid']), 'networkProfile': migration_network_profile(server_id, account['uid']), 'identityProfile': PROFILE}))
        elif action == 'stop':
            print(json.dumps(stop_runtime(server_id, pid, identity)))
        else:
            resources = trusted_module('pb_resources', 'playbound-customer-resources')
            print(json.dumps(runtime_status(resources, server_id, pid, identity)))
    except Exception as error:
        reason = str(error)[:240] if isinstance(error, ValueError) else type(error).__name__
        if isinstance(error, subprocess.CalledProcessError) and error.cmd and error.cmd[0] in ('/usr/bin/systemctl','/usr/sbin/nft'):
            reason = (error.stderr or '').strip()[:240] or reason
        print('Customer identity runtime operation failed: ' + reason, file=sys.stderr)
        sys.exit(1)
