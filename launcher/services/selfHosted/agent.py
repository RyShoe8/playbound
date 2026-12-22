#!/usr/bin/python3
"""Local machine agent. Only the service account can open the control socket."""
import json
GAMES = json.loads('''{"openarena":{"title":"OpenArena","port":27960,"maps":["oa_dm1","oa_dm2","oa_dm3","oa_dm4","oa_dm5","oa_dm6","oa_dm7"],"windows":true},"teeworlds":{"title":"Teeworlds","port":8303,"maps":["dm1","dm2","dm3","dm6","dm7","dm8","dm9"],"windows":true},"luanti":{"title":"Luanti","port":30000,"maps":[],"world":true,"mode":"Minetest Game","windows":true},"assaultcube":{"title":"AssaultCube","windows":true,"access":["udp","udp+1"],"port":28763,"maps":[],"mode":"Server rotation","rooms":1,"min":2},"supertuxkart":{"title":"SuperTuxKart","windows":true,"port":2759,"maps":[],"mode":"Race lobby","min":2,"max":8},"mindustry":{"title":"Mindustry","port":6567,"maps":[],"mode":"Survival","world":true,"both":true,"windows":true},"ysoccer":{"title":"YSoccer","port":24500,"maps":[],"mode":"Match lobby","both":true,"lobby":true,"windows":true},"battle-for-wesnoth":{"title":"The Battle for Wesnoth","port":15000,"maps":[],"mode":"Multiplayer lobby","tcp":true,"lobby":true,"windows":true},"openra":{"title":"OpenRA · Red Alert","port":1234,"windows":true,"mod":"ra","tcp":true,"lobby":true,"mode":"Strategy lobby","maps":[]},"openhv":{"title":"OpenHV","port":1255,"windows":true,"mod":"hv","tcp":true,"lobby":true,"mode":"Strategy lobby","maps":[]},"earth-2140-trilogy:opene2140":{"title":"OpenE2140","port":1275,"windows":true,"mod":"e2140","tcp":true,"lobby":true,"mode":"Strategy lobby","maps":[]},"openra:combined-arms":{"title":"OpenRA · Combined Arms","port":1295,"windows":true,"mod":"ca","tcp":true,"lobby":true,"mode":"Strategy lobby","maps":[]},"openra:tiberian-dawn-hd":{"title":"OpenRA · Tiberian Dawn HD","port":1315,"windows":true,"mod":"cnc","tcp":true,"lobby":true,"mode":"Strategy lobby","maps":[]},"openra:ra2":{"title":"OpenRA · Romanov’s Vengeance","port":1335,"windows":true,"mod":"rv","tcp":true,"lobby":true,"mode":"Strategy lobby","maps":[]},"openra:crystallized-nexus":{"title":"OpenRA · Crystallized Nexus","port":1355,"windows":true,"mod":"cn","tcp":true,"lobby":true,"mode":"Strategy lobby","maps":[]},"hedgewars":{"title":"Hedgewars","port":46631,"maps":[],"mode":"Game lobby","tcp":true,"lobby":true,"windows":true},"freeciv":{"title":"Freeciv","port":5556,"maps":[],"mode":"Civilization","tcp":true,"world":true,"min":2,"windows":true},"bzflag":{"title":"BZFlag","port":5155,"maps":[],"mode":"Random free-for-all","both":true,"min":2,"windows":true},"openttd":{"title":"OpenTTD","port":3979,"maps":[],"mode":"Transport network","both":true,"world":true,"windows":true},"teeworlds:ddnet":{"recipe":"ddnet","title":"DDNet","windows":true,"port":28460,"maps":["Tutorial","LearnToPlay","Gold Mine","Sunny Side Up","Tsunami","coverage"]},"battlefield-1943:reborn":{"recipe":"battlefield-1943-reborn","requiresData":true,"windowsPrepared":true,"title":"Battlefield 1943 Reborn","port":18300,"rooms":10,"maps":["wake","guadalcanal","iwo","coral"],"mode":"Classic","min":2,"max":24},"red-eclipse":{"title":"Red Eclipse","windows":true,"access":["udp","udp+1"],"port":28801,"rooms":1,"maps":["rift","auster","cyanide","ennui","fortitude","institute","octavus","trespass"],"mode":"Arena","min":2},"xonotic":{"title":"Xonotic","port":26000,"maps":["stormkeep","afterslime","darkzone","finalrage","glowplant","fuse"],"mode":"Deathmatch","min":2,"windows":true},"flightgear":{"title":"FlightGear","port":5000,"maps":[],"mode":"Multiplayer relay","lobby":true,"windows":true},"factorio":{"title":"Factorio","port":34197,"maps":[],"mode":"Freeplay","world":true},"terraria":{"title":"Terraria","port":7777,"maps":[],"mode":"Classic world","tcp":true,"world":true,"slow":true,"windows":true},"hypersomnia":{"title":"Hypersomnia","port":8412,"maps":["de_cyberaqua","de_silo","fy_minilab"],"mode":"Casual","min":2,"windows":true},"hurry-curry":{"title":"Hurry Curry!","port":27032,"tcp":true,"maps":[],"mode":"Voting lobby","lobby":true,"windows":true},"0ad":{"title":"0 A.D.","port":20595,"maps":["mainland","alpine_lakes"],"min":2,"max":8,"rooms":1,"slow":true,"windows":true},"warzone-2100":{"title":"Warzone 2100","windows":true,"port":2100,"maps":["Sk-Clover","Sk-MizaMaze","Sk-Manhattan"],"tcp":true,"min":2,"max":8},"openspades":{"title":"OpenSpades","windows":true,"port":32887,"maps":["classicgen","random"],"mode":"Capture the flag","min":2},"morrowind":{"title":"Morrowind · TES3MP","windows":true,"port":25565,"maps":[],"world":true,"mode":"Cooperative world"},"veloren":{"title":"Veloren","windows":true,"port":14004,"tcp":true,"rooms":1,"maps":[],"world":true,"mode":"Adventure","slow":true},"unvanquished":{"title":"Unvanquished","windows":true,"port":27976,"min":2,"maps":["plat23","parpax","chasm"],"slow":true},"sonic-robo-blast-2-kart":{"title":"Sonic Robo Blast 2 Kart","windows":true,"port":5029,"slow":true,"maps":["MAP01","MAP02","MAP03"],"min":2,"mode":"Race"},"space-station-14":{"title":"Space Station 14","windows":true,"port":1212,"maps":[],"both":true,"world":true,"slow":true,"mode":"Station rounds"},"rimworld:rimworld-together":{"recipe":"rimworld-together","title":"RimWorld Together","windows":true,"port":25590,"maps":[],"world":true,"tcp":true,"mode":"Shared planet"},"rollercoaster-tycoon:openrct2":{"recipe":"openrct2","title":"OpenRCT2","port":11753,"maps":[],"world":true,"tcp":true,"mode":"Shared park","windows":true},"bombsquad":{"title":"BombSquad","recipe":"bombsquad","access":["udp"],"port":43210,"span":1,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"ubuntuBundle":true,"windows":true,"windowsMaps":[],"min":2,"max":8},"wolfenstein-enemy-territory":{"title":"Wolfenstein: Enemy Territory","recipe":"wolfenstein-enemy-territory","access":["udp"],"port":27950,"span":1,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"ubuntuBundle":true,"windows":true,"windowsMaps":["oasis","battery","goldrush","radar","railgun"],"min":2,"max":16},"freedoom:zandronum":{"title":"Freedoom · Zandronum","recipe":"freedoom","access":["udp"],"port":10666,"span":1,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"ubuntuBundle":true,"windows":true,"windowsMaps":["map01","map02","map03","map04","map05","map06"],"min":2,"max":16},"quake-ii-enhanced:original":{"title":"Quake II · Original","recipe":"quake-ii-original","access":["udp"],"port":27986,"span":1,"maps":[],"rooms":1,"lobby":true,"mode":"Private dedicated server","managed":true,"ubuntuBundle":true,"requiresData":true,"max":16,"windowsPrepared":true,"ownerFolder":"Quake II","ownerSource":"gog"}}''')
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
        if game_for(port) in ('battlefield-1943:reborn','bombsquad'):
            # Managers may spawn the game from a worker thread.
            children = {pid for file in (base/'task').glob('*/children') for pid in file.read_text().split()}
            dirs.extend(pathlib.Path('/proc') / pid for pid in children)
        for fd in (fd for directory in dirs for fd in (directory / 'fd').iterdir()):
            try:
                sockets.add(os.readlink(fd))
            except FileNotFoundError:
                pass
        required = {'udp','tcp'} if GAMES[game_for(port)].get('both') else {'tcp'} if GAMES[game_for(port)].get('tcp') else {'udp'}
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


def stop(port):
    proc = ROOMS.get(port)
    if proc and proc.poll() is None:
        if game_for(port) == 'rollercoaster-tycoon:openrct2':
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
    with (folder / 'console.log').open('wb') as output:
        engine = pathlib.Path('/usr/local/lib/playbound') / game_for(port)
        cwd = None
        extra_env = {}
        if game_for(port) == 'quake-ii-enhanced:original':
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
                start_new_session=game_for(port) == "bombsquad",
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
    elif action == 'stop':
        stop(port)
    elif action in ('start', 'map', 'restart'):
        if action == 'map' and not running:
            raise ValueError('Start the room before changing the map.')
        if game_for(port) != 'openarena' and action == 'map':
            action = 'restart'
        if action == 'restart':
            stop(port)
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
                raise ValueError('Server exited. Check Logs.')
        else:
            if not (spec.get('mod') or spec.get('slow')):
                raise ValueError('The game did not confirm readiness. Check the console.')
    elif action != 'status':
        raise ValueError('Unknown operation')
    if action != 'status':
        pending = ROOT / 'rooms.tmp'
        pending.write_text(json.dumps({str(p): LEVELS[p] for p, child in ROOMS.items()
                                      if child.poll() is None}))
        pending.replace(ROOT / 'rooms.json')
    rooms = []
    for p, child in list(ROOMS.items()):
        if request.get('job') and p != port:
            continue
        with (ROOT / str(p) / 'console.log').open('rb') as log:
            log.seek(max(0, os.fstat(log.fileno()).st_size - 1800))
            tail = '\n'.join(line for line in log.read().decode('utf8','replace').splitlines() if not re.search('pass(word)?|rcon|secret|token',line,re.I))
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
        rooms.append({'port': p, 'resources': resources, 'state': 'online' if info else
                      ('failed' if child.poll() is not None else 'starting'),
                      'log': tail, **(info or {})})
    held = subprocess.run(['flock', '-n', '/var/lib/playbound/keep', 'true']).returncode != 0
    members = [{'id': key, 'name': item[1]} for key, item in roster(port).items()] if request.get('job') and action in ('status','kick') else []
    backed_up = world_file(snapshot).is_file() if persistent else (ROOT / (str(port) + '.backup')).is_file()
    return {'worldReady': persistent and world_file(world).is_file(), 'roster': members, 'limit': config['limit'], 'savedMap': config['map'],
            'backup': backed_up, 'held': held, 'rooms': rooms, 'maps': levels if game_for(port) == 'battlefield-1943:reborn' else MAPS, 'free': shutil.disk_usage(ROOT).free,
            'ip': (subprocess.check_output(['hostname', '-I'], text=True).split() or ['127.0.0.1'])[0]}


def stop_all():
    from concurrent.futures import ThreadPoolExecutor
    def close(port):
        try:
            stop(port)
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
        except (ValueError, KeyError, OSError, TypeError) as error:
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
    else:
        with socket.socket(socket.AF_UNIX) as client:
            client.connect(SOCKET)
            client.sendall(sys.stdin.buffer.read(1024) + b'\n')
            print(client.makefile().read())



