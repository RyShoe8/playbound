"""Download the pinned MechWarrior: Living Legends server into a new staging directory.

The team's own launcher updates a game file by file from the same address. Every
file is checked against the pinned publisher manifest. Nothing is executed.
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import tempfile
import urllib.parse
import urllib.request

VERSION = "0.20.2"
MANIFEST_SHA256 = "a72e9c097fdbe62749a918d88918c20bd636c4dc589cd6089fdeafc93a9c1e22"
ORIGIN = "https://mechlivinglegends.net/content/game"
# Only the 64-bit engine runs a room. The 32-bit engine, editor, launcher,
# manuals and redistributables are for players' computers.
KEEP = ("Bin64/", "Game/", "Mods/MWLL/bin64/", "Mods/MWLL/Game/", "Mods/MWLL/info.xml",
        "Mods/MWLL/autoexec.cfg", "Mods/MWLL/MWLL-Revision.txt")
ROW = re.compile(r"/([A-Za-z0-9_. /-]{1,240}):([0-9A-F]{32}):([0-9]{1,11})")


def digest(file, method="sha256"):
    with file.open("rb") as stream:
        return hashlib.file_digest(stream, method).hexdigest()


def fetch(url, target, expected=None):
    request = urllib.request.Request(url, headers={"User-Agent": "game-host-stage/1"})
    with urllib.request.urlopen(request, timeout=60) as response, target.open("xb") as out:
        shutil.copyfileobj(response, out, 1024 * 1024)
    if expected is not None and target.stat().st_size != expected:
        raise ValueError("Incomplete download: " + target.name)


def select(manifest):
    """Server files in the manifest, rejecting any path that could leave the package."""
    chosen, seen = {}, set()
    for line in manifest.splitlines():
        match = ROW.fullmatch(line)
        if not match:
            raise ValueError("Unexpected manifest row")
        name, md5, size = match[1], match[2].lower(), int(match[3])
        if any(part in ("", ".", "..") for part in name.split("/")):
            raise ValueError("Bad package member")
        if name.lower() in seen:
            raise ValueError("Duplicate package member")
        seen.add(name.lower())
        if name.startswith(KEEP):
            chosen[name] = (md5, size)
    if not chosen:
        raise ValueError("Empty package")
    return chosen


def stage(destination, workers=6):
    destination = destination.absolute()
    if destination.exists():
        raise ValueError("Choose a new staging directory")
    destination.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix=".partial-mwll-", dir=destination.parent) as temp:
        work = Path(temp)
        manifest = work / "GameManifest.dat"
        fetch(ORIGIN + "/GameManifest.dat", manifest)
        if digest(manifest) != MANIFEST_SHA256:
            raise ValueError("Publisher manifest differs from the reviewed release")
        root = work / "server"

        def member(entry):
            name, (md5, size) = entry
            target = root / name
            target.parent.mkdir(parents=True, exist_ok=True)
            fetch(ORIGIN + "/" + urllib.parse.quote(name), target, size)
            if digest(target, "md5") != md5:
                raise ValueError("Unexpected file: " + name)
            return dict(path=name, bytes=size, sha256=digest(target))

        with ThreadPoolExecutor(workers) as pool:
            rows = sorted(pool.map(member, select(manifest.read_text("ascii")).items()), key=lambda row: row["path"])
        (root / "profile.json").write_text(json.dumps(dict(game="mechwarrior-living-legends", files=rows), sort_keys=True))
        os.replace(root, destination)
    return rows


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path)
    rows = stage(parser.parse_args().destination)
    print(json.dumps(dict(version=VERSION, files=len(rows), bytes=sum(row["bytes"] for row in rows))))


if __name__ == "__main__":
    main()
