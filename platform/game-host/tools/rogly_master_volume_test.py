import hashlib
import importlib.util
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("volume", Path(__file__).with_name("rogly-master-volume.py"))
volume = importlib.util.module_from_spec(spec)
spec.loader.exec_module(volume)


class SplitMaster(unittest.TestCase):
    path = "game/csgo/pak01_000.vpk"
    row = [0o444, 4, hashlib.sha256(b"data").hexdigest()]

    def test_legacy_and_split_inventory(self):
        self.assertEqual(volume.steam_paths({}), set())
        self.assertEqual(volume.steam_paths({"steamFiles":[self.path], "files":{self.path:self.row}}), {self.path})
        for path in ("../outside", "/game/file", "game/../profile.json", "game//a", "profile.json"):
            with self.assertRaises(ValueError):
                volume.steam_paths({"steamFiles":[path],"files":{path:self.row}})
        with self.assertRaises(ValueError):
            volume.steam_paths({"steamFiles":[self.path]*2})
        with self.assertRaises(ValueError):
            volume.steam_paths({"steamFiles":[self.path],"files":{self.path:[0o777,*self.row[1:]]}})

    def test_local_reuse_checks_bytes_and_does_not_link(self):
        with tempfile.TemporaryDirectory() as tmp:
            source, target = Path(tmp)/"source", Path(tmp)/"target"
            source.write_bytes(b"fake")
            self.assertFalse(volume.copy_verified_asset(source, target, self.row))
            self.assertFalse(target.exists())
            source.write_bytes(b"data")
            alias = Path(tmp)/"alias"
            alias.symlink_to(source)
            self.assertFalse(volume.copy_verified_asset(alias, target, self.row))
            self.assertTrue(volume.copy_verified_asset(source, target, self.row))
            source.write_bytes(b"late")
            self.assertEqual(target.read_bytes(), b"data")

    def test_hash_before_use_and_exclusive_creation(self):
        def download(*args, **kwargs):
            kwargs["stdout"].write(content)
        with tempfile.TemporaryDirectory() as tmp, patch.object(volume, "signed_download", return_value="https://s3.rogly.net/fixture") as sign, patch.object(volume.subprocess, "run", side_effect=download):
            root = Path(tmp)
            (root/self.path).parent.mkdir(parents=True)
            content = b"data"
            volume.restore_steam_file(root, self.path, self.row)
            self.assertEqual(sign.call_args.args[0]["key"], "artifacts/server-masters/v1/steam/"+self.row[2][:2]+"/"+self.row[2])
            with self.assertRaises(FileExistsError):
                volume.restore_steam_file(root, self.path, self.row)
            content = b"fake"
            with self.assertRaises(ValueError):
                volume.restore_steam_file(root, self.path+"2", self.row)
