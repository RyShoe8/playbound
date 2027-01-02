#!/usr/bin/env python3
"""Makes the small OpenTTD 16.0 server package that campaign matches use.

    python3 -I campaignTtdPackage.py <release .tar.xz> <OpenGFX 8.0 .zip> <new folder>

The result is the same bytes every time, so campaignDuels.js can check it
against one hash. Download both files from https://cdn.openttd.org first.
"""
import hashlib
import io
import os
import sys
import tarfile
import zipfile

GAME = "a9d5e76a4fd202b1674640cba185dc42cb4032865e8c21da5d1ec931bc629edb"
ART = "43a0c1dabf39cb865394f3a6cc36d4da5c10ecfaaf55652043104806810903be"
KEEP = ("openttd", "lib", "lang", "baseset", "game", "ai", "scripts", "COPYING.md")


def read(name, sha256):
    with open(name, "rb") as file:
        data = file.read()
    if hashlib.sha256(data).hexdigest() != sha256:
        sys.exit(name + " is not the reviewed file")
    return io.BytesIO(data)


def write(target, relative, data, mode):
    path = os.path.join(target, *relative)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "xb") as file:
        file.write(data)
    os.chmod(path, mode)


def main():
    game, art, target = sys.argv[1:4]
    release, pictures = read(game, GAME), read(art, ART)
    os.makedirs(target)
    with tarfile.open(fileobj=release, mode="r:xz") as tar:
        for entry in tar:
            parts = entry.name.split("/")[1:]
            if not parts or parts[0] not in KEEP or entry.isdir():
                continue
            if ".." in parts or not (entry.isfile() or entry.issym()):
                sys.exit("Unexpected file " + entry.name)
            # A linked library becomes a plain copy. Agents refuse links here.
            write(target, parts, tar.extractfile(entry).read(), 0o755 if parts == ["openttd"] else 0o644)
    with zipfile.ZipFile(pictures) as archive:
        write(target, ("baseset", "opengfx-8.0.tar"), archive.read("opengfx-8.0.tar"), 0o644)
    for folder, _, _ in os.walk(target):
        os.chmod(folder, 0o755)


main()
