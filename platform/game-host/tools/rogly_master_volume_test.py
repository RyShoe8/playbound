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



if __name__=="__main__": unittest.main()
