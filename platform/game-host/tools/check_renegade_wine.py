"""Offline Renegade X room prerequisite check. Never run game executables."""
from pathlib import Path
import argparse
import os
import subprocess
import tempfile

from pending_room_assets import check_renegade, private_overlay, renegade_mounts, renegade_plan, verify

MONO = "wine-mono-8.1.0-x86.msi"
MONO_HASH = "0ed3ec533aef79b2f312155931cf7b1080009ac0c5b4c2bcfeb678ac948e0810"

# Only Wine's own tools and the pinned MSI are executed. Keep the game off
# the Windows search path and start from a clean private working directory.
SCRIPT = r"""
umask 077
mkdir -p /tmp/.X11-unix /tmp/home
cd /tmp/home
xvfb-run --server-num=81 --server-args="-screen 0 800x600x24 -nolisten tcp" /usr/bin/sh -ec '
    xdpyinfo >/dev/null
    if XAUTHORITY=/dev/null xdpyinfo >/dev/null 2>&1; then exit 15; fi
    if [ "$MODE" = init ]; then
        WINEDLLOVERRIDES="mscoree,mshtml=" wineboot -i
        wine msiexec /i "Z:\\mono.msi" /qn
        wine reg add "HKCU\\Software\\PlayBound" /v Room /d "$ROOM" /f
    fi
    wine reg query "HKCU\\Software\\PlayBound" /v Room | grep -F "$ROOM"
    test -s /prefix/drive_c/windows/mono/mono-2.0/lib/mono/4.5/mscorlib.dll
    test ! -w /game/Binaries/Win64/UDK.exe
    test -s /game/UDKGame/CookedPC/Maps/RenX/CNC-Canyon.udk
    grep -F "ServerName=$ROOM" /game/UDKGame/Config/DefaultGame.ini
    echo "$MODE" >>/game/UDKGame/Logs/room-check
    wineserver -w
'
"""


def command(master, room, prefix, mono, label, mode):
    if prefix.resolve() != prefix or prefix.stat().st_mode & 0o077 or prefix.stat().st_uid != os.getuid():
        raise ValueError("Require an operator-only Wine prefix")
    options = ["--unshare-all", "--die-with-parent", "--new-session", "--clearenv",
               "--proc", "/proc", "--dev", "/dev", "--tmpfs", "/tmp",
               "--symlink", "usr/bin", "/bin", "--symlink", "usr/lib", "/lib",
               "--symlink", "usr/lib64", "/lib64", "--symlink", "usr/lib32", "/lib32"]
    for source in ("/usr", "/etc/alternatives", "/etc/fonts", "/etc/ld.so.cache"):
        options.extend(["--ro-bind", source, source])
    for k, v in dict(PATH="/usr/bin:/bin", HOME="/tmp/home", LANG="C.UTF-8", WINEARCH="win64",
                     WINEPREFIX="/prefix", WINEDEBUG="-all", WINEDLLOVERRIDES="mshtml=",
                     ROOM=label, MODE=mode).items():
        options.extend(["--setenv", k, v])
    return ["/usr/bin/bwrap", *options, "--ro-bind", str(mono), "/mono.msi",
            "--bind", str(prefix), "/prefix", *renegade_mounts(master, room),
            "--chdir", "/tmp", "/usr/bin/sh", "-ec", SCRIPT]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", type=Path)
    parser.add_argument("--portable", type=Path)
    args = parser.parse_args()
    if os.geteuid() == 0:
        parser.error("Run under an unprivileged staging identity")
    root = args.root.resolve()
    mono = root / MONO
    verify(mono, MONO_HASH)
    portable = args.portable.resolve() if args.portable else None
    master = portable or root / "server"
    assets = check_renegade(root, portable)
    with tempfile.TemporaryDirectory() as temp:
        base = Path(temp).resolve()
        for mode, name in (("init", "RoomAlpha"), ("init", "RoomBravo"), ("resume", "RoomAlpha")):
            room, prefix = base / name, base / (name + "-wine")
            if mode == "init":
                prefix.mkdir(mode=0o700)
                _, changes = renegade_plan(assets, "CNC-Canyon", 8, name)
                private_overlay(assets, changes, room)
            subprocess.run(command(master, room, prefix, mono, name, mode),
                           check=True, timeout=120, stdin=subprocess.DEVNULL)
        for name, expected in (("RoomAlpha", ["init", "resume"]), ("RoomBravo", ["init"])):
            if (base / name / "UDKGame/Logs/room-check").read_text().splitlines() != expected:
                raise ValueError("Room log mismatch")
    print("Offline Wine, Mono, display and room persistence checks passed")


if __name__ == "__main__":
    main()
