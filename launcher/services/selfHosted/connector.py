#!/usr/bin/python3
"""Outbound-only OpenArena pilot transport. Never runs commands from a shell."""
import http.client
import json
GAMES = json.loads('''{"openarena":{"title":"OpenArena","port":27960,"maps":["oa_dm1","oa_dm2","oa_dm3","oa_dm4","oa_dm5","oa_dm6","oa_dm7"],"windows":true},"teeworlds":{"title":"Teeworlds","port":8303,"maps":["dm1","dm2","dm3","dm6","dm7","dm8","dm9"],"windows":true},"luanti":{"title":"Luanti","port":30000,"maps":[],"world":true,"mode":"Minetest Game"},"assaultcube":{"title":"AssaultCube","port":28763,"maps":[],"mode":"Server rotation","rooms":1,"min":2},"supertuxkart":{"title":"SuperTuxKart","port":2759,"maps":[],"mode":"Race lobby","min":2,"max":8},"mindustry":{"title":"Mindustry","port":6567,"maps":[],"mode":"Survival","world":true,"both":true},"ysoccer":{"title":"YSoccer","port":24500,"maps":[],"mode":"Match lobby","both":true,"lobby":true},"battle-for-wesnoth":{"title":"The Battle for Wesnoth","port":15000,"maps":[],"mode":"Multiplayer lobby","tcp":true,"lobby":true},"openra":{"title":"OpenRA · Red Alert","port":1234,"windows":true,"mod":"ra","tcp":true,"lobby":true,"mode":"Strategy lobby","maps":[]},"openhv":{"title":"OpenHV","port":1255,"windows":true,"mod":"hv","tcp":true,"lobby":true,"mode":"Strategy lobby","maps":[]},"earth-2140-trilogy:opene2140":{"title":"OpenE2140","port":1275,"windows":true,"mod":"e2140","tcp":true,"lobby":true,"mode":"Strategy lobby","maps":[]},"openra:combined-arms":{"title":"OpenRA · Combined Arms","port":1295,"windows":true,"mod":"ca","tcp":true,"lobby":true,"mode":"Strategy lobby","maps":[]},"openra:tiberian-dawn-hd":{"title":"OpenRA · Tiberian Dawn HD","port":1315,"windows":true,"mod":"cnc","tcp":true,"lobby":true,"mode":"Strategy lobby","maps":[]},"openra:ra2":{"title":"OpenRA · Romanov’s Vengeance","port":1335,"windows":true,"mod":"rv","tcp":true,"lobby":true,"mode":"Strategy lobby","maps":[]},"openra:crystallized-nexus":{"title":"OpenRA · Crystallized Nexus","port":1355,"windows":true,"mod":"cn","tcp":true,"lobby":true,"mode":"Strategy lobby","maps":[]},"hedgewars":{"title":"Hedgewars","port":46631,"maps":[],"mode":"Game lobby","tcp":true,"lobby":true},"freeciv":{"title":"Freeciv","port":5556,"maps":[],"mode":"Civilization","tcp":true,"world":true,"min":2},"bzflag":{"title":"BZFlag","port":5155,"maps":[],"mode":"Random free-for-all","both":true,"min":2},"openttd":{"title":"OpenTTD","port":3979,"maps":[],"mode":"Transport network","both":true,"world":true},"teeworlds:ddnet":{"title":"DDNet","windows":true,"port":28460,"maps":["Tutorial","LearnToPlay","Gold Mine","Sunny Side Up","Tsunami","coverage"]},"battlefield-1943:reborn":{"title":"Battlefield 1943 Reborn","port":18300,"rooms":10,"maps":["wake","guadalcanal","iwo","coral"],"mode":"Classic","min":2,"max":24},"red-eclipse":{"title":"Red Eclipse","port":28801,"rooms":1,"maps":["rift","auster","cyanide","ennui","fortitude","institute","octavus","trespass"],"mode":"Arena","min":2},"xonotic":{"title":"Xonotic","port":26000,"maps":["stormkeep","afterslime","darkzone","finalrage","glowplant","fuse"],"mode":"Deathmatch","min":2},"flightgear":{"title":"FlightGear","port":5000,"maps":[],"mode":"Multiplayer relay","lobby":true},"factorio":{"title":"Factorio","port":34197,"maps":[],"mode":"Freeplay","world":true},"terraria":{"title":"Terraria","port":7777,"maps":[],"mode":"Classic world","tcp":true,"world":true,"slow":true},"hypersomnia":{"title":"Hypersomnia","port":8412,"maps":["de_cyberaqua","de_silo","fy_minilab"],"mode":"Casual","min":2},"hurry-curry":{"title":"Hurry Curry!","port":27032,"tcp":true,"maps":[],"mode":"Voting lobby","lobby":true}}''')
import os
from pathlib import Path
import re
import secrets
import socket
import shutil
import sys
import time
import uuid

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


PREVIOUS = None


def cpu_sample():
    global PREVIOUS
    ticks = list(map(int, Path('/proc/stat').read_text().splitlines()[0].split()[1:9]))
    sample = (sum(ticks), ticks[3])
    last, PREVIOUS = PREVIOUS, sample
    if last and sample[0] > last[0]:
        return round(max(0, min(1, (sample[1] - last[1]) / (sample[0] - last[0]))) * (os.cpu_count() or 1), 2)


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
    info = dict(system="ubuntu", cores=os.cpu_count() or 1, rosterV1=True, settingsV1=True, games=games, rooms=10, free=shutil.disk_usage(STATE).free)
    try:
        idle = cpu_sample()
        if idle is not None:
            info['idleCores'] = idle
        info['availableMB'] = int(next(line for line in Path('/proc/meminfo').read_text().splitlines()
                                       if line.startswith('MemAvailable:')).split()[1]) // 1024
    except (StopIteration, ValueError, OSError):
        pass
    return info


def execute(job):
    payload = job['payload']
    op = payload['action']
    if op not in ('status', 'start', 'restart', 'stop', 'map', 'configure', 'backup', 'restore', 'kick'):
        raise ValueError('Invalid operation')
    game = payload.get('game', 'openarena')
    slot = payload.get('room', 1)
    if game not in GAMES or type(slot) is not int or not 1 <= slot <= GAMES[game].get('rooms',10):
        raise ValueError('Invalid game or room')
    port = GAMES[game]['port'] + slot - 1
    request = {'action': op, 'job': str(uuid.UUID(job['key'])), 'port': port}
    if op == 'kick':
        if game != 'openarena' or not re.fullmatch('[0-9a-f]{32}', payload.get('player', '')):
            raise ValueError('Invalid player handle')
        request['player'] = payload['player']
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
    extra = {key: data[key] for key in ('backup', 'limit', 'savedMap', 'roster', 'worldReady') if key in data}
    if GAMES[game].get('lobby'):
        extra = {}
    if room.get('state') in ('starting','failed'):
        extra['phase'] = room['state']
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
