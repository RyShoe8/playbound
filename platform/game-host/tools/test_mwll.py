"""Room configuration and package selection for MechWarrior: Living Legends. No game code runs."""
import json
from pathlib import Path
import re
import runpy
import sys
import tempfile
import unittest

HOST = Path(__file__).parents[1]
ROOM = runpy.run_path(str(HOST / "mwllRoom.py"))
STAGE = runpy.run_path(str(Path(__file__).with_name("stage-mechwarrior-living-legends.py")))
CONFIG = {"name": "Friday night", "map": "TC_Marshes", "maxPlayers": 6}
MD5 = "A" * 32


class LivingLegends(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root, self.work = Path(temp.name) / "server", Path(temp.name) / "runtime"
        self.work.mkdir()
        (self.root / "Bin64").mkdir(parents=True)
        (self.root / "Bin64/CrysisWarsDedicatedServer.exe").touch()
        (self.root / "Mods/MWLL/Game/Levels/Multiplayer/TC/TC_Marshes").mkdir(parents=True)

    def test_room_writes_only_its_own_folder(self):
        shipped = sorted(self.root.rglob("*"))
        folder, args = ROOM["prepare"](self.root, self.work, 28563, CONFIG)
        lines = (self.work / "server.cfg").read_text().split()
        self.assertEqual(folder, self.root / "Bin64")
        self.assertIn("sv_port=28563", lines)
        self.assertIn("sv_maxplayers=6", lines)
        self.assertEqual(lines[-1], "g_nextlevel")
        self.assertNotRegex(" ".join(lines), "http_|rcon_")
        self.assertIn('name="Multiplayer/TC/TC_Marshes" gameRules="TerrainControl"', (self.work / "levelrotation.xml").read_text())
        self.assertIn("Z:" + str(self.work).replace("/", "\\"), args)
        self.assertEqual(shipped, sorted(self.root.rglob("*")))
        self.assertRaises(ValueError, ROOM["prepare"], self.root, self.work, 28563, {**CONFIG, "map": "TC_Missing"})

    def test_rejects_anything_outside_the_contract(self):
        for change in ({"map": "TC_Marshes?x"}, {"map": "XX_Marshes"}, {"map": "TC_../../x"}, {"map": 1}, {"maxPlayers": 33},
                       {"maxPlayers": True}, {"name": 'a"\nquit'}, {"extra": 1}):
            self.assertRaises(ValueError, ROOM["check"], 28560, {**CONFIG, **change})
        for port in (28559, 28570, "28560"):
            self.assertRaises(ValueError, ROOM["check"], port, CONFIG)

    def test_agrees_with_the_agent_on_ports_and_maps(self):
        lease = json.loads((HOST / "network/room-ports.json").read_text())["mechwarrior-living-legends"]
        self.assertEqual((lease["first"], lease["last"]), (ROOM["FIRST_PORT"], ROOM["LAST_PORT"]))
        maps = re.findall(r'"((?:TC|TSA|SA)_\w+)"', (HOST / "mwllRuntime.js").read_text())
        self.assertEqual(len(maps), 39)
        for name in maps:
            ROOM["check"](28560, {**CONFIG, "map": name})

    def test_logs_move_out_of_the_kept_prefix(self):
        documents = self.root.parent / "home/wine/drive_c/users/host/Documents"
        public = self.root.parent / "home/wine/drive_c/users/Public/Documents"
        public.mkdir(parents=True)
        (documents / "My Games/old").mkdir(parents=True)
        for _ in range(2):
            ROOM["private_logs"](self.root.parent / "home", self.work)
            link = documents / "My Games"
            self.assertTrue(link.is_symlink())
            self.assertTrue(link.samefile(self.work / "games"))
            (self.work / "games").rmdir()
        self.assertEqual(list(public.iterdir()), [])

    def test_revision_preflight_is_read_only(self):
        check = STAGE["check_revision"]
        self.assertRaises(ValueError, check, self.root)
        marker = self.root / "Mods/MWLL/MWLL-Revision.txt"
        for value in ("26031601", "0.20.2", "26110801 extra", "x" * 512):
            marker.write_text(value)
            self.assertRaises(ValueError, check, self.root)
            self.assertEqual(marker.read_text(), value)
        marker.write_bytes(b"26110801\r\n")
        self.assertEqual(check(self.root), "26110801")

    def test_client_check_detects_stale_active_module_after_successful_update(self):
        folder = self.root / "Mods/MWLL/bin64"
        folder.mkdir()
        (folder.parent / "MWLL-Revision.txt").write_bytes(b"26110801\r\n")
        active, release = folder / "mwll.dll", folder / "mwll_release.dll"
        active.write_bytes(b"debug")
        release.write_bytes(b"release")
        launcher = folder.parent / "MWLLLauncher.exe"
        launcher.write_bytes(b"client")
        manifest = "\n".join(
            f"/{f.relative_to(self.root).as_posix()}:{STAGE['digest'](f, 'md5').upper()}:{f.stat().st_size}"
            for f in (active, release, launcher)
        )
        files = STAGE["select"](manifest, client=True)
        check = STAGE["check_client"]
        self.assertEqual(check(self.root, files)["files"], 3)
        active.write_bytes(b"stale")
        with self.assertRaisesRegex(ValueError, "mwll.dll"):
            check(self.root, files)
        self.assertEqual(active.read_bytes(), b"stale")
        active.write_bytes(release.read_bytes())
        self.assertEqual(check(self.root, files)["revision"], "26110801")
        launcher.unlink()
        with self.assertRaisesRegex(ValueError, "MWLLLauncher.exe"):
            check(self.root, files)

    def test_package_takes_server_files_only(self):
        rows = [f"/Bin64/a b.dll:{MD5}:5", f"/Bin32/a.dll:{MD5}:5", f"/Mods/MWLL/MWLLLauncher.exe:{MD5}:5"]
        self.assertEqual(STAGE["select"]("\n".join(rows) + "\n"), {"Bin64/a b.dll": ("a" * 32, 5)})
        for bad in (f"/Bin64/../../etc:{MD5}:5", f"/Bin64//x:{MD5}:5", f"/Bin64/A B.dll:{MD5}:5", "/Bin64/x:zz:5", ""):
            self.assertRaises(ValueError, STAGE["select"], rows[0] + "\n" + bad + "\n\n")


if __name__ == "__main__":
    unittest.main()
