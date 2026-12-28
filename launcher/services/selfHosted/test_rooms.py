import json
import uuid
import unittest
from unittest.mock import patch
import connector
import agent


class MissionLimits(unittest.TestCase):
    def test_fixed_mission_limits_preserve_saved_room_settings(self):
        import tempfile
        from pathlib import Path
        with tempfile.TemporaryDirectory() as temp, patch.object(agent, 'ROOT', Path(temp)):
            port = agent.GAMES['arma-3']['port']
            original = agent.settings(port)
            self.assertEqual(original['limit'],10)
            saved = Path(temp) / (str(port)+'.settings')
            for old, expected in [(16,10), (11,10), (8,8)]:
                contents = json.dumps(dict(original, limit=old))
                saved.write_text(contents)
                self.assertEqual(agent.settings(port)['limit'],expected)
                self.assertEqual(saved.read_text(),contents)
            saved.write_text(json.dumps(dict(original,limit=17)))
            with self.assertRaises(ValueError):
                agent.settings(port)

class Mods(unittest.TestCase):
    """The library is stubbed. Every other step is the one that a machine runs."""
    def setUp(self):
        import io, tempfile, zipfile, hashlib
        from pathlib import Path
        holder = tempfile.TemporaryDirectory()
        self.addCleanup(holder.cleanup)
        self.world = Path(holder.name)/'30000/world'
        self.world.mkdir(parents=True)
        (self.world/'world.mt').touch()
        game = Path(holder.name)/'game'
        (game/'default').mkdir(parents=True)
        (game/'default/init.lua').touch()
        self.library, self.files, self.hashes = {}, {}, {}
        def package(ident, files, needs=(), low=None, kind='mod', score=1):
            data = io.BytesIO()
            with zipfile.ZipFile(data, 'w') as archive:
                for name, text in files.items():
                    archive.writestr(name, text)
            url = f'https://cdn.content.luanti.org/uploads/{ident.replace("/", "-")}.zip'
            self.files[url] = data.getvalue()
            self.library.update({
                ident+'/': dict(type=kind, title=ident.split('/')[1].title(), score=score),
                ident+'/releases/': [
                    dict(id=2, url=url, sha256='0'*64, min_minetest_version=dict(name='5.12')),
                    dict(id=1, url=url, sha256=hashlib.sha256(data.getvalue()).hexdigest(),
                         min_minetest_version=low and dict(name=low))],
                ident+'/dependencies/?only_hard=1': {ident: [dict(name=n, packages=p, is_optional=False) for n, p in needs]}})
        self.package = package
        for item in (patch.object(agent, 'mod_library', lambda path: self.library[path]),
                     patch.object(agent, 'mod_reply', lambda url, limit: self.files[url]),
                     patch.object(agent, 'MOD_GAME', game)):
            item.start()
            self.addCleanup(item.stop)

    def add(self, ident):
        agent.add_mod(self.world, ident, (5, 6))

    def test_installs_what_a_mod_needs_and_a_release_that_runs_here(self):
        self.package('ann/pipes', {'pipes-1/init.lua': 'x', 'pipes-1/mod.conf': 'name = pipes\n'},
                     [('default', ['some/game']), ('metal', ['a/game', 'bob/metal_pack', 'cy/other'])])
        self.package('a/game', {'g/init.lua': ''}, kind='game', score=99)
        self.package('bob/metal_pack', {'modpack.conf': '', 'metal/init.lua': 'm'}, score=5)
        self.package('cy/other', {'init.lua': ''}, score=2)
        self.add('ann/pipes')
        mods = agent.installed_mods(self.world)
        self.assertEqual({k: (m['release'], m['needs']) for k, m in mods.items()},
                         {'ann/pipes': (1, ['bob/metal_pack']), 'bob/metal_pack': (1, [])})
        self.assertEqual((self.world/'worldmods/pipes/init.lua').read_text(), 'x')
        with self.assertRaises(ValueError):
            agent.remove_mod(self.world, 'bob/metal_pack')
        self.add('ann/pipes')  # Adding again updates it in place.
        agent.remove_mod(self.world, 'ann/pipes')
        agent.remove_mod(self.world, 'bob/metal_pack')
        self.assertEqual(list((self.world/'worldmods').iterdir()), [])
        self.assertFalse((self.world.parent/'.mods.next').exists())

    def test_refuses_unsafe_or_unusable_packages_without_changing_the_world(self):
        import stat, zipfile
        link = zipfile.ZipInfo('init.lua')
        link.external_attr = (stat.S_IFLNK | 0o777) << 16
        self.package('x/up', {'../init.lua': ''})
        self.package('x/root', {'/init.lua': ''})
        self.package('x/link', {link: '/etc/passwd'})
        self.package('x/empty', {'readme.txt': ''})
        self.package('x/late', {'init.lua': ''}, low='5.9')
        self.package('x/alone', {'init.lua': ''}, [('ghost', [])])
        self.package('x/game', {'init.lua': ''}, kind='game')
        self.package('x/bad', {'init.lua': ''})
        self.files['https://cdn.content.luanti.org/uploads/x-bad.zip'] += b'!'
        self.package('x/mine', {'init.lua': ''})
        (self.world/'worldmods/mine').mkdir(parents=True)
        for name, reason in dict(up='unsafe', root='unsafe', link='unsafe', empty='unsafe', late='version',
                                 alone='needs', game='needs', bad='download', mine='clash').items():
            with self.subTest(name), self.assertRaisesRegex(agent.ModError, '^'+reason+'$'):
                self.add('x/'+name)
        self.assertEqual([p.name for p in (self.world/'worldmods').iterdir()], ['mine'])
        self.assertEqual(agent.installed_mods(self.world), {})

    def test_downloads_only_from_the_library(self):
        patch.stopall()
        for url in ('http://content.luanti.org/x', 'https://example.org/x', 'https://content.luanti.org@example.org/x', 'file:///etc/passwd'):
            with self.subTest(url), patch('urllib.request.urlopen') as opened, self.assertRaises(agent.ModError):
                agent.mod_reply(url, 10)
            opened.assert_not_called()

    def test_changes_wait_for_a_stopped_world(self):
        from unittest.mock import Mock
        root = self.world.parent.parent
        child = Mock()
        child.poll.return_value = None
        with patch.object(agent, 'ROOT', root), patch.dict(agent.ROOMS, {30000: child}), patch.object(agent, 'start_mod') as start:
            with self.assertRaisesRegex(ValueError, 'Stop the world'):
                agent.apply(dict(action='add-mod', port=30000, mod='ann/pipes'))
            with self.assertRaisesRegex(ValueError, 'Invalid mod'):
                agent.apply(dict(action='add-mod', port=27960, mod='ann/pipes'))
            start.assert_not_called()
        thread = Mock()
        thread.is_alive.return_value = True
        with patch.object(agent, 'ROOT', root), patch.dict(agent.MOD_JOBS, {30000: dict(id='ann/pipes', error=None, thread=thread)}):
            with self.assertRaisesRegex(ValueError, 'finish installing'):
                agent.apply(dict(action='start', port=30000))
        for payload in (dict(game='openarena', mod='a/b'), dict(game='luanti', mod='../b'), dict(game='luanti')):
            with self.subTest(payload), patch.object(connector, 'local') as local, self.assertRaises(ValueError):
                connector.execute(dict(key=str(uuid.uuid4()), payload=dict(action='add-mod', **payload)))
            local.assert_not_called()


class WorldCopies(unittest.TestCase):
    LINK = 'https://s3.rogly.net/playbound/forge-worlds/x.tar.gz?signature=1'

    def setUp(self):
        import tempfile
        from pathlib import Path
        holder = tempfile.TemporaryDirectory()
        self.addCleanup(holder.cleanup)
        self.root = Path(holder.name)
        self.first, self.second = (self.root/str(port)/'world' for port in (30000, 30001))
        self.first.mkdir(parents=True)
        self.second.parent.mkdir()
        (self.first/'deep').mkdir()
        (self.first/'world.mt').write_text('first')
        (self.first/'deep/map.sqlite').write_bytes(bytes(range(256)))

    def receive(self, data, digest=None, size=None):
        import hashlib, io
        with patch.object(agent, 'copy_request', lambda url, method: io.BytesIO(data)):
            agent.receive_world(self.LINK, digest or hashlib.sha256(data).hexdigest(), size or len(data), self.second)

    def packed(self):
        archive = self.root/'packed'
        agent.pack_world(self.first, archive)
        return archive.read_bytes()

    def test_a_copy_matches_and_keeps_the_world_that_was_there(self):
        self.receive(self.packed())
        self.assertEqual((self.second/'deep/map.sqlite').read_bytes(), bytes(range(256)))
        (self.second/'world.mt').write_text('older')
        self.receive(self.packed())
        self.assertEqual((self.second/'world.mt').read_text(), 'first')
        self.assertEqual((self.second.with_name('snapshot')/'world.mt').read_text(), 'older')
        self.assertEqual((self.first/'world.mt').read_text(), 'first')

    def test_a_bad_archive_leaves_the_world_alone(self):
        import io, tarfile
        def archive(*items):
            data = io.BytesIO()
            with tarfile.open(fileobj=data, mode='w:gz') as tar:
                for name, kind in items:
                    item = tarfile.TarInfo(name)
                    item.type, item.linkname = kind, '/etc/passwd'
                    tar.addfile(item)
            return data.getvalue()
        self.second.mkdir()
        (self.second/'world.mt').write_text('mine')
        good = self.packed()
        cases = [(good, dict(digest='0'*64), 'damaged'), (good, dict(size=len(good)-1), 'damaged'),
                 (good[:-9], dict(size=len(good)), 'damaged'), (b'not an archive', {}, 'damaged'),
                 (archive(('../world.mt', tarfile.REGTYPE)), {}, 'files'), (archive(('/world.mt', tarfile.REGTYPE)), {}, 'files'),
                 (archive(('world.mt', tarfile.SYMTYPE)), {}, 'files'), (archive(('world.mt', tarfile.LNKTYPE)), {}, 'files'),
                 (archive(('other', tarfile.REGTYPE)), {}, 'world'), (good, dict(size=3*1024**3), 'size')]
        for data, change, reason in cases:
            with self.subTest(reason=reason, change=change), self.assertRaisesRegex(agent.CopyError, '^'+reason+'$'):
                self.receive(data, **change)
            self.assertEqual((self.second/'world.mt').read_text(), 'mine')
            self.assertFalse(self.second.with_name('snapshot').exists())
        (self.first/'link').symlink_to('/etc/passwd')
        with self.assertRaisesRegex(agent.CopyError, 'files'):
            self.packed()

    def test_steps_need_our_storage_a_stopped_world_and_the_right_order(self):
        from unittest.mock import Mock
        for link in ('http://s3.rogly.net/playbound/forge-worlds/x', 'https://example.org/playbound/forge-worlds/x',
                     'https://s3.rogly.net/playbound/saves/x', 'https://s3.rogly.net/playbound/forge-worlds/../saves/x',
                     'https://s3.rogly.net:81/playbound/forge-worlds/x', 'https://a@s3.rogly.net/playbound/forge-worlds/x'):
            with self.subTest(link), self.assertRaises(ValueError):
                agent.copy_link(link)
        ident = str(uuid.uuid4())
        running = Mock()
        running.poll.return_value = None
        with patch.object(agent, 'ROOT', self.root):
            with patch.dict(agent.ROOMS, {30000: running}), self.assertRaisesRegex(ValueError, 'Stop the world'):
                agent.apply(dict(action='pack-world', port=30000, copy=ident))
            with self.assertRaisesRegex(ValueError, 'Pack the world first'):
                agent.apply(dict(action='send-world', port=30000, copy=ident, url=self.LINK))
            with self.assertRaisesRegex(ValueError, 'stays on its machine'):
                agent.apply(dict(action='pack-world', port=agent.GAMES['satisfactory']['port'], copy=ident))
            busy = Mock()
            busy.is_alive.return_value = True
            for state, blocked in (('packing', True), ('arriving', True), ('sending', False)):
                with self.subTest(state), patch.dict(agent.COPY_JOBS, {30000: dict(id=ident, state=state, thread=busy)}):
                    self.assertEqual(agent.copy_busy(30000, False), blocked)
        for change in (dict(game='openarena'), dict(copy='x'), dict(sha256='x'), dict(bytes='1')):
            payload = {**dict(action='receive-world', game='luanti', copy=ident, url=self.LINK, sha256='a'*64, bytes=1), **change}
            with self.subTest(change), patch.object(connector, 'local') as local, self.assertRaises(ValueError):
                connector.execute(dict(key=str(uuid.uuid4()), payload=payload))
            local.assert_not_called()


class Rooms(unittest.TestCase):
    def test_source_packages_require_real_queries_and_room_limits(self):
        from unittest.mock import Mock
        for port, query in ((27150,27150),(27120,27120),(2402,2403)):
            child = Mock()
            child.poll.return_value = None
            with self.subTest(port=port), patch.dict(agent.ROOMS,{port:child}), \
                    patch.dict(agent.LEVELS,{port:'default'}), patch.object(agent,'owns_socket',return_value=True) as owns, \
                    patch.object(agent,'settings',return_value={'limit':8}), patch.object(agent,'source_info') as info:
                info.return_value = ('map',3,2)
                self.assertEqual(agent.probe(port),dict(map='default',players=3,bots=2))
                info.assert_called_once_with(query, arma=port==2402)
                if port == 2402:
                    owns.assert_called_with(child,port,1)
                info.return_value = ('map',8,1)
                self.assertIsNone(agent.probe(port))
                info.side_effect = OSError()
                self.assertIsNone(agent.probe(port))
                owns.return_value = False
                info.reset_mock()
                self.assertIsNone(agent.probe(port))
                info.assert_not_called()

    def test_custom_runtime_settings_and_load_markers(self):
        from tempfile import TemporaryDirectory
        from pathlib import Path
        from unittest.mock import Mock
        import xml.etree.ElementTree as xml
        with TemporaryDirectory() as tmp, patch.object(agent,'ROOT',Path(tmp)), \
                patch.object(agent,'settings',return_value={'limit':8}), patch.object(agent,'owns_socket',return_value=True):
            base = Path(tmp)/'games'
            for port, marker in ((3303,'Waiting for users to connect.'),(23520,'...Load succeeds')):
                folder = Path(tmp)/str(port)
                folder.mkdir()
                source = base/agent.GAMES[agent.game_for(port)]['recipe']
                if port == 23520:
                    (source/'Packs').mkdir(parents=True)
                    (source/'UserData/Maps/Campaigns').mkdir(parents=True)
                    (source/'TrackmaniaServer').touch()
                args,cwd,env = agent.custom_command(port,base)
                if port == 23520:
                    self.assertIn('/lan',args)
                    cfg = xml.parse(cwd/'UserData/Config/playbound.txt')
                    self.assertEqual(cfg.findtext('server_options/max_players'),'8')
                    self.assertEqual(cfg.findtext('system_config/xmlrpc_allowremote'),'False')
                    self.assertEqual(len(xml.parse(cwd/'UserData/Maps/MatchSettings/playbound.txt').findall('map')),25)
                else:
                    self.assertEqual(env['BOT_PORT'],'3303')
                    self.assertEqual(env['BOT_NAME'],agent.custom_command(port,base)[2]['BOT_NAME'])
                child = Mock()
                child.poll.return_value = None
                with patch.dict(agent.ROOMS,{port:child}),patch.dict(agent.LEVELS,{port:'default'}):
                    agent.LOADED.discard(port)
                    self.addCleanup(agent.LOADED.discard,port)
                    (folder/'console.log').write_text('Starting')
                    self.assertIsNone(agent.probe(port))
                    (folder/'console.log').write_text(marker)
                    self.assertIsNone(agent.probe(port)['players'])
            folder = Path(tmp)/'2402'
            folder.mkdir()
            (base/'arma-3/battleye').mkdir(parents=True)
            for name in ('beserver_x64.so','beserver.so','eula.txt'):
                (base/'arma-3/battleye'/name).touch()
            (base/'arma-3/battleye').chmod(0o555)
            args,cwd,_ = agent.custom_command(2402,base)
            (base/'arma-3/battleye').chmod(0o755)
            self.assertTrue((cwd/'battleye').stat().st_mode & 0o200)
            self.assertIn('-port=2402',args)
            self.assertFalse((cwd/'battleye/beserver_x64.so').samefile(base/'arma-3/battleye/beserver_x64.so'))
            cfg = (folder/'server.cfg').read_text()
            for item in ('MP_COOP_m01.Stratis','BattlEye=1;','verifySignatures=2;','maxPlayers=8;'):
                self.assertIn(item,cfg)

    def test_waiting_map_is_specific_to_arma(self):
        with patch.object(agent.socket,'socket') as sock:
            udp = sock.return_value.__enter__.return_value
            udp.recv.return_value = b'\xff\xff\xff\xffI\x11PlayBound\0\0Arma3\0Waiting\0\0\0\0\x10\0'
            self.assertEqual(agent.source_reply('127.0.0.1',2403,b'q',arma=True),('Waiting',0,0))
            self.assertEqual(agent.source_reply('127.0.0.1',2403,b'q')[0],'')
            udp.recv.return_value = udp.recv.return_value.replace(b'Arma3',b'other')
            with self.assertRaises(ValueError):
                agent.source_reply('127.0.0.1',2403,b'q',arma=True)

    def test_open_fortress_protects_shared_tf2_and_repairs_incomplete_assets(self):
        from tempfile import TemporaryDirectory
        from pathlib import Path
        with TemporaryDirectory() as tmp, patch.object(agent,'ROOT',Path(tmp)), \
                patch.object(agent,'steam_installed',return_value=True), patch.object(agent,'in_use') as used, \
                patch.object(agent,'enough_space',return_value=True), patch.object(agent.subprocess,'run') as run:
            (agent.ROOT/'steam').mkdir()
            used.side_effect = [False,True]
            agent.steam_update('team-fortress-2')
            run.assert_not_called()
            self.assertEqual(used.call_args.args[0],agent.ROOT/'27150/runtime')
            used.side_effect = [False,False]
            run.return_value.returncode = 0
            agent.steam_update('team-fortress-2')
            self.assertIn('validate',run.call_args.args[0])

    def test_lobby_actions_are_scoped(self):
        for command in ({'type':'click','x':640,'y':1}, {'type':'key','key':'Alt+F4'},
                        {'type':'click','x':True,'y':0}, {'type':'preview','window':'root'}):
            with self.assertRaisesRegex(ValueError, 'Invalid lobby input'):
                agent.apply({'port':2310,'action':'rvgl','input':command})
        with self.assertRaisesRegex(ValueError, 'Invalid lobby'):
            agent.apply({'port':27960,'action':'rvgl','input':{'type':'preview'}})
        with self.assertRaisesRegex(ValueError, 'Start RVGL first'):
            agent.apply({'port':2310,'action':'rvgl','input':{'type':'preview'}})

    def test_hx_query_requires_coop_and_matching_limits(self):
        with patch.dict(agent.LEVELS, {7790:'01_NYC_UNATCOIsland'}), patch.object(agent, 'settings', return_value={'limit':8}), \
                patch.object(agent.socket, 'socket') as sock:
            udp = sock.return_value.__enter__.return_value
            packet = b'\\hostport\\7790\\mapname\\Island\\gametype\\HXGameInfo\\numplayers\\3\\maxplayers\\8\\queryid\\31.1\\final\\'
            udp.recv.return_value = packet
            self.assertEqual(agent.gamespy_info(7790)['players'], 3)
            udp.connect.assert_called_with(('127.0.0.1',7791))
            for invalid in [packet.replace(b'HXGameInfo', b'DM'),packet.replace(b'7790', b'7791'),packet[:-4]]:
                udp.recv.return_value = invalid
                self.assertIsNone(agent.gamespy_info(7790))

    def test_stock_shooter_queries(self):
        with patch.dict(agent.LEVELS, {28070: 'ffa_bespin', 12203: 'dm/mohdm1'}), \
                patch.object(agent, 'settings', return_value={'limit': 16}), \
                patch.object(agent.socket, 'socket') as sock:
            udp = sock.return_value.__enter__.return_value
            response = agent.PREFIX + b'statusResponse\n\\mapname\\ffa_bespin\\sv_maxclients\\16\n5 35 "one"\n2 0 "bot"\n'
            udp.recv.return_value = response
            self.assertEqual(agent.stock_shooter_info(28070), dict(map='ffa_bespin', players=1, bots=1))
            udp.send.assert_called_with(agent.PREFIX + b'getstatus\n')
            for packet in [response.replace(b'16', b'12'), response.replace(b'bespin', b'yavin'), b'']:
                udp.recv.return_value = packet
                self.assertIsNone(agent.stock_shooter_info(28070))
            udp.recv.return_value = agent.PREFIX + b'\x01statusResponse\n\\mapname\\dm/mohdm1\\sv_maxclients\\16\n35 "one"\n'
            self.assertEqual(agent.stock_shooter_info(12203), dict(map='dm/mohdm1', players=1, bots=None))
            udp.send.assert_called_with(agent.PREFIX + b'\x02getstatus\n')

    def test_cwr_validates_edition_and_excludes_two_reserved_slots(self):
        import struct, zlib

        def response(mod=b'csla-2.2', port=1986, serial=7, players=3, seats=18):
            data = bytearray(458)
            struct.pack_into('<HH', data, 0, len(data), 1)
            struct.pack_into('<I', data, 24, 0xfff1e8ac)
            struct.pack_into('<i', data, 284, 305)
            struct.pack_into('<i2xHiI80s', data, 336, seats, port, players, serial, mod)
            struct.pack_into('<I', data, 4, zlib.crc32(data))
            return bytes(data)

        with patch.dict(agent.LEVELS, {1986:'default'}), patch.object(agent, 'settings', return_value={'limit':16}), \
                patch.object(agent.os, 'urandom', return_value=struct.pack('<I', 7)), patch.object(agent.socket, 'socket') as sock:
            udp = sock.return_value.__enter__.return_value
            udp.recv.return_value = response()
            self.assertEqual(agent.cwr_info(1986), dict(map='default', players=3, bots=None))
            udp.connect.assert_called_with(('127.0.0.1', 1986))
            for packet in [response(b''), response(b'fdf-mod-1.3'), response(port=1985), response(serial=8),
                           response(players=17), response(seats=16), response()[:-1]+b'x', b'']:
                udp.recv.return_value = packet
                self.assertIsNone(agent.cwr_info(1986))

    def test_openmerc_reports_players_on_edition_query_port(self):
        with patch.dict(agent.LEVELS, {28912:'dm/nycdm1'}), patch.object(agent, 'settings', return_value={'limit':16}), \
                patch.object(agent.socket, 'socket') as sock:
            udp = sock.return_value.__enter__.return_value
            udp.recv.return_value = b'\\hostname\\PlayBound\\hostport\\28912\\mapname\\dm/nycdm1\\numplayers\\4\\maxplayers\\16\\final\\\\queryid\\2.1'
            self.assertEqual(agent.gamespy_info(28912)['players'], 4)
            udp.connect.assert_called_with(('127.0.0.1', 28913))
            udp.recv.return_value = udp.recv.return_value.replace(b'28912', b'28910')
            self.assertIsNone(agent.gamespy_info(28912))

    def test_ut_query_must_match_room(self):
        with patch.dict(agent.LEVELS, {27770: 'DM-Deck16]['}), \
                patch.object(agent, 'settings', return_value={'limit': 16}), \
                patch.object(agent.socket, 'socket') as sock:
            udp = sock.return_value.__enter__.return_value
            response = b'\\hostport\\27770\\mapname\\DM-Deck16][\\numplayers\\3\\maxplayers\\16\\final\\'
            udp.recv.return_value = response
            self.assertEqual(agent.gamespy_info(27770), dict(map='DM-Deck16][', players=3, bots=None))
            udp.connect.assert_called_with(('127.0.0.1', 27771))
            udp.send.assert_called_with(b'\\info\\')
            for packet in [response.replace(b'27770', b'7777'), response.replace(b'16', b'12'),
                           response.replace(b'\\3\\', b'\\17\\'), b'']:
                udp.recv.return_value = packet
                self.assertIsNone(agent.gamespy_info(27770))

    def test_wait_for_listener_before_join(self):
        game = 'openra:combined-arms'
        port = agent.GAMES[game]['port']
        for phase in ('starting', 'failed', 'online'):
            with self.subTest(phase=phase), patch.object(connector, 'local', return_value={
                'rooms': [dict(port=port, state=phase)], 'free': 1234,
            }):
                result = connector.execute(dict(key=str(uuid.uuid4()), payload=dict(action='status', game=game)))
                self.assertEqual(result['online'], phase == 'online')
                self.assertEqual(result.get('phase'), None if phase == 'online' else phase)

    def test_no_room_collisions(self):
        occupied = {}
        for game, spec in agent.GAMES.items():
            for offset in range(spec.get('rooms', 10)):
                port = spec['port'] + offset
                self.assertNotIn(port, occupied, game)
                self.assertEqual(agent.game_for(port), game)
                occupied[port] = game
        self.assertNotIn(agent.GAMES['assaultcube']['port'] + 1, occupied)

    def test_game_isolation(self):
        rooms = [dict(port=27960,state='online',map='oa_dm1',players=4),
                 dict(port=8304,state='online',map='dm1',players=None)]
        with patch.object(connector, 'local', return_value=dict(rooms=rooms,free=1024)) as local:
            job = dict(key=str(uuid.uuid4()),payload=dict(action='map',game='teeworlds',room=2,map='dm1'))
            result=connector.execute(job)
            self.assertEqual(result['port'],8304)
            self.assertEqual(result['map'],'dm1')
            self.assertIsNone(result['players'])
            self.assertEqual(local.call_args.args[0]['port'],8304)
            for bad in [dict(room=0),dict(room=True),dict(map='oa_dm2'),dict(map='dm1; quit'),dict(game='other')]:
                with self.assertRaises(ValueError):
                    connector.execute(dict(job,payload={**job['payload'],**bad}))
            self.assertEqual(local.call_count,1)

    def test_world_isolation(self):
        import tempfile
        from pathlib import Path
        with tempfile.TemporaryDirectory() as folder, patch.object(agent, 'ROOT', Path(folder)), \
                patch.object(agent.subprocess, 'run'), patch.object(agent.subprocess, 'check_output', return_value='127.0.0.1'):
            def run(action, port=30000):
                return agent.apply(dict(action=action, port=port))
            data = agent.ROOT / '30000'
            world = data / 'world'
            world.mkdir(parents=True)
            (world / 'world.mt').write_text('gameid = minetest')
            db = world / 'map.sqlite'
            db.write_bytes(b'original')
            self.assertTrue(run('backup')['backup'])
            self.assertFalse(run('status', 30001)['backup'])
            db.write_bytes(b'changed')
            with patch.object(agent, 'ROOMS') as rooms:
                rooms.get.return_value.poll.return_value = None
                for action in ('backup','restore','map'):
                    with self.assertRaises(ValueError):
                        run(action)
            with patch.object(agent.shutil, 'disk_usage') as disk:
                disk.return_value.free = 0
                with self.assertRaises(ValueError):
                    run('backup')
            self.assertTrue(run('restore')['worldReady'])
            self.assertEqual(db.read_bytes(), b'original')
            self.assertEqual((data / '.world.previous' / db.name).read_bytes(), b'changed')
            (data / 'snapshot').rename(data / '.snapshot.previous')
            self.assertTrue(run('status')['backup'])
            import os
            os.link(db, world / 'linked')
            with self.assertRaises(ValueError):
                run('backup')

    def test_world_process(self):
        import tempfile
        from pathlib import Path
        with tempfile.TemporaryDirectory() as folder, patch.object(agent, 'ROOT', Path(folder)), \
                patch.object(agent.socket, 'socket'), patch.object(agent.subprocess, 'Popen') as spawn, \
                patch.object(agent, 'ROOMS', {}), patch.object(agent, 'LEVELS', {}):
            agent.save(30001, {'limit': 6, 'map': 'world'})
            agent.start(30001, 'world')
            args = spawn.call_args.args[0]
            self.assertEqual(args[args.index('--world')+1], str(Path(folder)/'30001'/'world'))
            self.assertEqual(args[args.index('--port')+1], '30001')
            self.assertIn('max_users = 6', Path(args[args.index('--config')+1]).read_text())
            spawn.return_value.poll.return_value = None
            agent.stop(30001)
            spawn.return_value.send_signal.assert_called_once_with(agent.signal.SIGINT)
            spawn.return_value.kill.assert_not_called()

    def test_unvanquished_checks_room_before_counting(self):
        port = agent.GAMES['unvanquished']['port']
        response = agent.PREFIX + b'infoResponse\n\\challenge\\abcd\\mapname\\plat23\\clients\\5\\bots\\2\\gamename\\unv\\sv_maxclients\\6'
        with patch.object(agent.socket, 'socket') as factory, \
                patch.object(agent.os, 'urandom', return_value=bytes.fromhex('abcd')), \
                patch.dict(agent.LEVELS, {port: 'plat23'}), patch.object(agent, 'settings', return_value={'limit': 6}):
            client = factory.return_value.__enter__.return_value
            client.recv.return_value = response
            self.assertEqual(agent.unvanquished_info(port), dict(map='plat23',players=3,bots=2))
            for field, wrong in [(b'abcd',b'aaaa'), (b'plat23',b'chasm'), (b'6',b'4'), (b'2',b'9')]:
                client.recv.return_value = response.replace(field, wrong)
                self.assertIsNone(agent.unvanquished_info(port))

    def test_world_layout_for_single_and_multi_room_hosts(self):
        for slug, name in [
            ('veloren', 'server/saves/db.sqlite'), ('morrowind', 'data/world/world.json'),
            ('rollercoaster-tycoon:openrct2', 'save/current.park'),
            ('space-station-14', 'preferences.db'),
            ('rimworld:rimworld-together', 'Assets/Market.json'),
        ]:
            spec = agent.GAMES[slug]
            for offset in range(spec.get('rooms',10)):
                world = agent.ROOT / str(spec['port'] + offset) / 'world'
                self.assertEqual(agent.world_file(world), world / name)
        self.assertRaises(ValueError, agent.game_for, agent.GAMES['veloren']['port'] + 1)

    def test_station_requires_matching_status_and_authenticated_launcher_info(self):
        import json
        port = agent.GAMES['space-station-14']['port'] + 1
        status = dict(name=f'PlayBound {port}', players=3, soft_max_players=6)
        info = dict(auth=dict(mode='Required', public_key='key'), build=dict(engine_version='283', version='content'))
        with patch('http.client.HTTPConnection') as connection, patch.object(agent, 'LOADED', set()), \
                patch.dict(agent.LEVELS, {port: 'world'}), patch.object(agent, 'settings', return_value={'limit': 6}):
            response = connection.return_value.getresponse.return_value
            response.status = 200
            def replies(*values):
                response.read.side_effect = [json.dumps(value).encode() for value in values]
            for invalid in (dict(status, players=True), dict(status, players=7), dict(status, name='Other'),
                            dict(status, soft_max_players=4), []):
                replies(invalid)
                self.assertIsNone(agent.station_info(port))
            for invalid in (dict(info, auth=dict(mode='Optional')), dict(info, build={}), {}):
                replies(status, invalid)
                self.assertIsNone(agent.station_info(port))
            replies(status, info, dict(status, players=0))
            self.assertEqual(agent.station_info(port)['players'], 3)
            self.assertEqual(agent.station_info(port)['players'], 0)
            connection.assert_called_with('127.0.0.1', port, timeout=.5)

    def test_failed_park_save_keeps_previous_file(self):
        import tempfile
        from pathlib import Path
        port = agent.GAMES['rollercoaster-tycoon:openrct2']['port']
        with tempfile.TemporaryDirectory() as root, patch.object(agent, 'ROOT', Path(root)), patch('subprocess.Popen') as spawn:
            folder = Path(root) / str(port)
            current = agent.world_file(folder / 'world')
            current.parent.mkdir(parents=True)
            current.write_bytes(b'previous')
            pending = current.with_name('pending.park')
            pending.write_bytes(b'incomplete')
            (folder / 'console.log').write_bytes(b'openrct2 $')
            proc = spawn.return_value
            proc.poll.return_value = 1
            with self.assertRaisesRegex(ValueError, 'No confirmed park save'):
                agent.save_park(proc, port)
            self.assertEqual(current.read_bytes(), b'previous')
            self.assertFalse(pending.exists())
            proc.terminate.assert_not_called()

    def test_rimworld_reapplies_room_settings_without_resetting_other_options(self):
        import tempfile
        import json
        from pathlib import Path
        port = agent.GAMES['rimworld:rimworld-together']['port'] + 1
        with tempfile.TemporaryDirectory() as root, patch.object(agent, 'ROOT', Path(root)), patch.dict(agent.ROOMS), patch.dict(agent.LEVELS), patch('subprocess.Popen') as spawn:
            world = Path(root) / str(port) / 'world'
            config = world / 'Configs/ServerConfig.json'
            config.parent.mkdir(parents=True)
            config.write_text('{"UseUPnP":true,"OtherSetting":7,"MaxPlayers":14}')
            agent.save(port, {'limit': 6, 'map': 'world'})
            agent.start(port, 'world')
            self.assertEqual(spawn.call_args.kwargs['cwd'], world)
            settings = json.loads(config.read_text())
            self.assertEqual((settings['OtherSetting'], settings['MaxPlayers'], settings['Port']), (7, 6, port))
            for field in ('UseUPnP', 'EnableServerBrowser', 'EnableServerTelemetry'):
                self.assertIs(settings[field], False)

    def test_vintage_waits_for_running_world_and_graceful_save(self):
        import tempfile
        from pathlib import Path
        import subprocess
        from unittest.mock import Mock
        port = agent.GAMES['vintage-story']['port']
        proc = Mock(spec=['poll', 'wait', 'stdin', 'returncode'])
        proc.poll.return_value = None
        proc.returncode = 0
        proc.wait.side_effect = [subprocess.TimeoutExpired('save', 18), 0]
        with tempfile.TemporaryDirectory() as root, patch.object(agent, 'ROOT', Path(root)), \
                patch.object(agent, 'LOADED', set()), patch.object(agent, 'owns_socket', return_value=True), \
                patch.dict(agent.ROOMS, {port: proc}), patch.dict(agent.LEVELS, {port: 'default'}):
            log = Path(root) / str(port) / 'console.log'
            log.parent.mkdir()
            log.write_text('Entering runphase WorldReady')
            self.assertIsNone(agent.probe(port))
            log.write_text('Entering runphase RunGame' + 'x' * 9000)
            self.assertEqual(agent.probe(port)['map'], 'default')
            self.assertFalse(agent.stop(port))
            self.assertIn(port, agent.ROOMS)
            proc.stdin.close.assert_not_called()
            self.assertTrue(agent.stop(port))
            proc.stdin.close.assert_called_once_with()
            self.assertNotIn(port, agent.ROOMS)
            proc.stdin.write.assert_called_once_with(b'/stop\n')

    def test_openspades_waits_for_map_load(self):
        import tempfile
        from pathlib import Path
        port = agent.GAMES['openspades']['port']
        with tempfile.TemporaryDirectory() as root, patch.object(agent, 'ROOT', Path(root)), \
                patch.object(agent, 'LOADED', set()), patch.object(agent, 'owns_socket', return_value=True), \
                patch.dict(agent.ROOMS), patch.dict(agent.LEVELS, {port: 'random'}), patch('subprocess.Popen') as spawn:
            agent.ROOMS[port] = spawn.return_value
            spawn.return_value.poll.return_value = None
            log = Path(root) / str(port) / 'console.log'
            log.parent.mkdir()
            log.write_text('Started server...')
            self.assertIsNone(agent.probe(port))
            log.write_text('Map loaded successfully.')
            self.assertEqual(agent.probe(port)['map'], 'random')
            log.write_text('later output')
            self.assertEqual(agent.probe(port)['map'], 'random')
            agent.stop(port)
            self.assertNotIn(port, agent.LOADED)

    def test_teeworlds_query(self):
        with patch.object(agent.socket,'socket') as factory, patch.object(agent.os,'urandom',return_value=b'abcd'):
            client = factory.return_value.__enter__.return_value
            challenge = b'\x04\0\0abcd\x05efgh'
            reply = b'!abcdefgh\xff\xff\xff\xffinf3\x010.7.5\0Game\0\0dm7\0DM\0\x00\x01\x03\x08\x03\x08'
            client.recv.side_effect = [challenge, reply, challenge, reply[:2], challenge, reply.replace(b'abcd',b'fake')]
            self.assertEqual(agent.tee_info(8303),dict(map='dm7',players=3,bots=None))
            self.assertIsNone(agent.tee_info(8303))
            self.assertIsNone(agent.tee_info(8303))

    def test_world_port(self):
        with patch.object(connector, 'local', return_value=dict(rooms=[], free=1024, worldReady=True)):
            job = dict(key=str(uuid.uuid4()),payload=dict(action='start',game='luanti',room=10))
            self.assertEqual(connector.execute(job)['port'], 30009)
            job['payload']['map'] = 'world'
            with self.assertRaises(ValueError):
                connector.execute(job)

    def test_handles(self):
        text = 'cl score ping name address rate\n 3 12 48 ^1Test Player    ^7192.0.2.10:1234 25000\n4 0 0 Bot bot 0'
        found = agent.players_from_status(text, 50)
        self.assertEqual(list(found.values()), [(3, 'Test Player')])
        self.assertNotIn('192.0.2.10', str(found))
        self.assertNotEqual(found, agent.players_from_status(text, 51))
        self.assertNotEqual(found, agent.players_from_status(text.replace('1234', '2234'), 50))
        self.assertNotEqual(found, agent.players_from_status(text.replace('Test', 'New'), 50))

    def test_room_settings(self):
        import tempfile
        from pathlib import Path
        with tempfile.TemporaryDirectory() as folder, patch.object(agent, 'ROOT', Path(folder)), \
                patch.object(agent.subprocess, 'run'), patch.object(agent.subprocess, 'check_output', return_value='127.0.0.1'):
            def run(action, port=27960, **options):
                return agent.apply(dict(action=action, port=port, **options))
            self.assertEqual(run('configure', limit=8)['limit'], 8)
            self.assertTrue(run('backup')['backup'])
            run('configure', limit=4)
            self.assertEqual(run('restore')['limit'], 8)
            self.assertEqual(run('status', 8303)['limit'], 16)
            self.assertFalse(run('status', 27961)['backup'])
            for value in [0, 17, False, '8']:
                with self.assertRaises(ValueError):
                    run('configure', limit=value)
            with self.assertRaises(FileNotFoundError):
                run('restore', 27961)

    def test_agent_validates_again(self):
        for port, level in [(27960,'dm1'),(8303,'oa_dm2'),(8313,'dm1'),(True,'dm1')]:
            with self.assertRaises(ValueError):
                agent.apply(dict(port=port,action='start',map=level))

if __name__=='__main__':
    unittest.main()
