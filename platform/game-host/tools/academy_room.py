"""Prepare private OpenJK rooms. No port allocation, enrollment or game execution."""
import os
from pathlib import Path
import re
import secrets
import subprocess
import tempfile

from pending_room_assets import academy_maps, bounded, verify_openjk_engine

ENGINE = ("openjkded.x86_64", "base/jampgamex86_64.so")
PACKS = tuple(f"base/assets{i}.pk3" for i in range(4))
MODES = {"ffa": (0, "ffa"), "team": (6, "ffa"), "duel": (3, "duel"),
         "ctf": (8, "ctf"), "siege": (7, "siege_")}


def private_home(home, label, slots):
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9 _.-]{0,39}", label):
        raise ValueError("Invalid room name")
    bounded(slots, 32)
    if home.parent.resolve() != home.parent or home.exists():
        raise ValueError("Fresh absolute home required")
    home.mkdir(mode=0o700)
    base = home / "base"
    base.mkdir(mode=0o700)
    data = dict(sv_hostname=label, sv_maxclients=slots, sv_pure=1, sv_allowDownload=0,
                g_password=secrets.token_hex(12), rconPassword=secrets.token_hex(16))
    with (base / "private.cfg").open("x") as out:
        os.fchmod(out.fileno(), 0o600)
        for key, value in data.items():
            out.write(f'set {key} "{value}"\n')


def mounts(root, home, *, include_packs):
    if home.resolve() != home or home.stat().st_uid != os.getuid() or home.stat().st_mode & 0o077:
        raise ValueError("Unsafe Academy home")
    args = ["--unshare-all", "--clearenv", "--new-session", "--die-with-parent",
            "--ro-bind", "/usr", "/usr", "--symlink", "usr/lib", "/lib",
            "--symlink", "usr/lib64", "/lib64", "--dev", "/dev", "--proc", "/proc",
            "--tmpfs", "/tmp", "--setenv", "HOME", "/room", "--bind", str(home), "/room"]
    for name in ENGINE + (PACKS if include_packs else ()):
        source = root / name
        if not source.is_file() or source.resolve() != source or home in source.parents:
            raise ValueError("Invalid master path")
        args.extend(["--ro-bind", str(source), "/game/" + name])
    return ["/usr/bin/bwrap", *args, "--chdir", "/game"]


def prepare(root, home, label, slots, mode, level, port):
    if type(port) is not int or not 1024 <= port <= 65535 or mode not in MODES:
        raise ValueError("Invalid local port or game mode")
    number, prefix = MODES[mode]
    if not re.fullmatch("mp/" + prefix + "[a-z0-9_]+", level):
        raise ValueError("Map does not match game mode")
    verify_openjk_engine(root)
    maps = academy_maps(root)
    if "mp/ffa1" not in maps or level not in maps:
        raise ValueError("Missing licensed Academy content or requested map")
    private_home(home, label, slots)
    return [*mounts(root, home, include_packs=True), "/game/" + ENGINE[0],
            "+set", "fs_basepath", "/game", "+set", "fs_homepath", "/room",
            "+set", "dedicated", "1", "+set", "net_port", str(port),
            "+exec", "private.cfg", "+set", "g_gametype", str(number), "+map", level]


def check(root):
    verify_openjk_engine(root)
    with tempfile.TemporaryDirectory() as tmp:
        homes = [Path(tmp).resolve() / name for name in ("Alpha", "Bravo")]
        for home in homes:
            private_home(home, home.name, 8)
            subprocess.run([*mounts(root, home, include_packs=False), "/usr/bin/sh", "-ec",
                            "test -x openjkded.x86_64; test ! -w openjkded.x86_64; "
                            "test ! -w base/jampgamex86_64.so; test ! -e openjk.tar.gz; "
                            "test ! -e /room/probe; echo checked >/room/probe; "
                            "test -s /room/base/private.cfg; "
                            "for file in ./openjkded.x86_64 ./base/jampgamex86_64.so; do "
                            "/lib64/ld-linux-x86-64.so.2 --list $file >/dev/null; done"], check=True, timeout=15)
        a, b = [(home / "base/private.cfg").read_text().splitlines() for home in homes]
        if a[-1] == b[-1] or a[-2] == b[-2]:
            raise ValueError("Duplicate room credential")
    print("Two private homes, credentials, read-only engine mounts and dependencies verified")


if __name__ == "__main__":
    import sys
    check(Path(sys.argv[1]).resolve())
