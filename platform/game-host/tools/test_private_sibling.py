"""No game, systemd, Steam or production credentials required."""
import importlib.util
import io
from pathlib import Path, PurePosixPath
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("sibling", Path(__file__).with_name("private-sibling-smoke.py"))
sibling = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sibling)


class Room:
    def __init__(self, network, code=0):
        self.stdin = io.StringIO()
        self.stdout = io.StringIO("READY net:[%s]\n" % network)
        self.code = code
        self.returncode = None
        self.rechecked = False

    def poll(self):
        return self.returncode

    def communicate(self, message, timeout):
        if message != "recheck\n":
            raise ValueError("Unexpected instruction")
        self.rechecked = True
        self.returncode = self.code
        return "Shutdown complete", None

    def wait(self, timeout):
        self.returncode = self.code


class SiblingTest(unittest.TestCase):
    stage = PurePosixPath("/opt/playbound-host/staging/test")

    def run_rooms(self, first, second, game="wreckfest"):
        with patch.object(PurePosixPath, "resolve", lambda p, **kw: p, create=True), \
             patch.object(sibling.subprocess, "Popen", side_effect=[first, second]), \
             patch("sys.stdout", io.StringIO()):
            sibling.pair(self.stage, game)

    def test_both_must_recheck(self):
        first, second = Room(10), Room(11)
        self.run_rooms(first, second)
        self.assertTrue(first.rechecked and second.rechecked)

    def test_namespace_reuse_fails(self):
        with self.assertRaisesRegex(RuntimeError, "Shared"):
            self.run_rooms(Room(10), Room(10))

    def test_failed_shutdown_and_lost_peer(self):
        with self.assertRaisesRegex(RuntimeError, "shutdown"):
            self.run_rooms(Room(10, 1), Room(11))
        dead = Room(12)
        dead.returncode = 0
        with self.assertRaisesRegex(RuntimeError, "disappeared"):
            self.run_rooms(Room(10), dead)

    def test_unrecognized_paths_and_games_never_launch(self):
        with self.assertRaises(ValueError):
            sibling.pair(Path("/opt/playbound-host/games"), "wreckfest")
        with self.assertRaises(ValueError):
            self.run_rooms(Room(10), Room(11), "../other")


if __name__ == "__main__":
    unittest.main()
