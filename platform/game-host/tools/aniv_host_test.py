import importlib.util
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

if os.name == 'nt':
    raise unittest.SkipTest('Linux namespace helper runs and is tested on the VPS')

spec = importlib.util.spec_from_file_location('aniv_host', Path(__file__).with_name('aniv-host.py'))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class Boundaries(unittest.TestCase):
    def test_customer_registration_is_bound_to_game_and_room(self):
        import base64
        from cryptography.hazmat.primitives import hashes, serialization
        from cryptography.hazmat.primitives.asymmetric import padding, rsa
        from cryptography.hazmat.primitives.ciphers.aead import AESGCM
        key = rsa.generate_private_key(public_exponent=65537, key_size=3072)
        with tempfile.TemporaryDirectory() as tmp:
            pem = Path(tmp) / 'synthetic.pem'
            pem.write_bytes(key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()))
            room = 'a'*24
            owner, token = '76561198000000000', 'B'*32
            aes, iv = os.urandom(32), os.urandom(12)
            label = ('aneurism-iv:' + room).encode()
            wrapped = key.public_key().encrypt(aes, padding.OAEP(mgf=padding.MGF1(hashes.SHA256()), algorithm=hashes.SHA256(), label=label))
            ciphertext = AESGCM(aes).encrypt(iv, (owner + ':' + token).encode(), label)
            blob = base64.b64encode(wrapped + iv + ciphertext).decode()
            self.assertEqual(len(blob), 616)
            self.assertEqual(module.customer_credentials(blob, room, pem), (owner, token.lower()))
            for bad, ident in [(blob, 'b'*24), (blob[:-2]+'==', room), (None,room), (token,room)]:
                with self.assertRaisesRegex(ValueError, 'Invalid private ANEURISM registration'):
                    module.customer_credentials(bad, ident, pem)

    def test_engine_version_comes_from_the_installed_build(self):
        with tempfile.TemporaryDirectory() as directory:
            manifest = Path(directory) / module.MANIFEST
            manifest.parent.mkdir(parents=True)
            for version, current in ((1, False), (19, True), (20, True)):
                manifest.write_text(module.json.dumps({'gameId': 'aneurism-iv', 'databaseSchemaVersion': version}))
                self.assertIs(module.current_engine(Path(directory)), current)
            for bad in ({'gameId': 'other', 'databaseSchemaVersion': 19}, {'gameId': 'aneurism-iv'}):
                manifest.write_text(module.json.dumps(bad))
                with self.assertRaises(ValueError): module.current_engine(Path(directory))
        self.assertEqual({module.CURRENT_MAPS[module.settings({'map': name})['map']] for name in ('aneurismiv', 'misery')}, {'nm_nightmare', 'nm_misery'})

    def stop_fixture(self, script):
        """A stand-in for bubblewrap: a parent that dies at once when signaled."""
        with tempfile.TemporaryDirectory() as directory, tempfile.TemporaryFile('w+b') as log:
            saved = Path(directory) / 'saved'
            game = Path(directory) / 'aniv_server.x86_64'
            game.symlink_to(sys.executable)
            wrapper = 'import subprocess,sys; p=subprocess.Popen(sys.argv[1:]); print("up", flush=True); sys.exit(p.wait())'
            child = subprocess.Popen([sys.executable, '-c', wrapper, str(game), '-c', script, str(saved)], stdin=subprocess.PIPE,
                                     stdout=subprocess.PIPE, stderr=subprocess.STDOUT, start_new_session=True)
            try:
                seen = b''
                while b'GAME' not in seen: seen += os.read(child.stdout.fileno(), 100)
                module.stop_game(child, log, timeout=5)
                return saved.exists(), child.returncode
            finally:
                if child.poll() is None: os.killpg(child.pid, 9)
                child.stdin.close(); child.stdout.close(); child.wait()

    def test_owner_rank_is_one_console_line(self):
        import io, types
        console = io.BytesIO()
        module.grant_owner(types.SimpleNamespace(stdin=console), '76561198000000000')
        self.assertEqual(console.getvalue(), b'setrank 76561198000000000 community.admin\n')

    def test_the_game_itself_gets_the_stop_signal_and_can_save(self):
        script = ('import signal,sys,time,pathlib\n'
                  'def stop(*_): print("x"*300000, flush=True); time.sleep(.3); pathlib.Path(sys.argv[1]).touch(); sys.exit(0)\n'
                  'signal.signal(signal.SIGINT, stop); print("GAME", flush=True)\nwhile True: time.sleep(.1)')
        self.assertEqual(self.stop_fixture(script), (True, 0))

    def test_a_game_that_ignores_the_stop_is_removed(self):
        script = 'import signal,time; signal.signal(signal.SIGINT, signal.SIG_IGN); print("GAME", flush=True); time.sleep(60)'
        with patch.object(module.time, 'monotonic', side_effect=[0, 0, 6, 6, 6]):
            saved, code = self.stop_fixture(script)
        self.assertEqual((saved, code), (False, -9))

    def test_customer_limits_require_bounded_explicit_allocation(self):
        self.assertEqual(module.private_limits({'cpuMillis': 1500, 'memoryMiB': 768}), (1500, 768))
        for bad in (None, {}, {'cpuMillis': True, 'memoryMiB': 768}, {'cpuMillis': 6001, 'memoryMiB': 768},
                    {'cpuMillis': 1000, 'memoryMiB': 8193}, {'cpuMillis': 1000, 'memoryMiB': 768, 'TasksMax': 999999}):
            with self.assertRaises(ValueError): module.private_limits(bad)

    def test_private_command_does_not_expose_agent_files_or_groups(self):
        import types
        account = types.SimpleNamespace(pw_uid=12345, pw_gid=12345, pw_name='private-test')
        command = module.private_command(account, 40, 41, 42, 43, 'pb-aniv-27715', {'PATH': '/usr/bin:/bin'}, 'test-token')
        self.assertIn('--clear-groups', command)
        self.assertIn('--no-new-privs', command)
        self.assertIn('--disable-userns', command)
        self.assertIn('--unshare-pid', command)
        self.assertNotIn(str(module.DATA), command)
        self.assertNotIn(str(module.CREDENTIALS), command)
        self.assertNotIn('/etc/passwd', command)
        self.assertEqual(command[command.index('--reuid=12345')], '--reuid=12345')
        self.assertIn('/server/home', command)
        self.assertIn('/server/data', command)
        self.assertNotIn('/server/gslt.txt', command)

    def test_private_tree_rejects_symlinks_and_hardlinks_before_chown(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            outside = root / 'outside'
            outside.write_text('keep')
            data = root / 'data'
            data.mkdir()
            fd = os.open(data, os.O_RDONLY | os.O_DIRECTORY)
            try:
                (data / 'link').symlink_to(outside)
                with self.assertRaises(OSError): module.private_tree(fd, os.getuid(), os.getuid(), os.getgid())
                (data / 'link').unlink()
                os.link(outside, data / 'link')
                with self.assertRaises(ValueError): module.private_tree(fd, os.getuid(), os.getuid(), os.getgid())
                self.assertEqual(outside.read_text(), 'keep')
            finally:
                os.close(fd)

    def test_log_reads_are_bounded_and_redacted(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(module, 'CONTROL', Path(directory)):
            filename = Path(directory) / ('startup-' + module.identity('server-one') + '.log')
            filename.write_text('discard\n' + 'x' * 70000 + '\npass\x1b[31mword=several words\n' + 'a' * 32 + '\nReady\nunfinished')
            filename.chmod(0o600)
            result = module.read_logs('server-one')
            self.assertTrue(result['truncated'])
            self.assertEqual(result['lines'], ['[credential-bearing line omitted]', '[redacted]', 'Ready'])
            self.assertFalse(module.read_logs('missing-server')['available'])

    def test_bounded_writer_resets_its_offset_and_preserves_recent_tail(self):
        with tempfile.TemporaryFile('w+b') as log:
            log.write(b'old\n' * (module.LOG_RETAIN_BYTES // 4) + b'recent\n')
            module.write_bounded_log(log, b'new\n')
            self.assertLessEqual(log.tell(), module.LOG_READ_BYTES + 4)
            log.seek(0)
            self.assertTrue(log.read().endswith(b'recent\nnew\n'))

    def test_retention_leaves_live_legacy_writer_alone(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(module, 'CONTROL', Path(directory)), patch.object(module, 'process_identity', return_value='live'):
            active = module.identity('active-server')
            stopped = module.identity('stopped-server')
            for digest in (active, stopped):
                filename = Path(directory) / ('startup-' + digest + '.log')
                filename.write_bytes(b'old\n' * (module.LOG_RETAIN_BYTES // 4) + b'recent\n')
                filename.chmod(0o600)
            (Path(directory) / 'slot-27700.json').write_text(module.json.dumps({'pid':1,'identity':'live','serverId':'active-server'}))
            self.assertEqual(module.retain_stopped_logs(), {'trimmed':1})
            self.assertGreater((Path(directory) / ('startup-' + active + '.log')).stat().st_size, module.LOG_RETAIN_BYTES)
            self.assertLessEqual((Path(directory) / ('startup-' + stopped + '.log')).stat().st_size, module.LOG_READ_BYTES)

    def test_log_reader_refuses_links_and_nonprivate_files(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(module, 'CONTROL', Path(directory)):
            filename = Path(directory) / ('startup-' + module.identity('server-one') + '.log')
            other = Path(directory) / 'private'
            other.write_text('private\n')
            other.chmod(0o600)
            filename.symlink_to(other)
            with self.assertRaises(OSError): module.read_logs('server-one')
            filename.unlink()
            os.link(other, filename)
            with self.assertRaises(ValueError): module.read_logs('server-one')
            filename.unlink()
            filename.write_text('private\n')
            filename.chmod(0o644)
            with self.assertRaises(ValueError): module.read_logs('server-one')

    def test_query_counts_humans_and_never_guesses_on_malformed_replies(self):
        header=b'\xff\xff\xff\xffI\x11Server\0aneurismiv\0aniv\0ANEURISM IV\0\x00\x00'
        self.assertEqual(module.parse_occupancy(header+bytes([5,16,2])), {'players':3,'maxPlayers':16,'bots':2})
        self.assertEqual(module.parse_occupancy(header+bytes([0,16,0])), {'players':0,'maxPlayers':16,'bots':0})
        for packet in (b'', header, header+bytes([1,16,2]), header+bytes([17,16,0]), header+bytes([0,0,0])):
            self.assertIsNone(module.parse_occupancy(packet))
    def test_only_scoped_namespace_slots_are_accepted(self):
        self.assertEqual(module.placement(27700)[0], 'pb-aniv-27700')
        self.assertNotEqual(module.placement(27700)[4], module.placement(27701)[4])
        for slot in (0, 27015, 27716, 65535):
            with self.assertRaises(ValueError): module.placement(slot)

    def test_server_settings_cannot_be_shell_commands_or_unbounded(self):
        self.assertEqual(module.settings({'name':'A & B', 'maxPlayers':4})['map'], 'aneurismiv')
        self.assertEqual(module.settings({'name':'PlayBound.Club Community Server'})['name'], 'PlayBound Club Community Server')
        with self.assertRaises(ValueError): module.settings({'name':'...///'})
        for value in ({'maxPlayers':True}, {'maxPlayers':100}, {'map':'../other'}, {'name':'hello\nquit'}):
            with self.assertRaises(ValueError): module.settings(value)
        with self.assertRaises(ValueError): module.identity('../arbitrary')

    @unittest.skipIf(os.name == 'nt', 'Unix permission and symlink boundary')
    def test_credentials_cannot_follow_symlinks_or_read_other_owners(self):
        with tempfile.TemporaryDirectory() as directory:
            value=Path(directory)/'value'; value.write_text('fixture'); value.chmod(0o600)
            self.assertEqual(module.private_value(value, os.getuid()), 'fixture')
            with self.assertRaises(ValueError): module.private_value(value, os.getuid()+1)
            value.chmod(0o644)
            with self.assertRaises(ValueError): module.private_value(value, os.getuid())
            link=Path(directory)/'link'; link.symlink_to(value)
            with self.assertRaises(OSError): module.private_value(link, os.getuid())

    def test_credentials_reject_hardlinks_fifos_and_non_ascii_without_content_leaks(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            value = root/'value'
            value.write_bytes(b'fixture')
            value.chmod(0o600)
            alias = root/'alias'
            os.link(value, alias)
            with self.assertRaises(ValueError):
                module.private_value(value, os.getuid())
            alias.unlink()
            fifo = root/'fifo'
            os.mkfifo(fifo, 0o600)
            with self.assertRaises(ValueError):
                module.private_value(fifo, os.getuid())
            value.write_bytes(b'private-fixture-\xff')
            with self.assertRaisesRegex(ValueError, '^Invalid Steam credential encoding$'):
                module.private_value(value, os.getuid())

    def test_credential_changes_during_read_are_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            value = Path(directory)/'value'
            value.write_bytes(b'fixture')
            value.chmod(0o600)
            original = module.os.read
            def changed(descriptor, count):
                content = original(descriptor, count)
                value.write_bytes(b'changed fixture')
                return content
            with patch.object(module.os, 'read', side_effect=changed):
                with self.assertRaisesRegex(ValueError, 'changed while reading'):
                    module.private_value(value, os.getuid())


if __name__ == '__main__': unittest.main()
