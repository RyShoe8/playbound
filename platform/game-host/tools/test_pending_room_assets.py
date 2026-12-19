from pathlib import Path
from tempfile import TemporaryDirectory
import hashlib
import json
import unittest
from unittest.mock import patch

import pending_room_assets as rooms


class Preparation(unittest.TestCase):
    def test_identity_and_slot_boundary(self):
        ref = {key: {"Enabled": True} for key in ["Capture", "Screenshots", "API", "Discord"]}
        ref.update(Sign={}, Channel={}, DebugOptions={}, Entrance={"Entries": [{"Type": 3}, {"Type": 1, "Channels": []}]})
        first = rooms.frontier_config(ref, "a"*24, 2)
        other = rooms.frontier_config(ref, "b"*24, 8)
        for field in ("Database", "User", "Password"):
            self.assertNotEqual(first["Database"][field], other["Database"][field])
        self.assertEqual(len(first["Entrance"]["Entries"]), 1)
        self.assertEqual(first["Entrance"]["Entries"][0]["Channels"][0]["MaxPlayers"], 2)
        self.assertFalse(first["API"]["Enabled"])
        self.assertFalse(first["AutoCreateAccount"])
        self.assertEqual(len(ref["Entrance"]["Entries"]), 2)
        lease = ("10.1.2.3", 53000, 53001, 53002)
        cfg = rooms.frontier_config(ref, "a"*24, 8, endpoint=lease)
        world = cfg["Entrance"]["Entries"][0]
        self.assertEqual(world["Type"], 1)
        self.assertEqual((world["IP"], cfg["Sign"]["Port"], cfg["Entrance"]["Port"], world["Channels"][0]["Port"]), lease)
        self.assertEqual(cfg["Database"]["Host"], "127.0.0.1")
        for endpoint in (("127.0.0.1", *lease[1:]), (*lease[:3], 53001), (*lease[:3], 5432)):
            with self.assertRaises(ValueError):
                rooms.frontier_config(ref, "a"*24, 8, endpoint=endpoint)
        for identity, slots in [("invalid", 8), ("a"*24, True), ("a"*24, 33), ("b"*24, 2.5)]:
            with self.assertRaises(ValueError):
                rooms.frontier_config(ref, identity, slots)

    def test_portable_package(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            server = root / "portable"
            (server / "Engine").mkdir(parents=True)
            name = "Engine/test.dat"
            digest = hashlib.sha256(b"stock").hexdigest()
            (server / name).write_bytes(b"stock")
            manifest = json.dumps([dict(Path=p, NewHash=digest) for p in
                                   (name, "Binaries/Win32/test", "UDKGame/Movies/movie")]).encode()
            (root / "manifest.json").write_bytes(manifest)
            profile = dict(game="renegade-x-staging", files=[dict(path=name, bytes=5, sha256=digest)])
            (server / "profile.json").write_bytes(json.dumps(profile, sort_keys=True).encode())
            with patch.object(rooms, "RX_HASH", hashlib.sha256(manifest).hexdigest()):
                self.assertEqual(rooms.check_renegade(root, server), {name: server / name})
                extra = server / "Engine/extra.dll"
                extra.write_bytes(b"unlisted")
                with self.assertRaises(ValueError):
                    rooms.check_renegade(root, server)
                extra.unlink()
                (server / name).write_bytes(b"wrong")
                with self.assertRaises(ValueError):
                    rooms.check_renegade(root, server)

    def test_map_and_private_config(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            rx = root / "DefaultRenegadeX.ini"
            rx.write_bytes(b"bEnableRcon=True\nbLogRcon=true\n[RenX_Game.Rx_Rcon_Out]\nAddress=external\nPort=21337\n")
            game = root / "DefaultGame.ini"
            engine = root / "DefaultEngine.ini"
            game.write_bytes(b"MaxPlayers=64\r\nMaxSpectators=3\r\nServerName=Stock\r\n")
            engine.write_bytes(b"[URL]\r\nQueryPort=27015\r\nbSerializeStartupPackagesFromMemory=true\r\n")
            assets = {"UDKGame/Config/DefaultRenegadeX.ini":rx, "UDKGame/Config/DefaultGame.ini":game, "UDKGame/Config/DefaultEngine.ini":engine,
                      "Binaries/Win64/UDK.exe":None, "UDKGame/CookedPC/Maps/RenX/CNC-Canyon.udk":None}
            args, changes = rooms.renegade_plan(assets, "CNC-Canyon", 6)
            self.assertIn("?MaxPlayers=6?", args[3])
            dest = root / "example"
            rooms.private_overlay(assets, changes, dest)
            self.assertEqual((dest / "UDKGame/Config/DefaultGame.ini").read_bytes(),
                             b"MaxPlayers=6\r\nMaxSpectators=0\r\nServerName=PlayBound\r\n")
            private = (dest / "UDKGame/Config/DefaultRenegadeX.ini").read_bytes()
            self.assertNotIn(b"external", private)
            self.assertIn(b"bEnableRcon=False", private)
            self.assertIn(b"FromMemory=false", (dest / "UDKGame/Config/DefaultEngine.ini").read_bytes())
            self.assertFalse((dest / "UDKGame/CookedPC").exists())
            master = root / "master"
            for folder in ("Binaries", "Engine", "UDKGame/CookedPC", "UDKGame/Localization", "UDKGame/Movies", "UDKGame/Splash"):
                (master / folder).mkdir(parents=True)
            (dest / "UDKGame/Cloud").mkdir()
            mounts = rooms.renegade_mounts(master, dest)
            self.assertEqual(mounts.count("--ro-bind"), 6)
            self.assertEqual(mounts.count("--bind"), 3)
            (master / "UDKGame/Movies").rmdir()
            self.assertEqual(rooms.renegade_mounts(master, dest).count("--ro-bind"), 5)
            with self.assertRaises(ValueError):
                rooms.renegade_mounts(master, master / "write")
            self.assertIn(b"MaxPlayers=64", game.read_bytes())
            with self.assertRaises(ValueError):
                rooms.private_overlay(assets, changes, dest)
            for mission, slots in [("CNC-Canyon", 9), ("CNC-Canyon?game=test", 4), ("CNC-Unlisted", 4)]:
                with self.assertRaises(ValueError):
                    rooms.renegade_plan(assets, mission, slots)
            with self.assertRaises(ValueError):
                rooms.renegade_plan(assets, "CNC-Canyon", 4, "Server\nMaxPlayers=64")
            game.write_bytes(b"MaxPlayers=6\nMaxPlayers=8\nMaxSpectators=0\n")
            with self.assertRaises(ValueError):
                rooms.renegade_plan(assets, "CNC-Canyon", 6)


if __name__ == "__main__":
    unittest.main()
