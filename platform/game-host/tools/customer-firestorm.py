#!/usr/bin/python3 -I
"""Firestorm (Totem Arts) dedicated room under Wine.

Rentals run start() inside the managed customer's private mounts. Party rooms
run this file directly as the hosting user, with one private directory per room.
The shared server files stay read-only: a room owns only its configuration,
logs, statistics, shader scratch and Wine prefix.
"""
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import struct
import subprocess
import sys
import time

FIRST_PORT, LAST_PORT, STRIDE, MAX_PLAYERS = 28520, 28547, 3, 16
MAPS = ("CQ-Rift", "CQ-Fissure", "CQ-Pharaoh", "CQ-Phoenix", "CQ-ScrinSite",
        "CQ-Snofall", "CQ-StormPoint", "CQ-Wasteland", "CQ-FiringRange")
MONO = "wine-mono-8.1.0-x86.msi"
CONFIG = "UDKGame/Config/"
# Plugins that read the game's own memory as they load. Wine does that through
# ptrace, which the rental syscall filter refuses, and the engine then crashes.
# A room needs neither: one is Discord presence, the other carries the remote
# console and outbound console that settings() already turns off.
RENTAL_DISABLED = ("discord", "rx_tcplink")
PRIVATE = ("Config", "Logs", "Stats", "Cloud")


def check(port, config):
    if type(port) is not int or not FIRST_PORT <= port <= LAST_PORT or (port - FIRST_PORT) % STRIDE:
        raise ValueError("Invalid Firestorm port")
    if not isinstance(config, dict) or set(config) != {"name", "map", "maxPlayers"}:
        raise ValueError("Unexpected Firestorm settings")
    if not isinstance(config["name"], str) or not re.fullmatch(r"[A-Za-z0-9 ._-]{1,30}", config["name"]):
        raise ValueError("Invalid room name")
    if config["map"] not in MAPS:
        raise ValueError("Unknown map")
    if type(config["maxPlayers"]) is not int or not 2 <= config["maxPlayers"] <= MAX_PLAYERS:
        raise ValueError("Invalid slots")


def edit(data, values):
    """Replace each key exactly once, so a changed release fails instead of starting misconfigured."""
    for key, value in values.items():
        data, count = re.subn(rb"(?im)^" + re.escape(key).encode() + rb"=[^\r\n]*",
                              lambda _: (key + "=" + value).encode(), data)
        if count != 1:
            raise ValueError("Unexpected INI layout: " + key)
    return data


def settings(root, port, config):
    """The INI files that differ from the shipped server."""
    check(port, config)
    changes = {}
    for file, values in {
        CONFIG + "DefaultGame.ini": {"MaxPlayers": str(config["maxPlayers"]), "MaxSpectators": "0", "ServerName": config["name"]},
        CONFIG + "DefaultRenegadeX.ini": {"bEnableRcon": "False", "bLogRcon": "False", "bListed": "false"},
        CONFIG + "DefaultEngine.ini": {"QueryPort": str(port + 2)},
        # A profiling listener on fixed port 13000, which two rooms cannot share.
        "Engine/Config/BaseEngine.ini": {"StatsNotifyProvider_UDP": "false"},
    }.items():
        changes[file] = edit((root / file).read_bytes(), values)
    # The shipped server reports to the studio's own console bot.
    file = CONFIG + "DefaultRenegadeX.ini"
    changes[file], count = re.subn(rb"(?im)^(\[RenX_Game\.Rx_Rcon_Out\]\r?\n)Address=[^\r\n]*\r?\nPort=[0-9]+",
                                   rb"\1Address=\r\nPort=0", changes[file])
    if count != 1:
        raise ValueError("Unexpected outbound console layout")
    file = CONFIG + "DefaultEngine.ini"
    if changes[file].count(b"[URL]") != 1 or re.search(rb"(?im)^(?:Peer)?Port=", changes[file]):
        raise ValueError("Unexpected URL port overrides")
    changes[file] = changes[file].replace(b"[URL]", f"[URL]\r\nPort={port}\r\nPeerPort={port + 1}".encode())
    return changes


def prepare(root, work, port, config):
    changes = settings(root, port, config)
    if "UDKGame/CookedPCServer/" + config["map"] + ".upk" not in {
            p.relative_to(root).as_posix() for p in (root / "UDKGame/CookedPCServer").iterdir()}:
        raise ValueError("Missing map")
    game = work / "game"
    for folder in ("Engine", "UDKGame"):
        (game / folder).mkdir(parents=True, mode=0o700)
    (game / "Binaries").symlink_to(root / "Binaries")
    for folder, private in (("Engine", ("Config", "Shaders")), ("UDKGame", PRIVATE)):
        for entry in (root / folder).iterdir():
            if entry.name not in private:
                (game / folder / entry.name).symlink_to(entry)
        for name in private:
            source, target = root / folder / name, game / folder / name
            target.mkdir(mode=0o700)
            for file in source.rglob("*") if source.is_dir() else ():
                if file.is_file():
                    copy = target / file.relative_to(source)
                    copy.parent.mkdir(parents=True, exist_ok=True)
                    copy.write_bytes(file.read_bytes())
    for name, data in changes.items():
        (game / name).write_bytes(data)
    return game, ["/usr/bin/wine", "Binaries/Win64/UDK.exe", "server",
                  f"{config['map']}?maxplayers={config['maxPlayers']}", f"-port={port}", "-seekfreeloadingserver",
                  "-unattended", "-nullrhi", "-nosound", "-nosplash", "-log", "-forcelogflush"]


def display(home, env):
    """A private X server; the engine opens a hidden window even when dedicated."""
    cookie = home / "xauth"
    fields = (b"", env["DISPLAY"][1:].encode(), b"MIT-MAGIC-COOKIE-1", secrets.token_bytes(16))
    cookie.touch(mode=0o600)
    cookie.write_bytes(struct.pack(">H", 65535) + b"".join(struct.pack(">H", len(v)) + v for v in fields))
    env["XAUTHORITY"] = str(cookie)
    server = subprocess.Popen(["/usr/bin/Xvfb", env["DISPLAY"], "-auth", str(cookie), "-nolisten", "tcp",
                               "-screen", "0", "800x600x24"], env=env, stdin=subprocess.DEVNULL)
    socket = Path("/tmp/.X11-unix/X" + env["DISPLAY"][1:])
    for _ in range(80):
        if server.poll() is not None:
            raise ValueError("Room display stopped")
        if socket.is_socket():
            return
        time.sleep(.1)
    raise ValueError("Room display unavailable")


def launch(root, work, port, config, screen, keep_prefix=False):
    game, args = prepare(root, work, port, config)
    home = work.parent / "home" if keep_prefix else work / "home"
    home.mkdir(mode=0o700, exist_ok=keep_prefix)
    ready = home / "prefix-ready"
    env = dict(PATH="/usr/bin:/bin", HOME=str(home), WINEPREFIX=str(home / "wine"), WINEARCH="win64",
               LANG="C.UTF-8", WINEDEBUG="-all", WINEDLLOVERRIDES="mshtml=", DISPLAY=f":{screen}")
    display(home, env)
    if ready.exists():
        return game, args, env
    shutil.rmtree(home / "wine", ignore_errors=True)
    # Installing locks the package file, which the read-only server files do not allow.
    package = home / MONO
    shutil.copyfile(root / "redist" / MONO, package)
    for argv, overrides in ((["wineboot", "-i"], "mscoree,mshtml="),
                            (["wine", "msiexec", "/i", "Z:" + str(package), "/qn"], "mshtml=")):
        subprocess.run(argv, env={**env, "WINEDLLOVERRIDES": overrides}, cwd=home, stdin=subprocess.DEVNULL,
                       check=True, timeout=120)
    package.unlink()
    ready.touch()
    return game, args, env


def start(root, work, port, config):
    """Rental entry point, called by the managed-room bootstrap."""
    uid = os.getuid()
    if not 40000 <= uid <= 40255:
        raise ValueError("Private customer identity required")
    (work / ".X11-unix").mkdir(mode=0o700, exist_ok=True)
    game, args, env = launch(root, work, port, config, uid - 39000)
    env["WINEDLLOVERRIDES"] += "".join(f";{name}=" for name in RENTAL_DISABLED)
    return game, args, env


def keep_sockets(env):
    """Run wineserver as a child of the room.

    It holds every socket a Wine program opens. Left alone it detaches from the
    room, and the port supervisor then refuses to open a port it cannot trace.
    """
    subprocess.run(["wineserver", "-w"], env=env, stdin=subprocess.DEVNULL, check=True, timeout=60)
    server = subprocess.Popen(["wineserver", "-f"], env=env, stdin=subprocess.DEVNULL)
    # It listens in a private folder that it makes its working directory.
    socket = Path(f"/proc/{server.pid}/cwd/socket")
    for _ in range(80):
        if server.poll() is not None:
            raise ValueError("Room Wine server stopped")
        if socket.is_socket():
            return
        time.sleep(.1)
    raise ValueError("Room Wine server unavailable")


def party(root, work, port, config):
    """Party entry point. The game folder is rebuilt on every start.

    The folder belongs to a leased port, not a party, so its Wine prefix is kept:
    it takes half a minute and 1.6 GB to create and holds no room settings.
    """
    root, work = Path(root), Path(work)
    if os.getuid() == 0 or not root.is_absolute() or not work.is_absolute() or work.name != "runtime":
        raise ValueError("Private room directory required")
    if work.is_symlink() or work.parent.resolve() != work.parent:
        raise ValueError("Room directory requires review")
    shutil.rmtree(work, ignore_errors=True)
    work.mkdir(mode=0o700)
    # Rentals use displays 1000 to 1255, so party displays sit above them.
    game, args, env = launch(root, work, port, config, 2000 + port - FIRST_PORT, keep_prefix=True)
    keep_sockets(env)
    return game, args, env


if __name__ == "__main__":
    folder, command, environment = party(sys.argv[1], sys.argv[2], int(sys.argv[3]), json.loads(sys.argv[4]))
    os.chdir(folder)
    os.execve(command[0], command, environment)
