import importlib.util
import json
import os
from pathlib import Path
import tempfile
from types import SimpleNamespace
from unittest.mock import Mock, patch
import unittest

if os.name == 'nt':
    raise unittest.SkipTest('Linux fresh ARMA runtime boundary')

spec = importlib.util.spec_from_file_location('fresh_cwr', Path(__file__).with_name('customer-fresh-cwr.py'))
fresh = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fresh)


class FreshCustomer(unittest.TestCase):
    def test_private_room_data_and_reentry(self):
        for game in ('terraria', 'factorio', 'xonotic', 'counter-strike-2', 'counter-strike-source', 'team-fortress-2', 'barotrauma', 'necesse', 'space-station-14', 'rimworld-together', 'core-keeper', 'open-fortress', 'hypersomnia', 'unvanquished', 'red-eclipse', 'sonic-robo-blast-2-kart', 'triplea', 'veloren', 'dont-starve-together', 'unturned', 'openra', 'openhv', 'earth-2140-trilogy'):
            with self.subTest(game=game), tempfile.TemporaryDirectory() as temp:
                host = Path(temp)
                root = host / 'private'
                root.mkdir(mode=0o711)
                legacy = host / {'hypersomnia':game,'unvanquished':game,'sonic-robo-blast-2-kart':'srb2kart-servers','earth-2140-trilogy':'earth-2140-servers'}.get(game,game+'-servers')
                legacy.mkdir(mode=0o700)
                server_id = 'a' * 24
                runtime = Mock()
                identities = Mock()
                identities.ensure_identity.return_value = {'uid':40000}
                with patch.object(fresh,'ROOT',root), patch.object(fresh,'HOST',host), \
                     patch.object(fresh.pwd,'getpwnam',return_value=SimpleNamespace(pw_uid=os.getuid())), \
                     patch.object(fresh.os,'chown') as chown:
                    source = legacy / ('pb-'+server_id)
                    source.mkdir()
                    with self.assertRaises(ValueError):
                        fresh.initialize(server_id,runtime,identities,game)
                    identities.ensure_identity.assert_not_called()
                    source.rmdir()
                    fresh.initialize(server_id,runtime,identities,game)
                    data = root / server_id / 'data'
                    chown.assert_called_once_with(data,40000,40000)
                    journal = json.loads((root/server_id/'control'/'migration.json').read_text())
                    self.assertEqual(journal['gameSlug'],game)
                    self.assertEqual(journal['activationInode'],[data.stat().st_dev,data.stat().st_ino])
                    self.assertEqual(journal['sealedSourceInode'],[source.stat().st_dev,source.stat().st_ino])
                    runtime.migration_ready.assert_called_once_with(server_id,40000)
                    with self.assertRaises(ValueError):
                        fresh.initialize(server_id,runtime,identities,game)
                    self.assertEqual(identities.ensure_identity.call_count,1)

    def test_only_untouched_identity_may_be_initialized(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary) / 'private'
            legacy = Path(temporary) / 'legacy'
            root.mkdir(mode=0o711)
            legacy.mkdir(mode=0o700)
            server_id = 'f' * 23 + '1'
            with patch.object(fresh, 'ROOT', root), patch.object(fresh, 'LEGACY', legacy), \
                 patch.object(fresh.pwd, 'getpwnam', return_value=SimpleNamespace(pw_uid=os.getuid())):
                runtime = Mock()
                runtime.directory.side_effect = lambda directory: directory.mkdir(exist_ok=True)
                runtime.migration_ready.return_value = True
                identities = Mock()
                identities.ensure_identity.return_value = {'uid': 40000}
                self.assertTrue(fresh.fresh_candidate(server_id))
                fresh.initialize(server_id, runtime, identities)
                journal = json.loads((root / server_id / 'control' / 'migration.json').read_text())
                self.assertEqual(journal['origin'], 'fresh')
                self.assertEqual(journal['profileTransition'], {'target': 'uid', 'state': 'complete'})
                self.assertEqual(journal['gameSlug'], 'arma-cold-war-assault-remastered')
                self.assertFalse(fresh.fresh_candidate(server_id))
                with self.assertRaises(ValueError): fresh.initialize(server_id, runtime, identities)
                self.assertEqual(identities.ensure_identity.call_count, 1)

    def test_legacy_or_symlink_data_refuses_fresh_enrollment(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary) / 'private'
            legacy = Path(temporary) / 'legacy'
            root.mkdir()
            legacy.mkdir()
            server_id = 'f' * 23 + '1'
            (legacy / ('pb-' + server_id)).mkdir()
            self.assertFalse(fresh.fresh_candidate(server_id, root, legacy))
            (legacy / ('pb-' + server_id)).rmdir()
            (legacy / ('pb-' + server_id)).symlink_to(root)
            self.assertFalse(fresh.fresh_candidate(server_id, root, legacy))
            with self.assertRaises(ValueError): fresh.fresh_candidate('../escape', root, legacy)


if __name__ == '__main__':
    unittest.main()
