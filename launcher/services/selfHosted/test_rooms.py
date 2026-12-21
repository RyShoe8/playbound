import uuid
import unittest
from unittest.mock import patch
import connector
import agent


class Rooms(unittest.TestCase):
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
