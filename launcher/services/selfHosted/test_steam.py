"""Steam rooms with a stand-in SteamCMD and stand-in engines. Nothing is downloaded."""
import json
import os
from pathlib import Path
import signal
import socket
import subprocess
import sys
import tempfile
import time
import unittest
import uuid
from unittest.mock import patch
import agent
import connector

GAMES = [game for game, spec in agent.GAMES.items() if 'steam' in spec]

# Stand-in for /usr/games/steamcmd. PB_STEAM picks the outcome of a run.
STEAMCMD = r'''#!/usr/bin/python3 -I
import os, pathlib, sys, time
assert sys.argv[1] == '+force_install_dir' and sys.argv[3:5] == ['+login', 'anonymous'] and sys.argv[-1] == '+quit', sys.argv
assert not any(k.startswith('XDG_') for k in os.environ)
install, app = pathlib.Path(sys.argv[2]), sys.argv[6]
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
for name in ('linux64/steamclient.so', 'steamclient.so'):
    (install / name).parent.mkdir(exist_ok=True)
    (install / name).write_text('client')
(install / 'serverconfig.xml').write_text('<ServerSettings><property name="ServerPort" value="1"/><property name="BloodMoonFrequency" value="7"/></ServerSettings>')
(install / 'ProjectZomboid64.json').write_text('{"mainClass":"zombie/network/GameServer","classpath":["java/."],"vmArgs":["-Xmx8g","-Dzomboid.steam=1"]}')
(install / 'steamapps').mkdir(exist_ok=True)
(install / f'steamapps/appmanifest_{app}.acf').write_text('"StateFlags"\t\t"4"')
'''

# Stand-in engine. It opens the real room port and saves only when asked properly.
ENGINE = r'''#!/usr/bin/python3 -I
import base64, http.server, json, os, pathlib, re, signal, socket, sys, threading, time
args = sys.argv[1:]
game = pathlib.Path(os.getcwd()).name
value = lambda flag: args[args.index(flag) + 1]
room = pathlib.Path(os.environ['HOME'])
world, port = room / 'world', int(room.name)
(room / 'launch.json').write_text(json.dumps(dict(args=args, pid=os.getpid(), cwd=os.getcwd(), ld=os.environ.get('LD_LIBRARY_PATH'))))
assert (room / '.steam/sdk64/steamclient.so').read_text() == 'client'
udp = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
udp.bind(('0.0.0.0', port))
if game == '7-days-to-die':
    tcp = socket.create_server(('0.0.0.0', port))
saves = {'valheim': 'worlds_local/Dedicated.db', 'palworld': 'SaveGames/0/ABC/Level.sav',
         'rust': 'playbound/proceduralmap.2500.1.1.sav', 'project-zomboid': 'Saves/Multiplayer/PlayBound/players.db',
         '7-days-to-die': 'Saves/Navezgane/PlayBound/main.ttw'}
base = {'palworld': pathlib.Path('Pal/Saved'), 'rust': pathlib.Path('server')}.get(game, world)
def save():
    target = base / saves[game]
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text('saved')
def quit(*_):
    time.sleep(float((room / 'slow').read_text()) if (room / 'slow').exists() else 0)
    if game != 'palworld':
        save()
    os._exit(0)
wrong = lambda *_: os._exit(9)
signal.signal(signal.SIGINT, quit if game in ('valheim', 'palworld', 'rust') else wrong)
signal.signal(signal.SIGTERM, quit if game == '7-days-to-die' else wrong)
if (room / 'crash').exists():
    sys.exit(3)
time.sleep(.5)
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
        self.mode('install')
        # The helper runs as a separate process, so give it a copy with test paths.
        copy = self.tools / 'agent.py'
        source = Path(agent.__file__).read_text()
        for old, new in (("'/var/lib/playbound'", repr(str(self.root / 'rooms'))), ('/usr/games/steamcmd', str(self.tools / 'steamcmd')),
                         ('attempt * 5', '0')):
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

    def kill(self):
        for child in agent.ROOMS.values():
            agent.end_group(child, signal.SIGKILL)
            child.wait()
            child.stdin.close()

    def mode(self, name):
        (self.tools / 'mode').write_text(name)

    def port(self, game):
        (self.tools / 'exe').write_text(agent.GAMES[game]['steam']['exe'])
        return agent.GAMES[game]['port']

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

    def test_every_game_installs_saves_and_restores(self):
        self.assertEqual(len(GAMES), 5)
        for game in GAMES:
            with self.subTest(game=game):
                port = self.port(game)
                if not agent.GAMES[game].get('fixed'):
                    self.call(port, 'configure', limit=5)
                reply, room = self.until(port, 'online', 'start')
                launch = self.launch(port)
                # One process from the download to the last save.
                self.assertEqual(launch['pid'], agent.ROOMS[port].pid)
                self.assertEqual(Path(launch['cwd']), agent.ROOT / 'steam' / game)
                self.assertNotIn('password', room['log'])
                self.assertEqual(room['players'], 1 if game == 'palworld' else None)
                self.assertEqual('joinPassword' in room, game == 'valheim')
                with self.assertRaises(ValueError):
                    self.call(port, 'backup')
                reply, room = self.until(port, 'stopped', 'stop')
                self.assertTrue(reply['worldReady'])
                self.assertTrue(self.call(port, 'backup')[0]['backup'])
                saved = agent.world_file(agent.ROOT / str(port) / 'world')
                saved.write_text('griefed')
                self.call(port, 'restore')
                self.assertEqual(saved.read_text(), 'saved')
                self.until(port, 'online', 'start')
                self.until(port, 'stopped', 'stop')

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
            self.until(port, 'stopped', 'stop')
            self.until(port, 'online', 'start')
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
        copy.write_text(copy.read_text().replace('"diskGB":20', '"diskGB":1000000'))
        reply, room = self.until(port, 'failed', 'start')
        self.assertEqual(room['detail'], 'disk')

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
        with mock.patch.object(agent.stop_steam, '__defaults__', (.2,)):
            self.call(port, 'stop')
        with mock.patch.object(agent, 'probe', lambda p: agent.ROOMS[p].wait() and None):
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

    def test_connector_offers_games_that_fit_in_memory(self):
        def games(gigabytes, steamcmd=True):
            sizes = {'SC_PAGE_SIZE': 4096, 'SC_PHYS_PAGES': int(gigabytes * 1024**3 / 4096)}
            access = lambda path, mode: steamcmd and str(path) == '/usr/games/steamcmd'
            with patch.object(connector.os, 'sysconf', side_effect=sizes.get), patch.object(connector.os, 'access', access), \
                    patch.object(connector, 'forge', side_effect=OSError), patch.object(connector, 'STATE', Path('/')):
                return {game for game in connector.capabilities()['games'] if game in GAMES}
        self.assertEqual(games(1.9), set())
        self.assertEqual(games(3.8), {'valheim', 'project-zomboid'})
        self.assertEqual(games(7.6), set(GAMES))
        self.assertEqual(games(64, steamcmd=False), set())

    def test_connector_passes_the_password_and_download_state(self):
        port = agent.GAMES['valheim']['port']
        for room in (dict(state='starting', detail='downloading'), dict(state='stopping'),
                     dict(state='online', joinPassword='abcdefgh', map='world')):
            with patch.object(connector, 'local', return_value=dict(rooms=[dict(room, port=port)], free=1)):
                result = connector.execute(dict(key=str(uuid.uuid4()), payload=dict(action='status', game='valheim')))
            self.assertEqual(result.get('detail'), room.get('detail'))
            self.assertEqual(result.get('joinPassword'), room.get('joinPassword'))
            self.assertEqual(result.get('phase'), None if room['state'] == 'online' else room['state'])


if __name__ == '__main__':
    unittest.main()
