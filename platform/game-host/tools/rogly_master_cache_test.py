import importlib.util
import json
import os
from pathlib import Path
import tempfile
import time
import types
import unittest
from unittest.mock import MagicMock, patch

here = Path(__file__).parent


def load(name, file):
    spec = importlib.util.spec_from_file_location(name, here / file)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


volume = load("volume", "rogly-master-volume.py")
with patch("importlib.machinery.SourceFileLoader") as loader:
    loader.return_value.load_module.return_value = volume
    cache = load("cache", "rogly-master-cache.py")

GiB = 2**30


class Disk(unittest.TestCase):
    """A 100 GiB disk whose use follows what the sweep releases."""

    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        root = Path(folder.name)
        paths = {name: root / name for name in ("cache", "registry", "games", "run", "published")}
        for path in paths.values():
            path.mkdir()
        self.paths = types.SimpleNamespace(**paths)
        self.used = 80
        self.released = []
        self.in_use = set()
        self.report = {"needBytes": 0, "games": {}, "items": [], "volumeGames": {"cs2": "counter-strike-2"}}
        for target, name, value in [
            (volume, "CACHE", paths["cache"]), (volume, "REGISTRY", paths["registry"]), (volume, "PUBLISHED", paths["published"]),
            (cache, "LOCKS", paths["cache"] / ".locks"), (cache, "GAMES", paths["games"]), (cache, "RUN", paths["run"]),
            (cache, "used_percent", lambda path: self.used), (cache, "free_bytes", lambda path: (100 - self.used) * GiB),
            (cache, "agent", self.agent), (cache, "release", self.release)]:
            patcher = patch.object(target, name, value)
            patcher.start()
            self.addCleanup(patcher.stop)

    def agent(self, path, payload=None, timeout=30):
        if path == "/cache":
            return self.report
        return {"bytesReleased": self.free(payload["key"])}

    def release(self, name, close_idle=False):
        return bool(self.free(name))

    def free(self, name):
        if name in self.in_use:
            return 0
        self.released.append(name)
        self.used -= 4
        return 4 * GiB

    def item(self, key, tier, used_at):
        self.report["items"].append({"key": key, "tier": tier, "lastUsedAt": used_at, "request": {"action": "evict-depot-assets", "key": key}})

    def volume(self, stem, tier=0, used_at=0, game=None):
        name = "playbound-isolated-" + stem + "-data-v1"
        (self.paths.cache / name).mkdir()
        (self.paths.registry / (name + ".json")).write_text(json.dumps({"files": {"server": [0o555, 2 * GiB, "x"]}}))
        self.report["games"][game or stem] = {"tier": tier, "lastUsedAt": used_at}
        return name

    def test_leaves_everything_alone_below_the_limit(self):
        self.used = 75
        self.item("old", 0, 1)
        cache.make_room()
        self.assertEqual(self.released, [])

    def test_releases_least_recently_used_first_and_stops_at_the_target(self):
        for key, used_at in (("newest", 30), ("oldest", 10), ("middle", 20), ("newer", 25)):
            self.item(key, 0, used_at)
        cache.make_room()
        self.assertEqual(self.released, ["oldest", "middle", "newer"])
        self.assertEqual(self.used, 68)

    def test_popular_and_rented_games_go_last_and_protected_games_never(self):
        future = time.time() * 1000 + 10**9
        rented = self.volume("cs2", 2, future, "counter-strike-2")
        self.volume("valheim", 3, 1)
        self.item("popular", 1, 1)
        self.item("ordinary", 0, future)
        self.used = 99
        cache.make_room()
        self.assertEqual(self.released, ["ordinary", "popular", rented])

    def test_makes_room_for_an_incoming_restore_below_the_limit(self):
        self.used = 65
        self.item("a", 0, 1)
        self.item("b", 0, 2)
        cache.make_room(38 * GiB)
        self.assertEqual(self.released, ["a"])

    def test_waits_after_a_pass_that_frees_nothing(self):
        self.item("busy", 0, 1)
        self.in_use.add("busy")
        cache.make_room()
        self.in_use.clear()
        cache.make_room()
        self.assertEqual(self.released, [])
        marker = self.paths.run / "nothing-to-release"
        os.utime(marker, (0, 0))
        cache.make_room()
        self.assertEqual(self.released, ["busy"])

    def test_one_damaged_copy_does_not_stop_the_rest(self):
        damaged = self.volume("aaa")
        self.item("next", 1, 1)
        def release(name, close_idle=False):
            self.assertEqual(name, damaged)
            raise RuntimeError("Local cache differs")
        with patch.object(cache, "release", release):
            cache.make_room()
        self.assertEqual(self.released, ["next"])

    def test_every_short_volume_name_finds_its_game(self):
        for name, game in (("playbound-isolated-cs2-data-v1", "counter-strike-2"), ("playbound-isolated-xonotic-data-086", "xonotic"),
            ("playbound-isolated-bombsquad-python-v1", "bombsquad"), ("playbound-isolated-arma-3-data-v1", "arma-3"), ("playbound-isolated-hurry", "hurry")):
            self.assertEqual(cache.volume_game(name, self.report["volumeGames"]), game)

    def test_inspection_from_a_login_session_does_not_download_the_game(self):
        name = self.volume("cs2")
        (self.paths.cache / name).rmdir()
        with patch.object(volume, "restore") as download, patch.object(cache, "login_shell_request", return_value="ls"):
            with self.assertRaises(SystemExit):
                cache.restore(name)
            download.assert_not_called()
            (self.paths.run / name).touch()  # "warm" was asked for this one
            cache.restore(name)
            download.assert_called_once_with(name)

    def test_a_server_start_restores_even_when_cleanup_is_unavailable(self):
        name = self.volume("cs2")
        (self.paths.cache / name).rmdir()
        with patch.object(volume, "restore") as download, patch.object(cache, "login_shell_request", return_value=None), \
                patch.object(cache, "agent", side_effect=OSError):
            cache.restore(name)
        download.assert_called_once_with(name)


class Release(unittest.TestCase):
    """One volume whose mount is still open."""

    def attempt(self, close_idle=True, open_for=7200, in_use=False, archived=True):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            local, registry = root / "cache", root / "registry"
            (local / "vol").mkdir(parents=True)
            registry.mkdir()
            (registry / "vol.json").write_text(json.dumps({"files": {}}))
            state, stops = ["active"], []
            def run(*args):
                if args[1] == "list-jobs":
                    return ""
                return state[0] if "ActiveState" in args else str(int((time.monotonic() - open_for) * 1e6))
            def command(args, **kwargs):
                if "stop" in args:
                    stops.append(args)
                    state[0] = "inactive"
                return MagicMock(returncode=0)
            with patch.object(volume, "CACHE", local), patch.object(volume, "REGISTRY", registry), patch.object(volume, "inventory", return_value={}), \
                    patch.object(volume, "signed_download", side_effect=None if archived else OSError), \
                    patch.object(cache, "names", return_value=("m", "a", "s")), patch.object(cache, "run", run), \
                    patch.object(cache.time, "monotonic", return_value=time.monotonic() + 10**6), \
                    patch.object(cache.subprocess, "run", command), patch.object(cache, "runtime_uses_cache", return_value=in_use):
                return cache.release("vol", close_idle=close_idle), len(stops), (local / "vol").exists()

    def test_closes_an_idle_volume_before_releasing_it(self):
        self.assertEqual(self.attempt(), (True, 1, False))

    def test_leaves_recent_used_or_unarchived_volumes_open(self):
        for options in ({"open_for": 60}, {"in_use": True}, {"archived": False}, {"close_idle": False}):
            self.assertEqual(self.attempt(**options), (False, 0, True), options)


class Mounts(unittest.TestCase):
    def uses(self, destination, allow):
        source = str(volume.CACHE / "vol")
        mountinfo = MagicMock()
        mountinfo.read_text.return_value = f"36 35 8:1 {source} {destination} ro - ext4 /dev/sda1 ro"
        process = MagicMock()
        def child(part):
            if part == "mountinfo":
                return mountinfo
            if part == "fd":
                return MagicMock(glob=lambda pattern: [])
            return MagicMock(read_text=lambda: "")
        process.__truediv__.side_effect = child
        with patch.object(cache.Path, "glob", return_value=[process]), patch.object(cache.os, "readlink", return_value="/elsewhere"):
            return cache.runtime_uses_cache("vol", allow_public_mount=allow)

    def test_ignores_the_public_mount_but_not_a_customer_bind(self):
        public = str(volume.PUBLISHED / "vol")
        self.assertFalse(self.uses(public, True))
        self.assertTrue(self.uses(public, False))
        self.assertTrue(self.uses("/game-data", True))


class Caller(unittest.TestCase):
    def ask(self, journal, cgroup):
        read = MagicMock(side_effect=cgroup) if isinstance(cgroup, type) else MagicMock(return_value=cgroup)
        with patch.object(cache, "names", return_value=("m", "a", "s")), patch.object(cache.time, "sleep"), \
                patch.object(cache.subprocess, "run", return_value=MagicMock(stdout=journal)), patch.object(cache.Path, "read_text", read):
            return cache.login_shell_request("playbound-isolated-cs2-data-v1")

    def test_recognises_only_login_sessions(self):
        journal = "Got automount request for /x, triggered by 40 (node)\nGot automount request for /x, triggered by 41 (ls)\n"
        self.assertEqual(self.ask(journal, "0::/user.slice/user-0.slice/session-3.scope\n"), "ls")
        self.assertIsNone(self.ask(journal, "0::/system.slice/playbound-game-host.service\n"))
        self.assertIsNone(self.ask(journal, FileNotFoundError))
        self.assertIsNone(self.ask("", "0::/user.slice/user-0.slice/session-3.scope\n"))


if __name__ == "__main__":
    unittest.main()
