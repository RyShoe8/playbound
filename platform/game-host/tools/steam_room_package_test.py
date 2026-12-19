import os
import hashlib
import json
from importlib.machinery import SourceFileLoader
from pathlib import Path
import tempfile
import unittest

rooms = SourceFileLoader("rooms", str(Path(__file__).with_name("steam-room-package.py"))).load_module()


def fixture(game):
    app, binary, *_ = rooms.PACKAGES[game]
    filename = f"appmanifest_{app}.acf"
    builds = [[filename, '123']]
    rows = [[binary, 3, hashlib.sha1(b"abc").hexdigest(), 0o755],
            ["data/world", 8388608, "a" * 40, 0o644]]
    return dict(steamDepotFiles={game: dict(files=rows, builds=builds, missingDepots=[], divergent=[],
                                             depots={filename: {"1": "2"}})},
                steamPacks={game: dict(files=[dict(start=0, end=1)], builds=builds)},
                steam={game: dict(files=[dict(path="data/world", bytes=8388608)], builds=builds)})


class RoomPackages(unittest.TestCase):
    def test_all_packages_require_matching_engine(self):
        for game in rooms.PACKAGES:
            with self.subTest(game=game):
                catalog = fixture(game)
                self.assertEqual(rooms.check(catalog, game), ('123', 8388611))
                catalog["steamDepotFiles"][game]["files"][0][0] = "client"
                with self.assertRaises(ValueError):
                    rooms.check(catalog, game)

    def test_invalid_inventory(self):
        for edit in (
            lambda c: c["steamPacks"]["rust"]["files"].append(dict(start=0, end=1)),
            lambda c: c["steamPacks"]["rust"]["files"].clear(),
            lambda c: c["steam"]["rust"].update(builds=[]),
            lambda c: c["steam"]["rust"]["files"][0].update(bytes=42),
            lambda c: c["steamDepotFiles"]["rust"]["files"].append(["../escape", 1, "b"*40, 420]),
            lambda c: c["steamDepotFiles"]["rust"]["files"].append(["RustDedicated", 0, "b"*40, 420]),
        ):
            catalog = fixture("rust")
            edit(catalog)
            with self.assertRaises(ValueError):
                rooms.check(catalog, "rust")

    def test_profile_contains_only_depot_content(self):
        rows = fixture("valheim")["steamDepotFiles"]["valheim"]["files"][:1]
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            exe = root / rows[0][0]
            exe.write_bytes(b"abc")
            (root / "join-password").write_text("private")
            profile = json.loads(rooms.room_profile(root, "valheim", rows))
            self.assertEqual(profile["files"], [dict(path=exe.name, bytes=3, sha256=hashlib.sha256(b"abc").hexdigest())])
            exe.write_bytes(b"xyz")
            with self.assertRaises(ValueError):
                rooms.room_profile(root, "valheim", rows)

    @unittest.skipUnless(hasattr(os, 'getuid') and os.getuid() == 0, "Linux root-owned assets")
    def test_pinned_publication(self):
        from unittest.mock import patch
        here = Path(__file__)
        pub = SourceFileLoader("pub", str(here.with_name("publish-steam-room.py"))).load_module()
        assets = SourceFileLoader("assets", str(here.with_name("customer-xonotic-assets.py"))).load_module()
        with tempfile.TemporaryDirectory(dir='/root') as tmp:
            pub.BASE = Path(tmp)
            source = Path(tmp) / 'source'
            source.mkdir()
            rows = fixture("valheim")["steamDepotFiles"]["valheim"]["files"][:1]
            exe = source / rows[0][0]
            exe.write_bytes(b"abc")
            manifest = rooms.room_profile(source, "valheim", rows)
            with patch.dict(assets.ROOM_PINS, valheim=hashlib.sha256(manifest).hexdigest()):
                def publish():
                    pub.publish("valheim", source, manifest, assets, rooms.PACKAGES)
                exe.write_bytes(b"xyz")
                with self.assertRaises(ValueError):
                    publish()
                exe.unlink()
                exe.symlink_to('/dev/null')
                with self.assertRaises(OSError):
                    publish()
                exe.unlink()
                exe.write_bytes(b"abc")
                publish()
                target = pub.BASE / 'playbound-isolated-valheim-data-v1' / exe.name
                self.assertEqual(target.read_bytes(), b"abc")
                self.assertEqual(target.stat().st_mode & 0o777, 0o555)
                with self.assertRaises(ValueError):
                    publish()

    def test_private_world_contract(self):
        bootstrap = SourceFileLoader("bootstrap", str(Path(__file__).with_name("customer-managed-rooms.py"))).load_module()
        data = dict(name="Test", map="default", maxPlayers=10)
        def plan(port=32456, **settings):
            return bootstrap.launch("valheim", port, dict(data, **settings), Path('/game-data'), Path('/tmp'))
        with self.assertRaises(ValueError):
            plan()
        for args in [dict(port=32457), dict(maxPlayers=9), dict(map="../other")]:
            with self.assertRaises(ValueError):
                plan(privateToken="test_only", **args)
        cwd, argv, env = plan(32483, privateToken="test_only")
        self.assertEqual(argv[0], "/game-data/valheim_server.x86_64")
        self.assertEqual(argv[argv.index("-savedir")+1], "/server")
        self.assertEqual(argv[argv.index("-public")+1], "0")
        self.assertEqual(env["HOME"], "/server")
        self.assertNotIn("test_only", str(env))
