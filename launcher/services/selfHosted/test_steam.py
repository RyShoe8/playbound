"""Steam rooms with a stand-in SteamCMD and stand-in engines. Nothing is downloaded."""
import base64
import functools
import hashlib
import http.server
import json
import os
from pathlib import Path
import signal
import socket
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import uuid
import zipfile
from unittest.mock import patch
import agent
import connector

GAMES = [game for game, spec in agent.GAMES.items() if 'steam' in spec]
# What the stand-in engines report. The others have no player query.
PLAYERS = {'palworld': 1, 'satisfactory': 2, 'team-fortress-2': 1, 'counter-strike-source': 1, 'core-keeper': 1,
           'ark-survival-evolved': 1, 'enshrouded': 1, 'alien-swarm:alien-swarm-reactive-drop': 1, 'team-fortress-2:tf2-classified': 1, 'fistful-of-frags': 1, 'no-more-room-in-hell': 1,
           'counter-strike-2': 1, 'unfortunate-spacemen': 1}
# Keys in the form that each publisher issues. None of them is real.
OWNER, TOKEN = '76561190000000001', '0123456789ABCDEF' * 2
KEYS = {'counter-strike-2': TOKEN, 'unturned': TOKEN, 'unfortunate-spacemen': TOKEN, 'aneurism-iv': OWNER + ':' + TOKEN,
        'dont-starve-together': 'pds-g^KU_example1^' + 'k' * 43 + '='}

# Stand-in for /usr/games/steamcmd. PB_STEAM picks the outcome of a run.
STEAMCMD = r'''#!/usr/bin/python3 -I
import os, pathlib, sys, time
at = sys.argv.index('+login')
assert sys.argv[1] == '+force_install_dir' and sys.argv[at:at + 2] == ['+login', 'anonymous'] and sys.argv[-1] == '+quit', sys.argv
assert not any(k.startswith('XDG_') for k in os.environ)
install, app = pathlib.Path(sys.argv[2]), sys.argv[at + 3]
assert (sys.argv[3:at] == ['+@sSteamCmdForcePlatformType', 'windows']) == (app in ('2278520', '2430930', '582400', '824240')), sys.argv
mode = pathlib.Path(__file__).with_name('mode').read_text()
if mode == 'slow':
    print('downloading, progress: 12.00', flush=True)
    time.sleep(60)
if mode == 'offline':
    sys.exit(5)
exe = install / pathlib.Path(__file__).with_name('exe').read_text()
exe.parent.mkdir(parents=True, exist_ok=True)
if not exe.exists():
    exe.write_text(pathlib.Path(__file__).with_name('engine').read_text())
    exe.chmod(0o755)
for name in ('linux64/steamclient.so', 'steamclient.so', 'bin/steamclient.so'):
    (install / name).parent.mkdir(exist_ok=True)
    (install / name).write_text('client')
(install / 'serverconfig.xml').write_text('<ServerSettings><property name="ServerPort" value="1"/><property name="BloodMoonFrequency" value="7"/></ServerSettings>')
(install / 'ProjectZomboid64.json').write_text('{"mainClass":"zombie/network/GameServer","classpath":["java/."],"vmArgs":["-Xmx8g","-Dzomboid.steam=1"]}')
if app == '824240': (exe.parent / 'steam_appid.txt').write_text(app)
(install / 'steamapps').mkdir(exist_ok=True)
(install / f'steamapps/appmanifest_{app}.acf').write_text('"StateFlags"\t\t"4"')
'''

# Stand-in engine. It opens the real room port and saves only when asked properly.
ENGINE = r'''#!/usr/bin/python3 -I
import base64, http.server, json, os, pathlib, re, signal, socket, ssl, struct, subprocess, sys, threading, time
args = sys.argv[1:]
parts = pathlib.Path(__file__).resolve().parts
game = parts[parts.index('steam') + 1]
value = lambda flag: args[args.index(flag) + 1]
room = pathlib.Path(os.environ['HOME'])
world, port = room / 'world', int(room.name)
UDK = game in ('renegade-x', 'firestorm')
(room / 'launch.json').write_text(json.dumps(dict(args=args, pid=os.getpid(), cwd=os.getcwd(), ld=os.environ.get('LD_LIBRARY_PATH'),
                                                     display=os.environ.get('DISPLAY'), wine=os.environ.get('WINEPREFIX'), dlls=os.environ.get('WINEDLLOVERRIDES'), config=os.environ.get('XDG_CONFIG_HOME'))))
assert UDK or (room / '.steam/sdk64/steamclient.so').read_text() == 'client'
if game == 'barotrauma':
    # It rewrites its settings beside its own program, following the link.
    settings = pathlib.Path('serversettings.xml')
    settings.write_text(settings.read_text().replace('/>', ' karma="on"/>') if 'karma' not in settings.read_text() else settings.read_text())
if game != 'satisfactory':
    udp = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    udp.bind(('0.0.0.0', port))
if game == '7-days-to-die':
    tcp = socket.create_server(('0.0.0.0', port))
saves = {'valheim': 'worlds_local/Dedicated.db', 'palworld': 'SaveGames/0/ABC/Level.sav',
         'rust': 'playbound/proceduralmap.2500.1.1.sav', 'project-zomboid': 'Saves/Multiplayer/PlayBound/players.db',
         '7-days-to-die': 'Saves/Navezgane/PlayBound/main.ttw', 'core-keeper': 'worlds/0.world.gzip',
         'ark-survival-evolved': 'SavedArks/TheIsland.ark', 'enshrouded': 'savegame/3ad85aea',
         'ark-survival-ascended': 'SavedArks/TheIsland_WP/TheIsland_WP.ark', 'barotrauma': 'saves/crew.save',
         'necesse': 'saves/PlayBound.zip', 'satisfactory': 'FactoryGame/Saved/SaveGames/server/PlayBound.sav',
         'unturned': 'Level/PEI/Structures.dat', 'dont-starve-together': 'PlayBound/Cluster_1/Master/save/session/ABC/0000000002',
         'aneurism-iv': 'worlds/state.json'}
SOURCE = ('team-fortress-2', 'counter-strike-source', 'team-fortress-2-tf2-classified', 'fistful-of-frags', 'no-more-room-in-hell',
          'alien-swarm-alien-swarm-reactive-drop', 'counter-strike-2', 'unfortunate-spacemen')
base = {'enshrouded': pathlib.Path('.'), 'ark-survival-ascended': pathlib.Path('../../Saved'), 'ark-survival-evolved': pathlib.Path('../../Saved'), 'palworld': pathlib.Path('Pal/Saved'), 'rust': pathlib.Path('server'), 'satisfactory': room / '.config/Epic'}.get(game, world)
def save():
    target = base / saves[game]
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text('saved')
def quit(*_):
    time.sleep(float((room / 'slow').read_text()) if (room / 'slow').exists() else 0)
    if game in saves and game not in ('palworld', 'satisfactory', 'ark-survival-ascended'):
        save()
    os._exit(0)
wrong = lambda *_: os._exit(9)
signal.signal(signal.SIGINT, quit if game in ('valheim', 'palworld', 'rust', 'satisfactory', 'ark-survival-evolved',
                                          'ark-survival-ascended', 'enshrouded', 'aneurism-iv') else wrong)
signal.signal(signal.SIGTERM, quit if game in ('7-days-to-die', 'core-keeper', 'barotrauma', 'renegade-x', 'firestorm', *SOURCE) else wrong)
if (room / 'crash').exists():
    sys.exit(3)
time.sleep(.5)
if game == 'unturned':
    assert pathlib.Path('Servers/PlayBound').resolve() == world.resolve()
    pathlib.Path(value('-logfile')).write_text('Loading level: 100%\n')
    for line in sys.stdin:
        if line == 'Shutdown\n': quit()
if game == 'dont-starve-together':
    if (room / 'refuse').exists():
        # A refused server keeps running without a world.
        print('[00:00:09]: [200] Account Failed (6): "E_INVALID_TOKEN"\n[00:00:09]: !!!! Your Server Will Not Start !!!!', flush=True)
        time.sleep(60)
    print('[00:00:20]: Sim paused', flush=True)
    for line in sys.stdin:
        if line == 'c_shutdown(true)\n': quit()
if game == 'aneurism-iv':
    print('Launched with', *args, '\nSteam GameServer authenticated. Steam ID: 90000000000000000\nServer started.', flush=True)
    assert os.environ['ANIV_DATA_ROOT'] == str(world)
    assert value('--data-dir') == str(world)
    (room / 'aniv.json').write_text(json.dumps({k: v for k, v in os.environ.items() if k.startswith('ANIV_')}))
    signal.signal(signal.SIGINT, wrong)
    def answer():
        while True:
            data, sender = udp.recvfrom(100)
            if (room / 'closed').exists(): continue
            udp.sendto(b'\xff\xff\xff\xffI\x11PlayBound\0nm_nightmare\0dir\0Game\0' + struct.pack('<H', 440) + bytes([0, 5, 0]) + b'dl\0\1', sender)
    threading.Thread(target=answer, daemon=True).start()
    for line in sys.stdin:
        if line.startswith('setrank '): (room / 'owner').write_text(line)
        if line == 'quit\n': quit()
if game == 'palworld':
    class Api(http.server.BaseHTTPRequestHandler):
        def reply(self):
            config = (base / 'Config/LinuxServer/PalWorldSettings.ini').read_text()
            login = base64.b64decode(self.headers['Authorization'].split()[1]).decode()
            ok = login == 'admin:' + re.search('AdminPassword="(.*?)"', config)[1]
            if ok and self.command == 'POST' and self.path == '/v1/api/save': save()
            self.send_response(200 if ok else 401); self.end_headers()
            self.wfile.write(b'{"players":[{"name":"One"}]}')
        do_GET = do_POST = reply
        log_message = lambda *_: None
    http.server.HTTPServer(('127.0.0.1', port + 1), Api).serve_forever()
if game == 'barotrauma':
    while True: time.sleep(1)
if UDK:
    pathlib.Path('UDKGame/Logs/Launch.log').write_text('Log: Bringing up level for play took: 0.7\n')
    while True: time.sleep(1)
if game == 'ark-survival-ascended':
    # The only console command that PlayBound sends is a save.
    pathlib.Path('../../Saved/Logs/ShooterGame.log').write_text('Server has completed startup and is now advertising for join. (9.1)\n')
    password = re.search('ServerAdminPassword=(.*)', (base / 'Config/WindowsServer/GameUserSettings.ini').read_text())[1]
    console = socket.create_server(('127.0.0.1', port + 2))
    # Python handles the stop signal between calls. One that lands just before
    # a wait without a time limit would never be handled.
    console.settimeout(.2)
    while True:
        try: client, known = console.accept()[0], False
        except TimeoutError: continue
        while size := client.recv(4, socket.MSG_WAITALL):
            data = client.recv(struct.unpack('<i', size)[0], socket.MSG_WAITALL)
            number, kind = struct.unpack('<ii', data[:8])
            if kind == 3: known = data[8:-2].decode() == password
            if kind == 2 and known and data[8:-2] == b'SaveWorld': save()
            client.sendall(struct.pack('<iii', 10, number if known else -1, 2 if kind == 3 else 0) + b'\0\0')
if game in (*SOURCE, 'core-keeper', 'ark-survival-evolved', 'enshrouded'):
    query = udp
    if game in ('core-keeper', 'ark-survival-evolved', 'unfortunate-spacemen'):
        query = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        query.bind(('0.0.0.0', port + (2 if game == 'ark-survival-evolved' else 1)))
    level = value('+map') if '+map' in args else 'world'
    while True:
        data, sender = query.recvfrom(100)
        if (room / 'deaf').exists() and sender[0] == '127.0.0.1': continue
        assert data.startswith(b'\xff\xff\xff\xffTSource Engine Query\0')
        # Real servers answer with a challenge first.
        reply = b'I\x11PlayBound\0' + level.encode() + b'\0dir\0Game\0' + struct.pack('<H', 440) + bytes([3, 8, 2]) + b'dl\0\1' \
            if data.endswith(b'abcd') else b'Aabcd'
        query.sendto(b'\xff\xff\xff\xff' + reply, sender)
if game == 'necesse':
    for line in sys.stdin:
        if line == 'stop\n': quit()
if game == 'satisfactory':
    # State survives restarts, like a real claimed server.
    private = '-multihome=127.0.0.1' in args
    with (room / 'runs').open('a') as runs: runs.write('private\n' if private else 'public\n')
    if private and (room / 'broken').exists(): sys.exit(1)
    state = world / 'claim.json'
    class Factory(http.server.BaseHTTPRequestHandler):
        def do_POST(self):
            asked = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
            name, data = asked['function'], asked['data']
            token = (self.headers['Authorization'] or '')[7:]
            password = json.loads(state.read_text())['adminPassword'] if state.exists() else None
            status, body = 200, None
            if name == 'HealthCheck': body = dict(health='healthy')
            elif name == 'PasswordlessLogin':
                level = data['minimumPrivilegeLevel']
                if level == 'Client' and password or level == 'InitialAdmin' and not password:
                    body = dict(authenticationToken=level)
            elif name == 'ClaimServer' and token == 'InitialAdmin':
                state.write_text(json.dumps(data)); body = dict(authenticationToken='Administrator')
            elif name == 'PasswordLogin' and data == dict(minimumPrivilegeLevel='Administrator', password=password):
                body = dict(authenticationToken='Administrator')
            elif name == 'QueryServerState' and token in ('Client', 'Administrator'):
                body = dict(serverGameState=dict(numConnectedPlayers=2, isGameRunning=not (room / 'empty').exists()))
            elif name == 'SaveGame' and token == 'Administrator':
                save(); status = 204
            self.send_response(status)
            text = b'' if status == 204 else json.dumps(dict(data=body) if body else dict(errorCode='refused')).encode()
            self.send_header('Content-Length', str(len(text))); self.end_headers(); self.wfile.write(text)
        log_message = lambda *_: None
    subprocess.run(['openssl', 'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-subj', '/CN=test', '-days', '1',
                    '-keyout', str(room / 'key.pem'), '-out', str(room / 'cert.pem')], check=True, capture_output=True)
    server = http.server.ThreadingHTTPServer(('127.0.0.1' if private else '0.0.0.0', port), Factory)
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.load_cert_chain(room / 'cert.pem', room / 'key.pem')
    server.socket = context.wrap_socket(server.socket, server_side=True)
    server.serve_forever()
ready = {'valheim': '01/01/2026 00:00:00: Game server connected', 'rust': 'Server startup complete',
         'project-zomboid': 'LOG : General , 1> *** SERVER STARTED ****.',
         '7-days-to-die': '2026 INF [Steamworks.NET] GameServer.LogOn successful\n2026 INF StartGame done'}[game]
if game == 'project-zomboid':
    print(ready, flush=True)
    for line in sys.stdin:
        if line == 'quit\n': quit()
log = value('-logFile' if game == 'valheim' else '-logfile')
pathlib.Path(log).write_text('loading, password abc\n' + ready + '\n' + 'x\n' * 9000)
while True: time.sleep(1)
'''


class Steam(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.tools = self.root / 'tools'
        self.tools.mkdir()
        (self.tools / 'steamcmd').write_text(STEAMCMD)
        (self.tools / 'steamcmd').chmod(0o755)
        (self.tools / 'engine').write_text(ENGINE)
        # Stand-in for the virtual display. It reports its number and then waits.
        (self.tools / 'Xvfb').write_text('''#!/usr/bin/python3 -I
import os, pathlib, signal, sys
pathlib.Path(__file__).with_name('display').write_text(str(os.getpid()))
os.write(int(sys.argv[sys.argv.index('-displayfd') + 1]), b'7\\n')
signal.pause()
''')
        (self.tools / 'Xvfb').chmod(0o755)
        # Stand-ins for Wine. Its server holds the sockets, and a helper leaves the room's process group.
        for name, body in dict(
                wineboot='''prefix = pathlib.Path(os.environ['WINEPREFIX']); (prefix / 'drive_c/windows/system32').mkdir(parents=True)''',
                wine='''assert sys.argv[1:3] == ['msiexec', '/i'] and pathlib.Path(sys.argv[3][2:]).is_file(); (pathlib.Path(os.environ['WINEPREFIX']) / 'mono').touch()''',
                wineserver='''if sys.argv[1] == '-f':
    os.chdir(tempfile.mkdtemp()); s = socket.socket(socket.AF_UNIX); s.bind('socket'); signal.pause()''',
                wine64='''helper = subprocess.Popen(['/usr/bin/sleep', '60'], start_new_session=True, stdin=-3, stdout=-3, stderr=-3)
(pathlib.Path(os.environ['WINEPREFIX']) / 'helper').write_text(str(helper.pid))
os.execv('/usr/bin/python3', ['/usr/bin/python3', '-I', *sys.argv[1:]])''',
                xdelta3='''pathlib.Path(sys.argv[-1]).write_bytes(pathlib.Path(sys.argv[-2]).read_bytes()[4:])''').items():
            (self.tools / name).write_text('#!/usr/bin/python3 -I\nimport os, pathlib, signal, socket, subprocess, sys, tempfile\n' + body + '\n')
            (self.tools / name).chmod(0o755)
        (self.tools / 'wineconsole').symlink_to('wine64')
        self.publish()
        self.mode('install')
        # The helper runs as a separate process, so give it a copy with test paths.
        copy = self.tools / 'agent.py'
        source = Path(agent.__file__).read_text()
        for old, new in (("'/var/lib/playbound'", repr(str(self.root / 'rooms'))), ('/usr/games/steamcmd', str(self.tools / 'steamcmd')),
                         ('/usr/bin/Xvfb\', \'-displayfd', str(self.tools / 'Xvfb') + "', '-displayfd"), ('attempt * 5', '0'), ("spec['diskGB'] * 1024", "min(30, spec['diskGB']) * 1024"),
                         ("'/usr/bin/wine", "'" + str(self.tools / 'wine')),
                         ('/usr/lib/wine/wine64', str(self.tools / 'wine64')), ('/usr/bin/xdelta3', str(self.tools / 'xdelta3')),
                         (agent.TOTEM_VERSIONS, self.site), (agent.TOTEM_FILES, self.site), (agent.MONO_URL.removesuffix(agent.MONO), self.site + '/'),
                         (agent.MONO_SHA256, self.digest(b'mono')), (agent.DIRECTX_URL.removesuffix(agent.DIRECTX), self.site + '/'),
                         (agent.DIRECTX_SHA256, self.digest((self.site_files / agent.DIRECTX).read_bytes()))):
            self.assertIn(old, source)
            source = source.replace(old, new)
        copy.write_text(source)
        (self.root / 'rooms').mkdir()
        for target, name, value in ((agent, 'ROOT', self.root / 'rooms'), (agent, '__file__', str(copy)),
                                    (agent, 'ROOMS', {}), (agent, 'LEVELS', {}), (agent, 'LOADED', set())):
            change = patch.object(target, name, value)
            change.start()
            self.addCleanup(change.stop)
        self.addCleanup(self.kill)

    @staticmethod
    def digest(data):
        return hashlib.sha256(data).hexdigest()

    def publish(self, version=1, broken=False, drop=()):
        """A small Totem Arts release on a local web server."""
        if not hasattr(self, 'site'):
            self.site_files = self.root / 'site'
            self.site_files.mkdir()
            handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(self.site_files))
            handler.func.log_message = lambda *_: None
            server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler)
            threading.Thread(target=server.serve_forever, daemon=True).start()
            self.addCleanup(server.server_close)
            self.addCleanup(server.shutdown)
            self.site = f'http://127.0.0.1:{server.server_port}'
            (self.site_files / agent.MONO).write_bytes(b'mono')
            with zipfile.ZipFile(self.site_files / agent.DIRECTX, 'w') as archive:
                for name in ('D3DCompiler_43', 'D3DX9_43', 'd3dx11_43'):
                    archive.writestr(f'build/native/release/bin/x64/{name}.dll', name)
        folder = self.site_files / f'Patch{version}'
        (folder / 'full').mkdir(parents=True)
        files = {'Binaries/Win64/UDK.exe': ENGINE, 'Engine/Shaders/a.usf': 'shader', 'Engine/Config/Base.ini': 'x', 'UDKGame/Content/map.upk': f'map {version}',
                 'UDKGame/Content/old.upk': 'old', 'UDKGame/Movies/intro.bik': 'movie', 'Binaries/Win32/UDK.exe': 'old',
                 'UDKGame/Config/DefaultGame.ini': 'MaxPlayers=64\r\nMaxSpectators=2\r\nServerName=Theirs\r\nKept=1\r\n',
                 'UDKGame/Config/DefaultRenegadeX.ini': 'bEnableRcon=True\r\nbLogRcon=True\r\nbListed=true\r\n[RenX_Game.Rx_Rcon_Out]\r\nAddress=studio\r\nPort=21337\r\n',
                 'UDKGame/Config/DefaultEngine.ini': '[URL]\r\nMap=x\r\nQueryPort=27015\r\n'}
        rows = []
        for name, text in files.items():
            if name in drop:
                continue
            data = text.encode()
            packed = b'pack' + data
            (folder / 'full' / self.digest(data).upper()).write_bytes(b'bad' if broken and 'map' in name else packed)
            rows.append(dict(Path=name.replace('/', '\\'), NewHash=self.digest(data).upper(), CompressedHash=self.digest(packed).upper(), FullReplaceSize=len(packed)))
        manifest = json.dumps(rows).encode()
        (folder / 'instructions.json').write_bytes(manifest)
        for name in ('release', 'tsserver'):
            (self.site_files / f'{name}.json').write_text(json.dumps(dict(game=dict(patch_path=folder.name, instructions_hash=self.digest(manifest).upper()))))

    def kill(self):
        for port, child in agent.ROOMS.items():
            agent.end_wine(port)
            agent.end_group(child, signal.SIGKILL)
            child.wait()
            child.stdin.close()

    def mode(self, name):
        (self.tools / 'mode').write_text(name)

    def port(self, game):
        (self.tools / 'exe').write_text(agent.GAMES[game]['steam']['exe'])
        port = agent.GAMES[game]['port']
        if game in KEYS and not agent.saved_key(port):
            self.assertEqual(self.call(port, 'status')[0]['key'], 'missing')
            self.assertEqual(self.call(port, 'key', secret=self.lock(KEYS[game]))[0]['key'], 'saved')
        return port

    def lock(self, value):
        """What an owner's browser does with a key."""
        (self.root / 'public.der').write_bytes(base64.b64decode(agent.public_key()))
        return base64.b64encode(subprocess.run(
            ['openssl', 'pkeyutl', '-encrypt', '-pubin', '-keyform', 'DER', '-inkey', str(self.root / 'public.der'), '-pkeyopt',
             'rsa_padding_mode:oaep', '-pkeyopt', 'rsa_oaep_md:sha256'], input=value.encode(), stdout=subprocess.PIPE, check=True).stdout).decode()

    def call(self, port, action, **extra):
        reply = agent.apply(dict(action=action, port=port, job=str(uuid.uuid4()), **extra))
        return reply, next((room for room in reply['rooms'] if room['port'] == port), {'state': 'stopped'})

    def until(self, port, state, action='status'):
        reply, room = self.call(port, action)
        deadline = time.monotonic() + 15
        while room['state'] != state and time.monotonic() < deadline:
            self.assertIn(room['state'], ('starting', 'stopping'), room)
            time.sleep(.1)
            reply, room = self.call(port, 'status')
        self.assertEqual(room['state'], state, room)
        return reply, room

    def launch(self, port):
        return json.loads((agent.ROOT / str(port) / 'launch.json').read_text())

    def test_aneurism_persistent_room_overrides_and_clean_shutdown(self):
        port = self.port('aneurism-iv')
        world = agent.ROOT / str(port) / 'world'
        self.call(port, 'configure', limit=5)
        # The game says it started a few seconds before its map opens.
        closed = agent.ROOT / str(port) / 'closed'
        closed.parent.mkdir(exist_ok=True)
        closed.touch()
        self.call(port, 'start')
        log = agent.room_log(port, agent.ROOMS[port])
        for _ in range(100):
            if log.exists() and b'Server started.' in log.read_bytes(): break
            time.sleep(.1)
        else:
            self.fail('The game did not start')
        self.assertEqual(self.call(port, 'status')[1]['state'], 'starting')
        closed.unlink()
        self.until(port, 'online')
        config = world / 'config/server.d/playbound.cfg'
        self.assertEqual(config.read_text(), f'hostname "PlayBound {port}"\nmaxplayers 5\nmap "nm_nightmare"\n')
        self.assertFalse(agent.world_file(world).exists())
        self.until(port, 'stopped', 'stop')
        self.assertEqual(agent.world_file(world).read_text(), 'saved')
        original = world / 'config/server.cfg'
        original.write_text('sv_reports 1\n')
        agent.steam_command(port, 'misery')
        self.assertIn('map "nm_misery"', config.read_text())
        self.assertEqual(original.read_text(), 'sv_reports 1\n')
        self.assertNotIn(TOKEN, config.read_text())

    def test_every_game_installs_saves_and_restores(self):
        self.assertEqual(len(GAMES), 25)
        for game in GAMES:
            with self.subTest(game=game):
                port = self.port(game)
                if not agent.GAMES[game].get('fixed'):
                    self.call(port, 'configure', limit=5)
                reply, room = self.until(port, 'online', 'start')
                launch = self.launch(port)
                # One process from the download to the last save.
                self.assertEqual(launch['pid'], agent.ROOMS[port].pid)
                self.assertTrue(Path(launch['cwd']).is_relative_to(
                    agent.ROOT / str(port) / 'game' if 'totem' in agent.GAMES[game]['steam'] or game == 'unfortunate-spacemen' else agent.steam_folder(game)))
                self.assertNotIn('password', room['log'])
                for part in KEYS.get(game, '').split(':') if game in KEYS else []:
                    self.assertNotIn(part, json.dumps(reply))
                self.assertEqual(room['players'], PLAYERS.get(game))
                self.assertEqual('joinPassword' in room, game in (
                    'valheim', 'core-keeper', 'ark-survival-evolved', 'ark-survival-ascended', 'enshrouded'))
                self.assertEqual('adminPassword' in room, game == 'satisfactory')
                if agent.GAMES[game].get('world'):
                    with self.assertRaises(ValueError):
                        self.call(port, 'backup')
                reply, room = self.until(port, 'stopped', 'stop')
                self.assertEqual(reply['worldReady'], bool(agent.GAMES[game].get('world')))
                self.assertTrue(self.call(port, 'backup')[0]['backup'])
                if not agent.GAMES[game].get('world'):
                    continue
                saved = agent.world_file(agent.ROOT / str(port) / 'world')
                saved.write_text('griefed')
                self.call(port, 'restore')
                self.assertNotEqual(saved.read_text(), 'griefed')
                if game != 'barotrauma':
                    self.assertEqual(saved.read_text(), 'saved')
                self.until(port, 'online', 'start')
                self.until(port, 'stopped', 'stop')

    @patch.dict(os.environ, DISPLAY=':88', WAYLAND_DISPLAY='wayland-88')
    def test_launch_settings(self):
        for game in GAMES:
            port = self.port(game)
            self.until(port, 'online', 'start')
            args, world = self.launch(port)['args'], agent.ROOT / str(port) / 'world'
            joined = ' '.join(args)
            if game == 'valheim':
                self.assertEqual(args[args.index('-password') + 1], self.call(port, 'status')[1]['joinPassword'])
                self.assertEqual(args[args.index('-public') + 1], '0')
            if game == 'rust':
                seed = args[args.index('+server.seed') + 1]
                self.assertIn('+rcon.ip 127.0.0.1', joined)
                self.assertNotIn('rcon.password', joined)
            if game == 'project-zomboid':
                self.assertNotIn('-Xmx8g -Dzomboid', joined)
                self.assertRegex(joined, r'-Xmx[2-8]g -cp java/\. zombie\.network\.GameServer')
                config = world / 'Server/PlayBound.ini'
                config.write_text(config.read_text() + 'PVP=false\n')
            if game == '7-days-to-die':
                config = world / 'serverconfig.xml'
                self.assertIn('BloodMoonFrequency', config.read_text())
                self.assertNotIn('value="1"', config.read_text())
            if game == 'palworld':
                config = world / 'Config/LinuxServer/PalWorldSettings.ini'
                config.write_text(config.read_text().replace('RCONEnabled=False', 'ExpRate=2.0,ServerDescription="a, (b",CrossplayPlatforms=(Steam,Xbox),RCONEnabled=True'))
            if game == 'core-keeper':
                self.assertEqual(self.launch(port)['display'], ':7')
                self.assertEqual(args[args.index('-password') + 1], self.call(port, 'status')[1]['joinPassword'])
                config = world / 'ServerConfig.json'
                config.write_text(json.dumps({**json.loads(config.read_text()), 'gameId': 'kept', 'worldName': 'Mine', 'maxNumberPlayers': 99}))
            if game == 'necesse':
                self.assertRegex(joined, r'^-Xmx[1-4]g -jar .*/Server\.jar -nogui -world PlayBound')
            if game == 'ark-survival-evolved':
                config = world / 'Config/LinuxServer/GameUserSettings.ini'
                password = self.call(port, 'status')[1]['joinPassword']
                self.assertIn(f'ServerPassword={password}\n', config.read_text())
                self.assertIn('[/Script/ShooterGame.ShooterGameUserSettings]\nVersion=5\n', config.read_text())
                self.assertNotIn(password, joined)
                config.write_text(config.read_text() + 'MessageOfTheDay=\u0416\n', 'utf-16')
            if game == 'ark-survival-ascended':
                config = world / 'Config/WindowsServer/GameUserSettings.ini'
                self.assertIn(f'-port={port}', args)
                for secret in ('ServerPassword', 'ServerAdminPassword'):
                    self.assertNotIn(secret, joined)
                config.write_text(config.read_text() + 'XPMultiplier=2\n')
            if game == 'enshrouded':
                config = world / 'enshrouded_server.json'
                saved = json.loads(config.read_text())
                self.assertEqual(saved['userGroups'][0]['password'], self.call(port, 'status')[1]['joinPassword'])
                saved.update(queryPort=1, gameSettingsPreset='Relaxed')
                saved['userGroups'].insert(0, dict(name='Admin', password='mine'))
                # The game replaces its settings file instead of writing through our link.
                real = agent.steam_folder(game) / 'enshrouded_server.json'
                real.unlink()
                real.write_text(json.dumps(saved))
            if agent.GAMES[game]['steam'].get('wine'):
                self.assertEqual(self.launch(port)['wine'], str(agent.ROOT / str(port) / 'wine'))
                self.assertEqual(bool(self.launch(port)['display']), game not in ('enshrouded', 'ark-survival-ascended'))
            if 'totem' in agent.GAMES[game]['steam']:
                config = agent.ROOT / str(port) / 'game/UDKGame/Config'
                text = ''.join(path.read_text() for path in sorted(config.iterdir()))
                for part in ('MaxPlayers=16', f'ServerName=PlayBound {port}', 'Kept=1', 'bEnableRcon=False', 'bListed=false', 'Address=\n',
                             f'Port={port}', f'QueryPort={port + 2}'):
                    self.assertIn(part, text)
                self.assertNotIn('studio', text)
                self.assertEqual('d3dcompiler_43' in self.launch(port)['dlls'], game == 'renegade-x')
            if game == 'barotrauma':
                config = world / 'serversettings.xml'
                config.write_text(config.read_text().replace('ModeSelectionMode="Vote"', 'ModeSelectionMode="Manual"')
                                  .replace('MaxPlayers="16"', 'maxplayers="99"'))
            if game in agent.SOURCE_QUERY and 'maps' in agent.GAMES[game] and agent.GAMES[game]['maps']:
                self.assertIn('+sv_lan 0', joined)
                self.assertNotIn('rcon', joined)
            if game == 'counter-strike-2':
                self.assertIn(f'+sv_setsteamaccount {TOKEN} +map de_dust2', joined)
            if game == 'unturned':
                config = world / 'Server/Commands.dat'
                config.write_text(config.read_text() + 'Cheats\nport 1\n')
            if game == 'dont-starve-together':
                config = world / 'PlayBound/Cluster_1/cluster.ini'
                self.assertEqual((config.parent / 'cluster_token.txt').read_text(), KEYS[game])
                self.assertNotIn(KEYS[game], joined)
                config.write_text(config.read_text().replace('[GAMEPLAY]', '[GAMEPLAY]\ngame_mode=endless'))
            if game == 'unfortunate-spacemen':
                room = agent.ROOT / str(port) / 'game/UnfortunateSpacemen'
                self.assertIn(f'-SetSteamAccount={TOKEN}', args)
                self.assertFalse((room / 'Binaries/Win64/steam_appid.txt').exists())
                self.assertIn('TotalPlayers=16', (room / 'Saved/Config/WindowsServer/Game.ini').read_text())
            if game == 'aneurism-iv':
                self.assertEqual(args[args.index('-gslt') + 1], TOKEN)
                self.assertEqual((agent.ROOT / str(port) / 'owner').read_text(), f'setrank {OWNER} community.admin\n')
            if game == 'satisfactory':
                self.assertEqual(self.launch(port)['config'], str(agent.ROOT / str(port) / '.config'))
                self.assertIn(f'-ReliablePort={port + 1}', args)
            self.until(port, 'stopped', 'stop')
            self.until(port, 'online', 'start')
            if game == 'ark-survival-evolved':
                text = config.read_text('utf-16')
                self.assertIn('MessageOfTheDay=\u0416', text)
                self.assertEqual(text.count('ServerPassword='), 1)
            if game == 'ark-survival-ascended':
                self.assertIn('XPMultiplier=2', config.read_text())
            if game == 'unturned':
                lines = config.read_text().splitlines()
                self.assertEqual([line for line in lines if line.lower().startswith('port')], [f'Port {port}'])
                self.assertIn('Cheats', lines)
                self.assertEqual(lines.count('PvP'), 1)
            if game == 'dont-starve-together':
                text = config.read_text()
                self.assertIn('game_mode=endless', text)
                self.assertEqual(text.count('max_players=8'), 1)
            if game == 'enshrouded':
                saved = json.loads(config.read_text())
                self.assertEqual((saved['queryPort'], saved['gameSettingsPreset'], [g['name'] for g in saved['userGroups']]),
                                 (port, 'Relaxed', ['Admin', 'Friend']))
            if game == 'barotrauma':
                text = config.read_text()
                for part in ('ModeSelectionMode="Manual"', 'MaxPlayers="16"', 'karma="on"', 'IsPublic="False"'):
                    self.assertIn(part, text)
                self.assertNotIn('99', text)
            if game == 'core-keeper':
                self.assertEqual(json.loads(config.read_text()), dict(world=0, worldName='Mine', gameId='kept', maxNumberPlayers=8))
            if game == 'rust':
                args = self.launch(port)['args']
                self.assertEqual(args[args.index('+server.seed') + 1], seed)
            if game == 'project-zomboid':
                self.assertEqual(config.read_text().count('PVP=false'), 1)
                self.assertEqual(config.read_text().count('DefaultPort='), 1)
            if game == 'palworld':
                text = config.read_text()
                for option in ('ExpRate=2.0', 'ServerDescription="a, (b"', 'CrossplayPlatforms=(Steam,Xbox)', 'RCONEnabled=False'):
                    self.assertEqual(text.count(option), 1, text)
            self.until(port, 'stopped', 'stop')

    def test_satisfactory_is_claimed_for_its_owner(self):
        port = self.port('satisfactory')
        room = self.until(port, 'online', 'start')[1]
        self.assertRegex(room['adminPassword'], '^[a-z]{12}$')
        # Only this machine can reach the server until it has an owner.
        runs = agent.ROOT / str(port) / 'runs'
        self.assertEqual(runs.read_text().split(), ['private', 'public'])
        claim = agent.ROOT / str(port) / 'world/claim.json'
        self.assertEqual(json.loads(claim.read_text())['adminPassword'], room['adminPassword'])
        # Nothing to save until the owner has created a world.
        empty = agent.ROOT / str(port) / 'empty'
        empty.touch()
        self.assertFalse(self.until(port, 'stopped', 'stop')[0]['worldReady'])
        self.assertEqual(self.until(port, 'online', 'start')[1]['adminPassword'], room['adminPassword'])
        self.assertEqual(runs.read_text().split(), ['private', 'public', 'public'])
        # An owner who changes the password in the game keeps their server.
        claim.write_text(json.dumps(dict(adminPassword='changed')))
        self.assertEqual(self.call(port, 'status')[1]['state'], 'online')
        empty.unlink()
        self.assertFalse(self.until(port, 'stopped', 'stop')[0]['worldReady'])

    def test_an_unclaimed_satisfactory_server_never_goes_public(self):
        port = self.port('satisfactory')
        (agent.ROOT / str(port)).mkdir()
        (agent.ROOT / str(port) / 'broken').touch()
        self.until(port, 'failed', 'start')
        self.assertEqual((agent.ROOT / str(port) / 'runs').read_text().split(), ['private'])

    def test_an_edition_uses_its_base_game_without_disturbing_it(self):
        base, edition = self.port('team-fortress-2'), self.port('team-fortress-2:tf2-classified')
        self.until(edition, 'online', 'start')
        folder = agent.steam_folder('team-fortress-2')
        args = self.launch(edition)['args']
        self.assertEqual(args[args.index('-tf_path') + 1], str(folder))
        self.assertTrue((folder / 'steamapps/appmanifest_232250.acf').is_file())
        # Updating files under a running server would break it.
        (folder / 'steamapps/appmanifest_232250.acf').write_text('"StateFlags" "6"')
        self.until(base, 'online', 'start')
        self.assertIn('"6"', (folder / 'steamapps/appmanifest_232250.acf').read_text())
        self.until(edition, 'stopped', 'stop')
        self.until(base, 'stopped', 'stop')
        self.until(base, 'online', 'start')
        self.assertIn('"4"', (folder / 'steamapps/appmanifest_232250.acf').read_text())
        self.until(base, 'stopped', 'stop')

    @unittest.skipIf(agent.own_address() == '127.0.0.1', 'needs a network address')
    def test_a_server_that_ignores_loopback_questions_still_reports_online(self):
        port = self.port('no-more-room-in-hell')
        (agent.ROOT / str(port)).mkdir()
        (agent.ROOT / str(port) / 'deaf').touch()
        self.assertEqual(self.until(port, 'online', 'start')[1]['players'], 1)
        self.until(port, 'stopped', 'stop')

    def test_ini_edits_keep_everything_else(self):
        text = agent.set_options('[Other]\nserverpassword=keep\n[ServerSettings]\nServerPassword=old\nXPMultiplier=2\n',
                                 'ServerSettings', dict(ServerPassword='new'))
        self.assertEqual(text, '[Other]\nserverpassword=keep\n[ServerSettings]\nServerPassword=new\nXPMultiplier=2\n')
        self.assertEqual(agent.set_options('', 'A', dict(b=1)), '[A]\nb=1\n')

    def test_source_games_change_maps_with_a_restart(self):
        port = self.port('counter-strike-source')
        self.assertEqual(self.until(port, 'online', 'start')[1]['map'], 'de_dust2')
        self.call(port, 'map', map='cs_office')
        room = self.until(port, 'online')[1]
        self.assertEqual((room['map'], room['players'], room['bots']), ('cs_office', 1, 2))
        self.assertEqual((agent.ROOT / str(port) / '.steam/sdk32/steamclient.so').read_text(), 'client')
        self.until(port, 'stopped', 'stop')

    def test_the_virtual_display_ends_with_its_game(self):
        for ending in ('stop', 'crash'):
            port = self.port('core-keeper')
            self.until(port, 'online', 'start')
            display = Path('/proc', (self.tools / 'display').read_text())
            self.assertTrue(display.exists())
            if ending == 'stop':
                self.until(port, 'stopped', 'stop')
            else:
                agent.ROOMS[port].kill()
            deadline = time.monotonic() + 5
            while display.exists() and display.joinpath('stat').read_text().split()[2] != 'Z' and time.monotonic() < deadline:
                time.sleep(.05)
            self.assertTrue(not display.exists() or display.joinpath('stat').read_text().split()[2] == 'Z')

    def test_download_can_be_canceled_and_failures_explain_themselves(self):
        port = self.port('rust')
        self.mode('slow')
        reply, room = self.call(port, 'start')
        self.assertEqual((room['state'], room['detail']), ('starting', 'downloading'))
        self.assertIn('progress', room['log'])
        group = agent.ROOMS[port].pid
        self.assertEqual(self.call(port, 'stop')[1]['state'], 'stopped')
        deadline = time.monotonic() + 5
        while time.monotonic() < deadline:
            try:
                os.killpg(group, 0)
            except ProcessLookupError:
                break
            time.sleep(.05)
        else:
            self.fail('SteamCMD survived the cancel')
        self.mode('offline')
        reply, room = self.until(port, 'failed', 'start')
        self.assertEqual(room['detail'], 'download')
        copy = self.tools / 'agent.py'
        copy.write_text(copy.read_text().replace('"diskGB":20', '"diskGB":1000000').replace('min(30, ', '('))
        reply, room = self.until(port, 'failed', 'start')
        self.assertEqual(room['detail'], 'disk')

    def test_wine_helpers_end_with_their_game(self):
        for ending in ('stop', 'crash'):
            port = self.port('enshrouded')
            self.until(port, 'online', 'start')
            helper = Path('/proc', (agent.ROOT / str(port) / 'wine/helper').read_text())
            self.assertTrue(helper.exists())
            if ending == 'crash':
                agent.ROOMS[port].kill()
                agent.ROOMS[port].wait()
                self.until(port, 'online', 'start')
            else:
                self.until(port, 'stopped', 'stop')
            self.assertTrue(not helper.exists() or helper.joinpath('stat').read_text().split()[2] == 'Z')
        self.until(port, 'stopped', 'stop')

    def test_totem_games_follow_the_current_release(self):
        port = self.port('firestorm')
        install = agent.steam_folder('firestorm')
        self.until(port, 'online', 'start')
        self.assertFalse((install / 'UDKGame/Movies').exists() or (install / 'Binaries/Win32').exists())
        self.until(port, 'stopped', 'stop')
        # A bad download never replaces a checked file, and a half-updated copy never starts.
        self.publish(2, broken=True)
        self.assertEqual(self.until(port, 'failed', 'start')[1]['detail'], 'download')
        self.assertEqual((install / 'UDKGame/Content/map.upk').read_text(), 'map 1')
        self.publish(3, drop=['UDKGame/Content/old.upk'])
        self.until(port, 'online', 'start')
        self.assertEqual((install / 'UDKGame/Content/map.upk').read_text(), 'map 3')
        self.assertFalse((install / 'UDKGame/Content/old.upk').exists())
        self.until(port, 'stopped', 'stop')
        # The installed release still starts when the publisher is unreachable.
        (self.site_files / 'tsserver.json').unlink()
        self.until(port, 'online', 'start')
        self.until(port, 'stopped', 'stop')

    def test_a_release_cannot_write_outside_its_folder(self):
        row = dict(NewHash='a', CompressedHash='b', FullReplaceSize=1)
        for name in ('UDKGame\\..\\..\\x', 'C:\\x', '\\x'):
            with self.assertRaises(ValueError):
                agent.totem_members([dict(row, Path=name)])
        with self.assertRaises(ValueError):
            agent.totem_members([dict(row, Path='Engine\\a'), dict(row, Path='Engine\\A')])

    def test_an_installed_game_starts_when_steam_is_unreachable(self):
        port = self.port('valheim')
        self.until(port, 'online', 'start')
        self.until(port, 'stopped', 'stop')
        self.mode('offline')
        self.until(port, 'online', 'start')
        # An interrupted update leaves mixed files. Never launch those.
        self.until(port, 'stopped', 'stop')
        manifest = agent.ROOT / 'steam/valheim/steamapps/appmanifest_896660.acf'
        manifest.write_text('"StateFlags"\t"1026"')
        self.assertEqual(self.until(port, 'failed', 'start')[1]['detail'], 'download')

    def test_slow_save_is_reported_and_never_interrupted(self):
        port = self.port('valheim')
        self.until(port, 'online', 'start')
        (agent.ROOT / str(port) / 'slow').write_text('2')
        wait = agent.stop_steam.__defaults__
        self.addCleanup(setattr, agent.stop_steam, '__defaults__', wait)
        agent.stop_steam.__defaults__ = (.2,)
        reply, room = self.call(port, 'stop')
        self.assertEqual(room['state'], 'stopping')
        self.assertEqual(json.loads((agent.ROOT / 'rooms.json').read_text()), {})
        for action in ('start', 'restart', 'backup'):
            with self.assertRaises(ValueError):
                self.call(port, action)
        self.assertEqual(self.call(port, 'stop')[1]['state'], 'stopping')
        self.assertTrue(self.until(port, 'stopped')[0]['worldReady'])

    def test_an_exit_during_a_status_check_is_a_finished_stop(self):
        port = self.port('valheim')
        self.until(port, 'online', 'start')
        (agent.ROOT / str(port) / 'slow').write_text('1')
        with patch.object(agent.stop_steam, '__defaults__', (.2,)):
            self.call(port, 'stop')
        with patch.object(agent, 'probe', lambda p: agent.ROOMS[p].wait() and None):
            self.assertEqual(self.call(port, 'status')[1]['state'], 'stopping')
        self.assertTrue(self.until(port, 'stopped')[0]['worldReady'])

    def test_a_crash_after_launch_is_not_a_download_problem(self):
        port = self.port('7-days-to-die')
        (agent.ROOT / str(port)).mkdir()
        (agent.ROOT / str(port) / 'crash').touch()
        self.assertNotIn('detail', self.until(port, 'failed', 'start')[1])

    def test_service_shutdown_saves_every_world(self):
        port = self.port('palworld')
        self.until(port, 'online', 'start')
        agent.stop_all()
        self.assertEqual(agent.ROOMS, {})
        self.assertTrue(agent.world_file(agent.ROOT / str(port) / 'world').is_file())

    def test_a_key_is_required_checked_and_kept_private(self):
        port = agent.GAMES['dont-starve-together']['port']
        with self.assertRaises(ValueError):
            self.call(port, 'start')
        for wrong in (self.lock('short'), self.lock('two words ' * 4), 'A' * 342 + '==', 'not base64', None):
            with self.assertRaises(ValueError):
                self.call(port, 'key', secret=wrong)
        self.assertEqual(self.call(port, 'status')[0]['key'], 'missing')
        self.assertNotIn('key', self.call(agent.GAMES['valheim']['port'], 'status')[0])
        with self.assertRaises(ValueError):
            self.call(agent.GAMES['valheim']['port'], 'key', secret=self.lock(KEYS['dont-starve-together']))
        self.port('dont-starve-together')
        for path in (agent.ROOT / 'machine-key.pem', agent.ROOT / str(port) / 'game-key'):
            self.assertEqual(path.stat().st_mode & 0o777, 0o600)
        self.until(port, 'online', 'start')
        with self.assertRaises(ValueError):
            self.call(port, 'key', secret=self.lock(KEYS['dont-starve-together']))

    def test_a_refused_key_stops_the_game_and_can_be_replaced(self):
        port = self.port('dont-starve-together')
        (agent.ROOT / str(port) / 'refuse').touch()
        reply, room = self.until(port, 'failed', 'start')
        self.assertEqual((room['detail'], reply['key']), ('key', 'saved'))
        self.assertIsNotNone(agent.ROOMS[port].poll())
        self.assertEqual(self.call(port, 'status')[1]['detail'], 'key')
        (agent.ROOT / str(port) / 'refuse').unlink()
        self.assertEqual(self.call(port, 'key', secret=self.lock(KEYS['dont-starve-together']))[1]['state'], 'stopped')
        self.until(port, 'online', 'start')

    def test_connector_sends_only_locked_keys(self):
        port, sent = agent.GAMES['unturned']['port'], []
        reply = lambda request: sent.append(request) or dict(rooms=[], free=1, key='saved')
        job = lambda game, secret: dict(key=str(uuid.uuid4()), payload=dict(action='key', game=game, secret=secret))
        with patch.object(connector, 'local', side_effect=reply):
            self.assertEqual(connector.execute(job('unturned', self.lock(TOKEN)))['key'], 'saved')
            for game, secret in (('unturned', TOKEN), ('valheim', self.lock(TOKEN))):
                with self.assertRaises(ValueError):
                    connector.execute(job(game, secret))
        self.assertEqual([request['port'] for request in sent], [port])
        # The whole request has to fit in one line that the agent reads.
        self.assertLess(len(json.dumps(sent[0])), 1024)

    def test_connector_offers_games_that_fit_in_memory(self):
        def games(gigabytes, steamcmd=True, libraries=True, key='k'):
            sizes = {'SC_PAGE_SIZE': 4096, 'SC_PHYS_PAGES': int(gigabytes * 1024**3 / 4096)}
            access = lambda path, mode: steamcmd and str(path) == '/usr/games/steamcmd'
            with patch.object(connector.os, 'sysconf', side_effect=sizes.get), patch.object(connector.os, 'access', access), \
                    patch.object(connector.Path, 'exists', lambda path: libraries or str(path) == '/'), \
                    patch.object(connector, 'forge', side_effect=OSError), patch.object(connector, 'STATE', Path('/')), \
                    patch.object(connector, 'public_key', return_value=key):
                return {game for game in connector.capabilities()['games'] if game in GAMES}
        self.assertEqual(games(1.7), set())
        small = {'valheim', 'project-zomboid', 'team-fortress-2', 'necesse', 'barotrauma', 'team-fortress-2:tf2-classified', 'fistful-of-frags',
                 'counter-strike-2', 'unturned', 'dont-starve-together'}
        self.assertEqual(games(3.8), small | {
            'core-keeper', 'counter-strike-source', 'no-more-room-in-hell', 'alien-swarm:alien-swarm-reactive-drop', 'firestorm', 'unfortunate-spacemen'})
        self.assertEqual(games(3.8, libraries=False), small)
        self.assertEqual(games(7.6), set(GAMES) - {'ark-survival-ascended'})
        self.assertEqual(games(15.5), set(GAMES))
        self.assertEqual(games(15.5, key=None), set(GAMES) - set(KEYS))
        self.assertEqual(games(64, steamcmd=False), {'renegade-x', 'firestorm'})

    def test_connector_passes_the_password_and_download_state(self):
        port = agent.GAMES['valheim']['port']
        for room in (dict(state='starting', detail='downloading'), dict(state='stopping'),
                     dict(state='online', joinPassword='abcdefgh', map='world'),
                     dict(state='online', adminPassword='abcdefghijkl', map='world')):
            with patch.object(connector, 'local', return_value=dict(rooms=[dict(room, port=port)], free=1)):
                result = connector.execute(dict(key=str(uuid.uuid4()), payload=dict(action='status', game='valheim')))
            self.assertEqual(result.get('detail'), room.get('detail'))
            self.assertEqual(result.get('joinPassword'), room.get('joinPassword'))
            self.assertEqual(result.get('adminPassword'), room.get('adminPassword'))
            self.assertEqual(result.get('phase'), None if room['state'] == 'online' else room['state'])


if __name__ == '__main__':
    unittest.main()
