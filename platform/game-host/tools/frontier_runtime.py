"""Private Erupe runtime assembly. No listener, game execution or enrollment."""
import json
import os
from pathlib import Path
import subprocess
import tempfile
import zipfile

from pending_room_assets import check_erupe, frontier_config


def sandbox():
    return ["/usr/bin/bwrap", "--die-with-parent", "--new-session", "--unshare-all",
            "--clearenv", "--setenv", "PATH", "/usr/bin:/bin", "--setenv", "LANG", "C.UTF-8",
            "--ro-bind", "/usr", "/usr", "--symlink", "usr/bin", "/bin",
            "--symlink", "usr/lib", "/lib", "--symlink", "usr/lib64", "/lib64",
            "--dev", "/dev", "--proc", "/proc", "--tmpfs", "/tmp"]


def assemble(source, master):
    """Install the pinned release once into a fresh, trusted operator directory."""
    ref = check_erupe(source)
    if master.parent.resolve() != master.parent:
        raise ValueError("Absolute master path required")
    with tempfile.TemporaryDirectory(dir=master.parent) as tmp:
        dest = Path(tmp)
        subprocess.run([*sandbox(), "--ro-bind", str(source / "quests.7z"), "/quests.7z",
                        "--bind", str(dest), "/stage", "--chdir", "/stage",
                        "/usr/bin/7z", "x", "-y", "/quests.7z"], check=True,
                       timeout=180, stdout=subprocess.DEVNULL)
        if list(dest.iterdir()) != [dest / "bin"] or (dest / "bin").is_symlink():
            raise ValueError("Unexpected quest root")
        counts = {}
        for directory, folders, files in os.walk(dest / "bin"):
            path = Path(directory)
            if path.is_symlink() or any((path / d).is_symlink() for d in folders):
                raise ValueError("Unexpected quest link")
            for name in files:
                item = path / name
                if item.is_symlink() or not item.is_file() or item.stat().st_nlink != 1:
                    raise ValueError("Invalid quest asset")
                if name == ".gitkeep":
                    continue
                kind = item.relative_to(dest / "bin").parts[0]
                if item.suffix != ".bin" or kind not in {"quests", "scenarios", "events", "rengoku_data.bin"}:
                    raise ValueError("Unexpected quest content")
                counts[kind] = counts.get(kind, 0) + 1
        if len(counts) != 4 or sum(counts.values()) != 200712:
            raise ValueError("Incomplete quest package")
        binary = dest / "erupe-ce"
        with zipfile.ZipFile(source / "erupe-Linux-amd64.zip") as z:
            binary.write_bytes(z.read("erupe-ce"))
        binary.chmod(0o500)
        # Publish only after all checks. Never replace an existing master.
        if master.exists() or master.is_symlink():
            raise FileExistsError(master)
        dest.rename(master)
    return ref, counts


def private_room(master, room, config):
    """A namespace-local server, requiring a private loopback database."""
    if room.parent.resolve() != room.parent or master.resolve() != master or master in room.parents:
        raise ValueError("Unsafe room path")
    room.mkdir(mode=0o700)
    (room / "save-backups").mkdir(mode=0o700)
    with (room / "config.json").open("x") as f:
        os.fchmod(f.fileno(), 0o600)
        json.dump(config, f)
    return [*sandbox(), "--bind", str(room), "/room",
            "--ro-bind", str(master / "erupe-ce"), "/room/erupe-ce",
            "--ro-bind", str(master / "bin"), "/room/bin",
            "--ro-bind", str(room / "config.json"), "/room/config.json",
            "--setenv", "HOME", "/room", "--chdir", "/room"]


def check(source):
    if not os.getuid():
        raise ValueError("Use an unprivileged staging identity")
    with tempfile.TemporaryDirectory() as tmp:
        base = Path(tmp).resolve()
        master = base / "master"
        ref, counts = assemble(source, master)
        for ident in ("a", "b"):
            room = base / ident
            config = frontier_config(ref, ident*24, 8)
            args = private_room(master, room, config)
            subprocess.run([*args, "/usr/bin/sh", "-ec",
                            "test -x erupe-ce; test ! -w erupe-ce; test ! -w config.json; "
                            "test -r bin/quests; test ! -w bin/quests; "
                            "test ! -e save-backups/probe; echo checked > save-backups/probe"],
                           timeout=10, check=True)
            if (room / "save-backups/probe").read_text().strip() != "checked":
                raise ValueError("Private save directory unavailable")
        print("Verified two private room mounts", counts, flush=True)


if __name__ == "__main__":
    import sys
    check(Path(sys.argv[1]).resolve())
