import hashlib
import importlib.util
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("volume", Path(__file__).with_name("rogly-master-volume.py"))
volume = importlib.util.module_from_spec(spec)
spec.loader.exec_module(volume)


class ArchiveTransport(unittest.TestCase):
    def test_resumes_after_partial_download_and_ignored_range(self):
        import io
        from unittest.mock import MagicMock
        def response(data, code):
            proc = MagicMock(stdout=io.BytesIO(data),stdin=io.BytesIO(),returncode=code)
            proc.__enter__.return_value = proc
            return proc
        replies = [response(b"ab",28),response(b"",33),response(b"cde",0)]
        with patch.object(volume,"signed_download",return_value="https://s3.rogly.net/private") as sign, patch.object(volume.subprocess,"Popen",side_effect=replies) as call:
            self.assertEqual(b"".join(volume.archive_chunks({"bytes":5})),b"abcde")
            self.assertEqual(sign.call_count,3)
            self.assertNotIn("--continue-at",call.call_args_list[0].args[0])
            for c in call.call_args_list[1:]:
                self.assertEqual(c.args[0][-2:],["--continue-at","2"])
                self.assertNotIn("private",str(c.args))

    def test_exhausts_signing_retries(self):
        with patch.object(volume,"signed_download",side_effect=TimeoutError):
            with self.assertRaises(ValueError):
                list(volume.archive_chunks({"bytes":5}))

    def test_restore_reports_progress_and_clears_it(self):
        import json, shutil, subprocess, tarfile
        if not shutil.which("zstd"):
            self.skipTest("zstd is not installed")
        with tempfile.TemporaryDirectory() as folder:
            base = Path(folder)
            name = "playbound-isolated-example-data-v1"
            source = base / "source"
            source.mkdir()
            (source / "server.bin").write_bytes(b"x" * 3_000_000)
            files = {".": [0o755, None, None], "server.bin": [0o555, 3_000_000, hashlib.sha256(b"x" * 3_000_000).hexdigest()]}
            with tarfile.open(base / "a.tar", "w") as archive:
                archive.add(source, arcname=".")
            subprocess.run(["zstd", "-q", str(base / "a.tar")], check=True)
            packed = (base / "a.tar.zst").read_bytes()
            (base / "registry").mkdir()
            (base / "registry" / (name + ".json")).write_text(json.dumps(dict(key="k", bytes=len(packed),
                sha256=hashlib.sha256(packed).hexdigest(), files=files)))
            seen = []
            real = volume.Progress.save
            def save(progress):
                real(progress)
                seen.append(json.loads(progress.path.read_text()))
            with patch.object(volume, "REGISTRY", base / "registry"), patch.object(volume, "CACHE", base / "cache"), \
                 patch.object(volume, "archive_chunks", return_value=iter([packed])), patch.object(volume.Progress, "save", save), \
                 patch.object(volume.time, "monotonic", side_effect=range(100)):
                volume.restore(name)
            self.assertEqual(seen[0], dict(bytes=0, total=3_000_000))
            self.assertEqual(seen[-1], dict(bytes=3_000_000, total=3_000_000))
            self.assertTrue((base / "cache" / name / "server.bin").is_file())
            self.assertEqual(list((base / "cache" / ".progress").iterdir()), [])


if __name__=="__main__": unittest.main()
