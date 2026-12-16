import gzip
import hashlib
import json
from pathlib import Path
import runpy
import tempfile
import unittest


class StagedDepot(unittest.TestCase):
    def setUp(self):
        self.api = runpy.run_path(str(Path(__file__).with_name("register-staged-depot.py")))
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        root = Path(self.temp.name)
        self.context = self.api["retire"].__globals__
        self.context.update(STAGING=root, APPROVED=root/"approved.json",
                            CATALOG=root/"catalog.gz", STATE=root)
        for kind in self.api["SECTIONS"].values():
            (root/("playbound-steam-master-"+kind)).mkdir()
        self.source = root/"rust"
        self.source.mkdir()
        self.file = self.source/"engine"
        self.file.write_bytes(b"abc")
        self.save = self.source/"world.sav"
        self.save.write_bytes(b"keep")
        header = dict(directory="rust", depotIdentity="version", builds=[["appmanifest_1.acf", "42"]])
        self.inv = dict(header, files=[["engine", 3, hashlib.sha1(b"abc").hexdigest(),
                                         self.file.stat().st_mode & 0o777]],
                        divergent=0, missingDepots=[], depots={"a":"b"})
        self.pack = dict(header, format="tar.gz", files=[
            dict(start=0, end=1, sha256="a"*64,
                 key="artifacts/server-masters/v1/steam/aa/"+"a"*64, bytes=12)])
        self.large = dict(header, files=[])
        self.records = dict(steamDepotFiles=self.inv, steamPacks=self.pack, steam=self.large)

    def test_complete_depot_only(self):
        check = self.api["validate"]
        check("rust", self.inv, self.pack, self.large)
        for bad in [dict(self.inv, divergent=1), dict(self.inv, missingDepots=["1"]),
                    dict(self.inv, files=[["../save", *self.inv["files"][0][1:]]])]:
            with self.assertRaises(ValueError):
                check("rust", bad, self.pack, self.large)
        with self.assertRaises(ValueError):
            check("rust", self.inv, self.pack, dict(self.large, depotIdentity="other"))
        with self.assertRaises(ValueError):
            check("rust", self.inv, dict(self.pack, files=[]), self.large)

    def test_refuses_changed_catalog_and_modified_games(self):
        self.api["publish"]("rust", self.records)
        self.api["publish"]("rust", self.records)
        payload = gzip.compress(json.dumps({k:{"rust":v} for k,v in self.records.items()}).encode())
        self.context["CATALOG"].write_bytes(payload)
        for digest in ["0"*64, hashlib.sha256(payload).hexdigest()]:
            self.context["APPROVED"].write_text(json.dumps(dict(games={"rust":"steam"}, sha256=digest)))
            if digest != "0"*64:
                self.file.write_bytes(b"xyz")
            with self.assertRaises(ValueError):
                self.api["retire"]("rust", self.records)
            self.assertTrue(self.file.exists())
        self.file.write_bytes(b"abc")
        self.api["retire"]("rust", self.records)
        self.assertFalse(self.file.exists())
        self.assertEqual(self.save.read_bytes(), b"keep")
