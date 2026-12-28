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
# MWLL-Revision.txt from the same verified 0.20.2 package. Do not rely on
# info.xml's display version. Different revisions can have the same label.
REVISION = "26110801"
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


def select(manifest, *, client=False):
    """Keep server staging separate from full, read-only client checks."""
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
        if client or name.startswith(KEEP):
            chosen[name] = (md5, size)
    if not chosen:
        raise ValueError("Empty package")
    return chosen


def check_revision(root):
    marker = root / "Mods/MWLL/MWLL-Revision.txt"
    if not marker.is_file() or marker.stat().st_size > 32 or marker.resolve() != root.resolve() / "Mods/MWLL/MWLL-Revision.txt":
        raise ValueError("Missing or invalid Living Legends revision file")
    revision = marker.read_text(encoding="ascii").strip()
    if not re.fullmatch(r"[0-9]{8}", revision):
        raise ValueError("Invalid Living Legends revision")
    if revision != REVISION:
        raise ValueError(f"Installed revision {revision} differs from server revision {REVISION}. Update through the MWLL launcher before testing a join.")
    return revision


def publisher_manifest(work):
    manifest = work / "GameManifest.dat"
    fetch(ORIGIN + "/GameManifest.dat", manifest)
    if digest(manifest) != MANIFEST_SHA256:
        raise ValueError("Publisher manifest differs from the reviewed release")
    return manifest.read_text("ascii")


def check_client(root, members):
    """A current revision can coexist with an older active mwll.dll."""
    root = root.resolve(strict=True)
    revision = check_revision(root)
    mismatches = []
    for name, expected in members.items():
        target = root / name
        if not target.is_file() or target.resolve() != target:
            mismatches.append(name)
            continue
        # Launching in release mode can replace the shipped debug copy.
        choices = {expected}
        if name in ("Mods/MWLL/bin64/mwll.dll", "Mods/MWLL/bin32/mwll.dll"):
            release = members.get(name[:-4] + "_release.dll")
            if release:
                choices.add(release)
        size = target.stat().st_size
        if not any(size == length for _, length in choices) or (digest(target, "md5"), size) not in choices:
            mismatches.append(name)
    if mismatches:
        raise ValueError(f"{len(mismatches)} client files differ from the publisher package: " +
                         ", ".join(mismatches[:8]))
    return dict(version=VERSION, revision=revision, files=len(members))


def stage(destination, workers=6):
    destination = destination.absolute()
    if destination.exists():
        raise ValueError("Choose a new staging directory")
    destination.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix=".partial-mwll-", dir=destination.parent) as temp:
        work = Path(temp)
        manifest = publisher_manifest(work)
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
            rows = sorted(pool.map(member, select(manifest).items()), key=lambda row: row["path"])
        check_revision(root)
        (root / "profile.json").write_text(json.dumps(dict(game="mechwarrior-living-legends", files=rows), sort_keys=True))
        os.replace(root, destination)
    return rows


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path, help="New staging directory, or existing game root for checks")
    checks = parser.add_mutually_exclusive_group()
    checks.add_argument("--check-revision", action="store_true", help="Read a client or server revision without downloading or changing files")
    checks.add_argument("--check-client", action="store_true", help="Download the pinned manifest and compare the installed client without modifying it")
    args = parser.parse_args()
    if args.check_client:
        try:
            with tempfile.TemporaryDirectory() as temp:
                members = select(publisher_manifest(Path(temp)), client=True)
            result = check_client(args.destination, members)
        except (OSError, ValueError) as error:
            parser.error(str(error))
        print(json.dumps(result))
        return
    if args.check_revision:
        try:
            revision = check_revision(args.destination)
        except (OSError, ValueError) as error:
            parser.error(str(error))
        print(json.dumps(dict(version=VERSION, revision=revision)))
        return
    rows = stage(args.destination)
    print(json.dumps(dict(version=VERSION, files=len(rows), bytes=sum(row["bytes"] for row in rows))))


if __name__ == "__main__":
    main()
