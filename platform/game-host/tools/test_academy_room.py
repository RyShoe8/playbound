import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import zipfile

import academy_room as room


class Academy(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.path = Path(temp.name).resolve()
        self.root = self.path / "master"
        (self.root / "base").mkdir(parents=True)
        for file in room.ENGINE:
            (self.root / file).write_bytes(b"fixture")
        engine = patch.object(room, "verify_openjk_engine")
        engine.start()
        self.addCleanup(engine.stop)

    def packs(self):
        for name in room.PACKS:
            with zipfile.ZipFile(self.root / name, "w") as pack:
                pack.writestr("placeholder", "fixture")
                if name.endswith("2.pk3"):
                    pack.writestr("default.cfg", "fixture")
                    for level in ("ffa1", "duel1", "ctf1", "siege_hoth"):
                        pack.writestr(f"maps/mp/{level}.bsp", b"RBSP" + (1).to_bytes(4, "little"))

    def plan(self, mode="ffa", level="mp/ffa1", port=29070, label="PlayBound", slots=8):
        return room.prepare(self.root, self.path / mode, label, slots, mode, level, port)

    @unittest.skipUnless(os.name == "posix", "Requires private Linux file permissions")
    def test_modes(self):
        self.packs()
        for mode, level, gt in [("ffa", "ffa1", 0), ("team", "ffa1", 6), ("duel", "duel1", 3),
                                ("ctf", "ctf1", 8), ("siege", "siege_hoth", 7)]:
            args = self.plan(mode, "mp/" + level)
            self.assertEqual(args[-4:], ["g_gametype", str(gt), "+map", "mp/" + level])
            self.assertNotIn(str(self.root), args)
            cfg = self.path / mode / "base/private.cfg"
            self.assertEqual(cfg.stat().st_mode & 0o777, 0o600)
            for line in cfg.read_text().splitlines()[-2:]:
                self.assertNotIn(line.split('"')[1], " ".join(args))
            self.assertNotIn("rconPassword", args)
            for pack in room.PACKS:
                self.assertIn("/game/" + pack, args)

    def test_missing_and_outcast(self):
        with self.assertRaises(ValueError):
            self.plan()
        self.packs()
        (self.root / room.PACKS[-1]).rename(self.root / "base/assets5.pk3")
        with self.assertRaises(ValueError):
            self.plan()
        self.assertFalse((self.path / "ffa").exists())

    def test_invalid_requests(self):
        self.packs()
        for options in (dict(port=True), dict(port=80), dict(level="mp/ffa1;quit"),
                        dict(level="mp/ffa99"), dict(level="mp/duel1"), dict(mode="invalid"),
                        dict(label='party"\nquit'), dict(slots=33)):
            with self.assertRaises(ValueError):
                self.plan(**options)
        self.assertFalse((self.path / "ffa").exists())

    def test_reject_invalid_map(self):
        self.packs()
        with zipfile.ZipFile(self.root / room.PACKS[0], "a") as pack:
            pack.writestr("maps/mp/ffa2.bsp", b"invalid")
        with self.assertRaisesRegex(ValueError, "map header"):
            self.plan()

    def test_no_pack_traversal(self):
        self.packs()
        with zipfile.ZipFile(self.root / room.PACKS[0], "a") as pack:
            pack.writestr("../game.cfg", "fixture")
        with self.assertRaises(ValueError):
            self.plan()
