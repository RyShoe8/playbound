"""Room configuration for Firestorm, against a small copy of the shipped INI layout."""
from pathlib import Path
import os
import runpy
import sys
import tempfile
import types
import unittest

BOOT = runpy.run_path(str(Path(__file__).with_name("customer-firestorm.py")))
STAGE = runpy.run_path(str(Path(__file__).with_name("stage-firestorm.py")))
ROOM = {"name": "Friday night", "map": "CQ-Rift", "maxPlayers": 6}


def server(root):
    files = {
        "Engine/Config/BaseEngine.ini": "[StatNotifyProviders]\r\nStatsNotifyProvider_UDP=true\r\n",
        "Engine/Shaders/Common.usf": "shader",
        "UDKGame/Config/DefaultGame.ini": "MaxPlayers=64\r\nMaxSpectators=0\r\nServerName=FireStorm Server\r\n",
        "UDKGame/Config/DefaultRenegadeX.ini": "bEnableRcon=True\r\nbLogRcon=true\r\nbListed=true\r\n"
            "[RenX_Game.Rx_Rcon_Out]\r\nAddress=bot.example\r\nPort=21338\r\n",
        "UDKGame/Config/DefaultEngine.ini": "[URL]\r\nMap=x\r\nQueryPort=27015\r\n",
        "UDKGame/Config/PCServer/Cooked/UDKEngine.ini": "generated",
        "UDKGame/CookedPCServer/CQ-Rift.upk": "map",
        "Binaries/Win64/UDK.exe": "engine",
    }
    for name, text in files.items():
        (root / name).parent.mkdir(parents=True, exist_ok=True)
        (root / name).write_bytes(text.encode())


class Firestorm(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root, self.work = Path(temp.name) / "server", Path(temp.name) / "room"
        self.work.mkdir()
        server(self.root)

    def test_room_owns_its_configuration_and_ports(self):
        shipped = {p: p.read_bytes() for p in self.root.rglob("*") if p.is_file()}
        game, args = BOOT["prepare"](self.root, self.work, 28523, ROOM)
        read = lambda name: (game / name).read_text()
        self.assertIn("Port=28523\n", read("UDKGame/Config/DefaultEngine.ini").replace("\r", ""))
        self.assertIn("PeerPort=28524", read("UDKGame/Config/DefaultEngine.ini"))
        self.assertIn("QueryPort=28525", read("UDKGame/Config/DefaultEngine.ini"))
        self.assertIn("StatsNotifyProvider_UDP=false", read("Engine/Config/BaseEngine.ini"))
        self.assertIn("MaxPlayers=6", read("UDKGame/Config/DefaultGame.ini"))
        rules = read("UDKGame/Config/DefaultRenegadeX.ini")
        self.assertIn("bEnableRcon=False", rules)
        self.assertNotIn("bot.example", rules)
        self.assertEqual(read("UDKGame/Config/PCServer/Cooked/UDKEngine.ini"), "generated")
        self.assertIn("-port=28523", args)
        self.assertIn("CQ-Rift?maxplayers=6", args)
        self.assertTrue((game / "Binaries").is_symlink())
        self.assertEqual(shipped, {p: p.read_bytes() for p in self.root.rglob("*") if p.is_file()})

    def test_rejects_anything_outside_the_contract(self):
        for change in ({"map": "CQ-Rift?exec"}, {"maxPlayers": 17}, {"maxPlayers": True}, {"name": "a\nb"}, {"extra": 1}):
            self.assertRaises(ValueError, BOOT["check"], 28520, {**ROOM, **change})
        for port in (28519, 28521, 28550):
            self.assertRaises(ValueError, BOOT["check"], port, ROOM)

    def test_a_changed_release_fails_instead_of_starting(self):
        (self.root / "UDKGame/Config/DefaultGame.ini").write_text("MaxPlayers=64\n")
        self.assertRaises(ValueError, BOOT["prepare"], self.root, self.work, 28520, ROOM)

    def test_wineserver_stays_a_child_of_the_room(self):
        # leases.py opens a port only when the room's own process tree holds the socket.
        tools = self.work / "bin"
        tools.mkdir()
        fake = tools / "wineserver"
        fake.write_text(f"#!{sys.executable}\nimport os, socket, sys, time\n"
                        "if sys.argv[1] == '-w': sys.exit()\n"
                        "assert sys.argv[1] == '-f'\n"
                        f"os.chdir({str(self.work)!r})\n"
                        "open('pid', 'w').write(f'{os.getpid()} {os.getppid()}')\n"
                        "s = socket.socket(socket.AF_UNIX); s.bind('socket'); s.listen(); time.sleep(30)\n")
        fake.chmod(0o755)
        BOOT["keep_sockets"]({"PATH": str(tools)})
        pid, parent = map(int, (self.work / "pid").read_text().split())
        os.kill(pid, 9)
        os.waitpid(pid, 0)
        self.assertEqual(parent, os.getpid())

    def test_rental_gate_expects_the_limits_the_scope_is_given(self):
        load = lambda name: runpy.run_path(str(Path(__file__).with_name(name)))
        cpus, memory, pids = load("customer-resources.py")["PROFILES"]["firestorm"]
        runtime = load("customer-runtime.py")["verify_scope"]
        scope = self.work / "room.scope"
        scope.mkdir()
        for name, value in {"cpu.max": f"{cpus * 100000} 100000", "memory.max": memory, "memory.swap.max": 0,
                            "pids.max": pids, "memory.oom.group": 1}.items():
            (scope / name).write_text(str(value))
        gate = {**runtime.__globals__, "GAME": "firestorm", "scope_path": lambda *_: scope,
                "pwd": types.SimpleNamespace(getpwnam=lambda _: types.SimpleNamespace(pw_uid=1))}
        (self.work / "2").mkdir()
        (self.work / "2/cgroup").write_text("0::/system.slice/room.scope")
        gate["Path"] = lambda _: self.work
        check = types.FunctionType(runtime.__code__, gate)
        resources = types.SimpleNamespace(verify_process=lambda *_: None)
        self.assertEqual(check(resources, "id", 2, "x", cpus * 1000, memory // 1024 ** 2), scope)

    def test_package_members_cannot_leave_the_staging_folder(self):
        row = lambda path: [{"Path": path, "NewHash": "a"}]
        self.assertRaises(ValueError, STAGE["select"], row("UDKGame\\..\\..\\etc"))
        self.assertEqual(list(STAGE["select"](row("UDKGame\\Config\\a.ini") + row("Binaries\\Win32\\UDK.exe"))), ["UDKGame/Config/a.ini"])


if __name__ == "__main__":
    unittest.main()
