#!/usr/bin/python3
"""Register and restore only the immutable, manifest-verified customer runtime publications."""
from concurrent.futures import ThreadPoolExecutor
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
    profile = root / "profile.json"
    fingerprint = digest(profile)
    if "steamFiles" in receipt:
        if name != "playbound-isolated-cs2-data-v1":
            raise ValueError("Unexpected split publication")
        fingerprint = hashlib.sha256(b"steam-split-v1:" + profile.read_bytes()).hexdigest()
    key = "artifacts/server-masters/v1/isolated/" + name + "/" + fingerprint + "/linux.tar.zst"
    if receipt["key"] != key or not re.fullmatch("[0-9a-f]{64}", receipt["sha256"]) or receipt["bytes"] < 1:
        raise ValueError("Unexpected object identity")
    record = dict(key=key, sha256=receipt["sha256"], bytes=receipt["bytes"], files=inventory(root))
    if "steamFiles" in receipt:
        record["steamFiles"] = receipt["steamFiles"]
        steam_paths(record)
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


def steam_paths(record):
    paths = record.get("steamFiles", [])
    if not isinstance(paths, list) or len(paths) > 4096 or len(set(paths)) != len(paths):
        raise ValueError("Invalid Steam object list")
    for rel in paths:
        if not re.fullmatch(r"game/[A-Za-z0-9_./+-]+", rel) or ".." in Path(rel).parts or str(Path(rel)) != rel:
            raise ValueError("Invalid Steam object path")
        mode, size, checksum = record["files"][rel]
        if mode not in (0o444, 0o555) or not 0 < size <= 2**32 or not re.fullmatch("[0-9a-f]{64}", checksum):
            raise ValueError("Invalid Steam object identity")
    return set(paths)


def copy_verified_asset(source, target, row):
    """Copy bytes, never permissions or links, from an optional local Steam cache."""
    mode, size, checksum = row
    if not source.is_absolute():
        raise ValueError("Expected absolute path")
    try:
        fd = os.open("/", os.O_DIRECTORY | os.O_RDONLY)
        try:
            for part in source.parts[1:-1]:
                child = os.open(part, os.O_DIRECTORY | os.O_RDONLY | os.O_NOFOLLOW, dir_fd=fd)
                os.close(fd)
                fd = child
            raw = os.open(source.name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=fd)
        finally:
            os.close(fd)
    except OSError:
        return False
    with os.fdopen(raw, "rb") as handle:
        info = os.fstat(handle.fileno())
        if not stat.S_ISREG(info.st_mode) or info.st_size != size or info.st_nlink != 1:
            return False
        sha = hashlib.sha256()
        left = size
        with target.open("xb") as out:
            while left:
                chunk = handle.read(min(left, 1024 * 1024))
                if not chunk:
                    break
                sha.update(chunk)
                out.write(chunk)
                left -= len(chunk)
        if left or sha.hexdigest() != checksum:
            target.unlink()
            return False
        target.chmod(mode)
        return True


def restore_steam_file(root, rel, row):
    mode, size, checksum = row
    obj = dict(key=f"artifacts/server-masters/v1/steam/{checksum[:2]}/{checksum}", bytes=size)
    target = root / rel
    if copy_verified_asset(Path("/opt/playbound-host/games/counter-strike-2") / rel, target, row):
        return
    url = signed_download(obj)
    if any(c in url for c in '"\\\r\n'):
        raise ValueError("Invalid Steam object URL")
    with target.open("xb") as out:
        subprocess.run(["curl", "-q", "--config", "-", "--proto", "=https", "--fail", "--silent",
                        "--max-filesize", str(size), "--max-time", "300"],
                       input=('url = "' + url + '"\n').encode(), stdout=out, check=True)
    if target.stat().st_size != size or digest(target) != checksum:
        raise ValueError("Steam asset failed verification")
    target.chmod(mode)


def restore(name):
    record = json.loads((REGISTRY / (name + ".json")).read_bytes())
    external = steam_paths(record)
    if external and name != "playbound-isolated-cs2-data-v1":
        raise ValueError("Steam references on unexpected volume")
    CACHE.mkdir(mode=0o755, exist_ok=True)
    target = CACHE / name
    if target.is_dir():
        return
    reserve = (16 if external else 1) * 1024**3
    if shutil.disk_usage(CACHE).free < sum(v[1] or 0 for v in record["files"].values()) + reserve:
        raise RuntimeError("Insufficient local cache space")
    with tempfile.TemporaryDirectory(dir=CACHE) as stage:
        root = Path(stage) / "tree"
        root.mkdir()
        # curl handles the exact presigned query string. Supply it over stdin so it
        # never appears in the process list or diagnostic output.
        url = signed_download(record)
        if any(c in url for c in '"\\\r\n'):
            raise ValueError("Invalid URL encoding")
        curl = subprocess.Popen(["curl", "-q", "--config", "-", "--fail", "--silent", "--proto", "=https",
            "--max-time", "3600", "--speed-limit", "1024", "--speed-time", "120"], stdin=subprocess.PIPE, stdout=subprocess.PIPE)
        curl.stdin.write(('url = "' + url + '"\n').encode())
        curl.stdin.close()
        decoder = subprocess.Popen(["zstd", "-qdc"], stdin=subprocess.PIPE, stdout=subprocess.PIPE)
        transport = []
        def download():
            h = hashlib.sha256()
            size = 0
            try:
                while chunk := curl.stdout.read(1024 * 1024):
                    size += len(chunk)
                    if size > record["bytes"]:
                        raise ValueError("Archive exceeds expected size")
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
                    if h.hexdigest() != row[2]:
                        raise ValueError("Runtime file failed verification")
                    path.chmod(row[0])
            while decoder.stdout.read(65536):
                pass
            task.join()
            if decoder.wait() or curl.wait() or transport != [(record["bytes"],record["sha256"])] or seen != record["files"].keys() - external:
                raise ValueError("Incomplete or incorrect archive")
            if external:
                def fetch(rel):
                    restore_steam_file(root, rel, record["files"][rel])
                with ThreadPoolExecutor(max_workers=4) as workers:
                    for _ in workers.map(fetch, sorted(external)):
                        pass
            for rel, row in record["files"].items():
                if rel != "." and row[1] is None:
                    (root / rel).chmod(row[0])
            root.rename(target)
            target.chmod(record["files"]["."][0])
        finally:
            for proc in (curl, decoder):
                if proc.poll() is None:
                    proc.kill()
                proc.wait()
            task.join()


if __name__ == "__main__":
    action, name = sys.argv[1:]
    if not re.fullmatch(r"playbound-isolated-[a-z0-9-]+", name):
        raise ValueError("Unknown publication")
    {"register": register, "restore": restore}[action](name)
