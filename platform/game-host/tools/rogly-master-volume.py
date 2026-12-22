#!/usr/bin/python3
"""Register and restore only the immutable, manifest-verified customer runtime publications."""
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import sys
import tarfile
import tempfile
import threading
import time
import urllib.parse
import urllib.request

REGISTRY = Path("/etc/playbound-master-volumes")
CACHE = Path("/var/cache/playbound-master-volumes")
PUBLISHED = Path("/usr/local/libexec")
RECEIPTS = Path("/var/lib/playbound-master-receipts")


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def inventory(root):
    result = {}
    for path in [root, *root.rglob("*")]:
        info = path.lstat()
        if info.st_uid or info.st_mode & 0o7022 or not (stat.S_ISREG(info.st_mode) or stat.S_ISDIR(info.st_mode)):
            raise ValueError("Unexpected file permissions or type")
        directory = stat.S_ISDIR(info.st_mode)
        if not directory and info.st_nlink != 1:
            raise ValueError("Unexpected hard link")
        result[str(path.relative_to(root))] = [stat.S_IMODE(info.st_mode), None if directory else info.st_size, None if directory else digest(path)]
    return result


def register(name):
    root = PUBLISHED / name
    receipt = json.loads((RECEIPTS / (name + ".json")).read_bytes())
    key = "artifacts/server-masters/v1/isolated/" + name + "/" + digest(root / "profile.json") + "/linux.tar.zst"
    if receipt["key"] != key or not re.fullmatch("[0-9a-f]{64}", receipt["sha256"]) or receipt["bytes"] < 1:
        raise ValueError("Unexpected object identity")
    record = dict(key=key, sha256=receipt["sha256"], bytes=receipt["bytes"], files=inventory(root))
    REGISTRY.mkdir(mode=0o700, exist_ok=True)
    with (REGISTRY / (name + ".json")).open("x") as output:
        json.dump(record, output)


def signed_download(record):
    request = urllib.request.Request("https://playbound.club/api/internal/archive-transfer",
        data=json.dumps(dict(key=record["key"], action="get")).encode(),
        headers={"Authorization": "Bearer " + os.environ["GAME_HOST_SECRET"], "Content-Type": "application/json"})
    with urllib.request.urlopen(request, timeout=60) as response:
        result = json.load(response)
    url = urllib.parse.urlsplit(result["url"])
    if (url.scheme, url.netloc) != ("https", "s3.rogly.net") or result["sizeBytes"] != record["bytes"]:
        raise ValueError("Invalid archive response")
    return result["url"]


def archive_chunks(record):
    """Resume at the first undelivered byte. Curl rejects ignored resume requests."""
    total = record["bytes"]
    offset = 0
    for attempt in range(10):
        try:
            url = signed_download(record)
        except OSError:
            continue
        if any(c in url for c in '"\\\r\n'):
            raise ValueError("Invalid URL encoding")
        command = ["curl", "-q", "--config", "-", "--silent", "--fail", "--proto", "=https",
                   "--connect-timeout", "15", "--max-time", "300", "--speed-limit", "32768", "--speed-time", "20"]
        if offset:
            command += ["--continue-at", str(offset)]
        with subprocess.Popen(command, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL) as proc:
            try:
                proc.stdin.write(('url = "' + url + '"\n').encode())
                proc.stdin.close()
                while chunk := proc.stdout.read(1024*1024):
                    offset += len(chunk)
                    if offset > total:
                        raise ValueError("Archive exceeds expected size")
                    yield chunk
            finally:
                if not proc.stdout.closed:
                    proc.stdout.close()
                try:
                    proc.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    proc.kill()
                    proc.wait()
        if offset == total:
            if proc.returncode:
                raise ValueError("Incomplete archive response")
            return
    raise ValueError("Archive retries exhausted")


class Progress:
    """Tell the agent how much of a restore has arrived. It is only for display, so it never fails a restore."""
    def __init__(self, name, total):
        self.path = CACHE / ".progress" / (name + ".json")
        self.total = total
        self.bytes = 0
        self.written = 0
        self.save()

    def add(self, count):
        self.bytes += count
        if time.monotonic() - self.written >= 1:
            self.save()

    def save(self):
        self.written = time.monotonic()
        try:
            self.path.parent.mkdir(mode=0o755, exist_ok=True)
            partial = self.path.with_suffix(".tmp")
            partial.write_text(json.dumps(dict(bytes=self.bytes, total=self.total)))
            partial.chmod(0o644)
            partial.replace(self.path)
        except OSError:
            pass

    def clear(self):
        try:
            self.path.unlink(missing_ok=True)
        except OSError:
            pass


def restore(name):
    record = json.loads((REGISTRY / (name + ".json")).read_bytes())
    CACHE.mkdir(mode=0o755, exist_ok=True)
    target = CACHE / name
    if target.is_dir():
        return
    total = sum(v[1] or 0 for v in record["files"].values())
    if shutil.disk_usage(CACHE).free < total + 2**30:
        raise RuntimeError("Insufficient local cache space")
    progress = Progress(name, total)
    with tempfile.TemporaryDirectory(dir=CACHE) as stage:
        root = Path(stage) / "tree"
        root.mkdir()
        decoder = subprocess.Popen(["zstd", "-qdc"], stdin=subprocess.PIPE, stdout=subprocess.PIPE)
        transport = []
        def download():
            h = hashlib.sha256()
            size = 0
            try:
                for chunk in archive_chunks(record):
                    size += len(chunk)
                    h.update(chunk)
                    decoder.stdin.write(chunk)
                transport.append((size, h.hexdigest()))
            except (OSError, ValueError):
                pass
            finally:
                decoder.stdin.close()
        task = threading.Thread(target=download)
        task.start()
        seen = set()
        try:
            with tarfile.open(fileobj=decoder.stdout, mode="r|") as archive:
                for member in archive:
                    rel = member.name.removeprefix("./")
                    row = record["files"].get(rel)
                    if not row or rel in seen or Path(rel).is_absolute() or ".." in Path(rel).parts:
                        raise ValueError("Unexpected archive member")
                    seen.add(rel)
                    path = root / rel
                    if row[1] is None and member.isdir():
                        path.mkdir(exist_ok=True)
                        continue
                    if not member.isfile() or member.size != row[1]:
                        raise ValueError("Archive member type or size mismatch")
                    h = hashlib.sha256()
                    with archive.extractfile(member) as src, path.open("xb") as out:
                        while chunk := src.read(1024*1024):
                            h.update(chunk)
                            out.write(chunk)
                            progress.add(len(chunk))
                    if h.hexdigest() != row[2]:
                        raise ValueError("Runtime file failed verification")
                    path.chmod(row[0])
            while decoder.stdout.read(65536):
                pass
            task.join()
            if decoder.wait() or transport != [(record["bytes"],record["sha256"])] or seen != record["files"].keys():
                raise ValueError("Incomplete or incorrect archive")
            for rel, row in record["files"].items():
                if rel != "." and row[1] is None:
                    (root / rel).chmod(row[0])
            root.rename(target)
            target.chmod(record["files"]["."][0])
        finally:
            if decoder.poll() is None:
                decoder.kill()
            decoder.wait()
            task.join()
            progress.clear()


if __name__ == "__main__":
    action, name = sys.argv[1:]
    if not re.fullmatch(r"playbound-isolated-[a-z0-9-]+", name):
        raise ValueError("Unknown publication")
    {"register": register, "restore": restore}[action](name)
