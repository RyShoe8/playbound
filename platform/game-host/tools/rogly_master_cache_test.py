"""Exercise idle cache decisions without touching mounts or service credentials."""
import importlib.util
from pathlib import Path
from types import SimpleNamespace
import unittest
from unittest.mock import patch, Mock

spec = importlib.util.spec_from_file_location("cache", Path(__file__).with_name("rogly-master-cache.py"))
cache = importlib.util.module_from_spec(spec)
with patch("importlib.machinery.SourceFileLoader.load_module", return_value=Mock(CACHE=Path("/fixture"))):
    spec.loader.exec_module(cache)


class IdleCache(unittest.TestCase):
    def check(self, *, free=40, since="1000000", busy=(False, False), offline=False, code=0):
        with patch.object(cache.shutil, "disk_usage", return_value=SimpleNamespace(free=free*1024**3)), \
             patch.object(cache.time, "monotonic", return_value=8000), \
             patch.object(cache, "run", return_value=since), \
             patch.object(cache, "runtime_uses_cache", side_effect=busy), \
             patch.object(cache.v, "signed_download", side_effect=ValueError if offline else None), \
             patch.object(cache.subprocess, "run", return_value=SimpleNamespace(returncode=code)) as stop:
            result = cache.idle_mount("fixture", "fixture.mount", {})
            if result:
                stop.assert_called_once_with(["systemctl", "--job-mode=fail", "stop", "fixture.mount"], timeout=120)
            elif not code:
                stop.assert_not_called()
            return result

    def test_only_idle_under_pressure(self):
        self.assertTrue(self.check())
        self.assertFalse(self.check(free=96))
        self.assertFalse(self.check(since="7999000000"))
        self.assertFalse(self.check(since="0"))

    def test_busy_and_offline_never_evict(self):
        self.assertFalse(self.check(busy=(True,)))
        self.assertFalse(self.check(busy=(False, True)))
        self.assertFalse(self.check(offline=True))
        self.assertFalse(self.check(code=1))
