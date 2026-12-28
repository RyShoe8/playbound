#!/usr/bin/env python3
"""Makes the small 0 A.D. 0.28.0 server package that campaign matches use.

    python3 -I campaign0adPackage.py <extracted AppImage folder> <new folder>

The release is 3.6 GB, nearly all of it pictures, sounds and models. A match
without a window needs only the rules, scripts and our three maps. The result is
the same bytes every time, so campaignDuels.js can check it against one hash.

Extract https://releases.wildfiregames.com/0ad-0.28.0-x86_64.AppImage first, with
its own --appimage-extract option.
"""
import os
import shutil
import sys
import zipfile

MAPS = ("arabian_oases_2p", "gallic_highlands_2p", "punjab_2p")
# Pictures, sounds, models and translations. The host never draws or plays any.
SKIP = (".dds", ".ogg", ".pmd", ".psa", ".png", ".po", ".pot", ".otf", ".ttf", ".spv")


def keep(name):
    top = name.split("/")[0]
    if name.endswith("/") or name.endswith(SKIP) or top in ("shaders", "audio", "l10n"):
        return False
    folder, _, file = name.rpartition("/")
    if folder in ("maps/scenarios", "maps/skirmishes", "maps/tutorials"):
        return file.split(".")[0] in MAPS
    return True


def trim(source, target):
    with zipfile.ZipFile(source) as full, zipfile.ZipFile(target, "w", zipfile.ZIP_STORED) as small:
        for name in sorted(n for n in full.namelist() if keep(n)):
            entry = zipfile.ZipInfo(name, (2026, 1, 1, 0, 0, 0))
            entry.external_attr = 0o644 << 16
            small.writestr(entry, full.read(name))


def main():
    source, target = (os.path.abspath(p) for p in sys.argv[1:3])
    usr = os.path.join(source, "usr")
    os.makedirs(target)
    os.makedirs(os.path.join(target, "bin"))
    shutil.copyfile(os.path.join(usr, "bin/pyrogenesis"), os.path.join(target, "bin/pyrogenesis"))
    shutil.copytree(os.path.join(usr, "lib"), os.path.join(target, "lib"))
    # The game makes data/l10n when it is missing, and stops if it can't. Agents
    # can't write here, so the empty folder has to come with the package.
    for folder in ("config", "l10n", "mods/mod", "mods/public"):
        os.makedirs(os.path.join(target, "data", folder))
    shutil.copyfile(os.path.join(usr, "data/config/default.cfg"), os.path.join(target, "data/config/default.cfg"))
    shutil.copyfile(os.path.join(usr, "data/mods/public/mod.json"), os.path.join(target, "data/mods/public/mod.json"))
    for mod in ("mod", "public"):
        trim(os.path.join(usr, "data/mods", mod, mod + ".zip"), os.path.join(target, "data/mods", mod, mod + ".zip"))
    for folder, _, files in os.walk(target):
        os.chmod(folder, 0o755)
        for file in files:
            os.chmod(os.path.join(folder, file), 0o755 if folder.endswith("/bin") else 0o644)


main()
