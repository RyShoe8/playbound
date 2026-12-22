"""Download the pinned Firestorm dedicated server into a new staging directory.

Totem Arts publishes the server as a separate product (tsserver) from the client.
Every file is checked against the pinned publisher manifest. Nothing is executed
except xdelta3, which unpacks the publisher's downloads.
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import urllib.request

RELEASE = "TSServer18847"
VERSION = "1.1.1266"
MANIFEST_SHA256 = "8cf4eb01ddc7632ead0097d0aceb400855bbedc4bed814dbce933e6a70e0fcfb"
ORIGIN = "https://patches.totemarts.services/" + RELEASE
# The 32-bit engine, publisher redistributables and menu movies are not used by a room.
KEEP = ("Binaries/Win64/", "Engine/", "UDKGame/")
SKIP = ("UDKGame/Movies/",)
# UDK.exe is a .NET launcher, so Wine needs Mono before it can start.
MONO = "wine-mono-8.1.0-x86.msi"
MONO_URL = "https://github.com/madewokherd/wine-mono/releases/download/wine-mono-8.1.0/" + MONO
MONO_SHA256 = "0ed3ec533aef79b2f312155931cf7b1080009ac0c5b4c2bcfeb678ac948e0810"


def digest(file):
    with file.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def fetch(url, target):
    request = urllib.request.Request(url, headers={"User-Agent": "game-host-stage/1"})
    with urllib.request.urlopen(request, timeout=60) as response, target.open("xb") as out:
        shutil.copyfileobj(response, out, 1024 * 1024)


def select(manifest):
    """Portable package members, rejecting any path that could leave the package."""
    chosen = {}
    for item in manifest:
        name = item["Path"].replace("\\", "/")
        if any(part in ("", ".", "..") or ":" in part for part in name.split("/")):
            raise ValueError("Bad package member")
        if not item["NewHash"] or not name.startswith(KEEP) or name.startswith(SKIP):
            continue
        if name.lower() in {n.lower() for n in chosen}:
            raise ValueError("Duplicate package member")
        chosen[name] = item
    return chosen


def stage(destination, workers=8):
    destination = destination.absolute()
    if destination.exists():
        raise ValueError("Choose a new staging directory")
    if not shutil.which("xdelta3"):
        raise ValueError("Install xdelta3 first")
    destination.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix=".partial-firestorm-", dir=destination.parent) as temp:
        work = Path(temp)
        manifest = work / "manifest.json"
        fetch(ORIGIN + "/instructions.json", manifest)
        if digest(manifest) != MANIFEST_SHA256:
            raise ValueError("Publisher manifest differs from the reviewed release")
        root = work / "server"
        members = select(json.loads(manifest.read_bytes()))

        def member(entry):
            name, item = entry
            target = root / name
            target.parent.mkdir(parents=True, exist_ok=True)
            packed = target.with_name(target.name + ".packed")
            fetch(ORIGIN + "/full/" + item["NewHash"], packed)
            if digest(packed) != item["CompressedHash"].lower():
                raise ValueError("Unexpected download: " + name)
            subprocess.run(["xdelta3", "-d", "-q", str(packed), str(target)], check=True, stdin=subprocess.DEVNULL)
            packed.unlink()
            if digest(target) != item["NewHash"].lower():
                raise ValueError("Unexpected file: " + name)
            return dict(path=name, bytes=target.stat().st_size, sha256=item["NewHash"].lower())

        with ThreadPoolExecutor(workers) as pool:
            rows = sorted(pool.map(member, members.items()), key=lambda row: row["path"])
        mono = root / "redist" / MONO
        mono.parent.mkdir()
        fetch(MONO_URL, mono)
        if digest(mono) != MONO_SHA256:
            raise ValueError("Unexpected Wine Mono package")
        rows.append(dict(path="redist/" + MONO, bytes=mono.stat().st_size, sha256=MONO_SHA256))
        rows.sort(key=lambda row: row["path"])
        (root / "profile.json").write_text(json.dumps(dict(game="firestorm", files=rows), sort_keys=True))
        os.replace(root, destination)
    return rows


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path)
    rows = stage(parser.parse_args().destination)
    print(json.dumps(dict(version=VERSION, files=len(rows), bytes=sum(r["bytes"] for r in rows))))


if __name__ == "__main__":
    main()
