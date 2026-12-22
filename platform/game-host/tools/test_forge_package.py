import json
import os
import shutil
import subprocess
from pathlib import Path
import runpy
import tempfile
import unittest


class ForgePackage(unittest.TestCase):
    def test_copy_once_and_verify(self):
        pack = runpy.run_path(str(Path(__file__).with_name('pack-forge-runtime.py')))['package']
        with tempfile.TemporaryDirectory() as temp:
            base = Path(temp)
            source = base / 'release'
            units = base / 'units'
            units.mkdir()
            pack(source)
            installer = runpy.run_path(str(source / 'tools/install-forge-runtime.py'))
            installer['verify'](source)
            copy = installer['copy_new']
            copy(source, base, units)
            self.assertEqual(set(installer['UNITS']), {item.name for item in units.iterdir()})
            installer['verify'](base / 'agent')
            with self.assertRaises(FileExistsError):
                copy(source, base, units)
            (source / 'index.js').write_text('modified')
            with self.assertRaises(ValueError):
                installer['verify'](source)
            installer['verify'](base / 'agent')


    def test_host_setup_runs_packaged_checker_and_publishes_only_complete_batches(self):
        pack = runpy.run_path(str(Path(__file__).with_name('pack-forge-runtime.py')))['package']
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            agent = root / 'agent'
            pack(agent)
            prepare = runpy.run_path(str(agent / 'tools/install-forge-runtime.py'))['prepare_new']
            config = root / 'forge-rooms.json'
            staging = root / 'staging'
            game = 'soldier-of-fortune-platinum-edition'
            source = staging / game / 'win107f'
            (source / 'base').mkdir(parents=True)
            (source / 'SoF.exe').write_bytes(b'image')
            (staging / 'forge-rooms.json').write_text('{"bad":{"approved":true}}')

            def run(command, **params):
                self.assertEqual(params.pop('user'), os.getuid())
                self.assertEqual(params.pop('group'), os.getgid())
                self.assertEqual(params.pop('extra_groups'), [])
                command[0] = shutil.which('node')
                subprocess.run(command, capture_output=True, **params)

            def setup(keys, assemble=False):
                def checked(command, **params):
                    self.assertEqual(command[2], '--assemble' if assemble else '--copy')
                    run(command, **params)
                prepare(root, config, staging, keys, os.getuid(), os.getgid(), checked, assemble=assemble)

            with self.assertRaises(ValueError):
                setup(['../escape'])
            with self.assertRaises(subprocess.CalledProcessError):
                setup([game])
            self.assertFalse(config.exists())
            self.assertFalse((root / 'games').exists())
            for file in ('gamex86.dll', 'player.dll', 'pak0.pak'):
                (source / 'base' / file).write_bytes(b'file')
            setup([game], assemble=True)
            self.assertTrue((root / 'games' / game / 'win107f/SoF.exe').is_file())
            self.assertEqual(json.loads(config.read_text()), {game: {'players': 6, 'approved': False}})
            self.assertEqual(config.stat().st_mode & 0o777, 0o640)
            self.assertEqual((source / 'SoF.exe').read_bytes(), b'image')
            with self.assertRaises(FileExistsError):
                setup([game])


    def test_maintenance_preserves_existing_games_and_requires_current_evidence(self):
        pack = runpy.run_path(str(Path(__file__).with_name('pack-forge-runtime.py')))['package']
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            agent = root / 'agent'
            pack(agent)
            update = runpy.run_path(str(agent / 'tools/install-forge-runtime.py'))['update_profiles']
            config = root / 'forge-rooms.json'
            existing = {'players': 7, 'sealedToken': 'protected', 'resourceLimits': {'memory': 1024}}
            config.write_text(json.dumps({'triplea': existing}))
            config.chmod(0o640)
            games = root / 'games'
            games.mkdir()
            saved = games / 'world'
            saved.write_text('untouched')
            staging = root / 'staging'
            key = 'arma-cold-war-assault-remastered'
            source = staging / key
            source.mkdir(parents=True)
            binary = source / 'PoseidonServer'
            binary.write_bytes(b'engine')
            binary.chmod(0o755)
            evidence = {'triplea': 'a'*64}

            def run(cmd, **kwargs):
                self.assertEqual(kwargs.pop('user'), os.getuid())
                self.assertEqual(kwargs.pop('group'), os.getgid())
                self.assertEqual(kwargs.pop('extra_groups'), [])
                if cmd[2] == '--maintenance':
                    return subprocess.CompletedProcess(cmd, 0, json.dumps(
                        {k: evidence[k] for k in cmd[3:] if k in evidence}))
                cmd[0] = shutil.which('node')
                return subprocess.run(cmd, **kwargs)

            def change(action, ids, check=lambda: None):
                update(root, config, action, ids, os.getuid(), os.getgid(), staging, run, check)

            calls = []
            def busy():
                calls.append(1)
                if len(calls) == 2:
                    raise ValueError('new activity')
            before = config.read_bytes()
            with self.assertRaisesRegex(ValueError, 'new activity'):
                change('add', [key], busy)
            self.assertFalse((games / key).exists())
            self.assertEqual(before, config.read_bytes())
            change('add', [key])
            self.assertEqual(json.loads(config.read_text()), {'triplea': existing, key: {'players': 6, 'approved': False}})
            self.assertEqual((games / key / binary.name).read_bytes(), binary.read_bytes())
            before = config.read_bytes()
            for action, keys in [('add',[key]), ('approve',[key,'triplea']), ('approve',['bad']),
                                 ('approve',['triplea','triplea']), ('revoke',['rust'])]:
                with self.assertRaises(ValueError):
                    change(action, keys)
                self.assertEqual(before, config.read_bytes())
            change('approve', ['triplea'])
            self.assertEqual(json.loads(config.read_text())['triplea'],
                             dict(existing, approved=True, approvedBuild='a'*64))
            evidence.clear()
            change('revoke', ['triplea'])
            self.assertEqual(json.loads(config.read_text())['triplea'], dict(existing, approved=False))
            self.assertEqual(config.stat().st_mode & 0o777, 0o640)
            self.assertEqual(saved.read_text(), 'untouched')
            config.chmod(0o666)
            with self.assertRaises(ValueError):
                change('revoke',['triplea'])
            config.unlink()
            config.symlink_to(saved)
            with self.assertRaises(ValueError):
                change('revoke',['triplea'])


if __name__ == '__main__':
    unittest.main()
