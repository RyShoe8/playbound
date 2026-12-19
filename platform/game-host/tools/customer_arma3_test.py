"""Offline checks for the typed Arma 3 handoff. Never execute the game."""
import json
import unittest
from importlib.util import spec_from_file_location, module_from_spec
from pathlib import Path

def load(name):
    spec = spec_from_file_location(name, Path(__file__).with_name(name + ".py"))
    module = module_from_spec(spec)
    spec.loader.exec_module(module)
    return module

class Arma3(unittest.TestCase):
    def setUp(self):
        self.runtime = load("customer-runtime")
        self.runtime.select_game("arma-3")
        self.settings = dict(name="PlayBound", password="private", maxPlayers=6, mission="MP_COOP_m01.Stratis")

    def test_command(self):
        cfg = self.runtime.config_bytes(json.dumps(self.settings),2408)
        self.assertIn(b'maxPlayers=6;', cfg)
        self.assertIn(b'verifySignatures=2;', cfg)
        args = self.runtime.command(Path("/data"),10,2408,4096,native_settings=self.settings,asset_directory=11)
        self.assertIn("/game-data/arma3server_x64",args)
        self.assertIn("-port=2408",args)
        self.assertIn("-config=/server/server.cfg",args)
        self.assertNotIn("private"," ".join(args))
        self.assertIn("/proc/self/fd/11",args)
        with self.assertRaises(ValueError):
            self.runtime.command(Path("/data"),10,2408,4096,native_settings=self.settings)

    def test_reject(self):
        for changed in [dict(maxPlayers=True),dict(maxPlayers=33),dict(password='";'),dict(name="a\\nb"),
                        dict(mission="../file"),dict(mod="workshop")]:
            with self.assertRaises(ValueError):
                self.runtime.config_bytes(json.dumps({**self.settings,**changed}),2408)
        with self.assertRaises(ValueError):
            self.runtime.config_bytes(json.dumps(self.settings),2409)

    def test_rogly_volume(self):
        provision = load("provision-rogly-master").provision
        name = "playbound-isolated-arma-3-data-v1"
        pin = load("customer-xonotic-assets").ROOM_PINS["arma-3"]
        files = {"profile.json": [0o444, 135485, pin], "arma3server_x64": [0o555, 1, "0"*64]}
        item = dict(key=f"artifacts/server-masters/v1/portable/portable-arma-3/{pin}/linux.tar.zst",
                    sha256="74476e115304490df2dc6f9afa09c216ed283484b471bde34d4f47b2295f8a47",
                    bytes=2785164305, files=files)
        def verify(**changes):
            provision({"portableInventory": {"portable-arma-3": {**item, **changes}}}, name, True)
        verify()
        for change in [dict(key=item["key"].replace("arma-3","other")), dict(sha256="0"*64),
                       dict(bytes=1), dict(steamFiles=[]),
                       dict(files={**files,"arma3server_x64":[0o444,1,"0"*64]}),
                       dict(files={**files,"../data":[0o444,1,"0"*64]})]:
            with self.assertRaises(ValueError):
                verify(**change)

    def test_port_group(self):
        bind = load("customer-bind-policy")
        for port in (2402,2408,2414,2420):
            bind.instructions(port,auxiliary_profile="arma-3")
        for port in (2403,2419,2421,2426):
            with self.assertRaises(ValueError):
                bind.instructions(port,auxiliary_profile="arma-3")

if __name__ == "__main__":
    unittest.main()
