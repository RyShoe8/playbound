#!/usr/bin/python3 -I
"""MechWarrior: Living Legends dedicated room under Wine.

Runs as the hosting user with one private folder per leased port. The shared
server files stay read-only: a room owns only its configuration, logs and Wine
prefix. The game's web and remote consoles stay off. They listen on every
address, and its manual warns that the web console can hang the server.
"""
import ctypes
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import signal
import struct
import subprocess
import sys
import time

FIRST_PORT, LAST_PORT, MAX_PLAYERS = 28560, 28569, 32
# A map loads only with rules it was built for, and its prefix names them.
RULES = {"TC": "TerrainControl", "TSA": "TeamSolarisArena", "SA": "SolarisArena"}
MAP = re.compile(r"(TC|TSA|SA)_[A-Za-z]{2,24}")
ENGINE = "Bin64/CrysisWarsDedicatedServer.exe"


def level(name):
    return "Multiplayer/" + name.split("_")[0] + "/" + name


def check(port, config):
    if type(port) is not int or not FIRST_PORT <= port <= LAST_PORT:
        raise ValueError("Invalid room port")
    if not isinstance(config, dict) or set(config) != {"name", "map", "maxPlayers"}:
        raise ValueError("Unexpected room settings")
    if not isinstance(config["name"], str) or not re.fullmatch(r"[A-Za-z0-9 ._-]{1,30}", config["name"]):
        raise ValueError("Invalid room name")
    if not isinstance(config["map"], str) or not MAP.fullmatch(config["map"]):
        raise ValueError("Unknown map")
    if type(config["maxPlayers"]) is not int or not 2 <= config["maxPlayers"] <= MAX_PLAYERS:
        raise ValueError("Invalid slots")


def settings(port, config):
    check(port, config)
    rules = RULES[config["map"].split("_")[0]]
    return {
        "server.cfg": "\r\n".join((
            f'sv_servername="{config["name"]}"', f"sv_port={port}", f"sv_maxplayers={config['maxPlayers']}",
            'sv_levelrotation="levelrotation.xml"', "sv_ranked=0", "g_minteamlimit=1",
            # Loads the first map. Without it, or before the lines above, no port opens.
            "g_nextlevel", "")),
        "levelrotation.xml": f'<levelRotation randomize="0">\r\n<level name="{level(config["map"])}" gameRules="{rules}"/>\r\n</levelRotation>\r\n',
    }


def prepare(root, work, port, config):
    files = settings(port, config)
    if not (root / ENGINE).is_file() or not (root / "Mods/MWLL/Game/Levels" / level(config["map"])).is_dir():
        raise ValueError("Missing server files or map")
    for name, text in files.items():
        (work / name).write_text(text, encoding="ascii", newline="")
    return root / "Bin64", ["/usr/bin/wine", "CrysisWarsDedicatedServer.exe", "-mod", "MWLL",
                            "-root", "Z:" + str(work).replace("/", "\\"), "+exec", "server.cfg"]


def helper(args, env, end):
    """A process that ends with the room, even when the engine quits by itself."""
    libc = ctypes.CDLL(None)
    # This script becomes the engine's launcher, so that is the parent to follow.
    return subprocess.Popen(args, env=env, stdin=subprocess.DEVNULL, preexec_fn=lambda: libc.prctl(1, end))


def private_logs(home, work):
    """Keep the engine's profile and logs with the room, not in the kept prefix where they pile up."""
    # Wine also makes a Documents folder for the shared Public user, which the engine ignores.
    documents = next((d for d in (home / "wine/drive_c/users").glob("*/Documents") if d.parent.name != "Public"), None)
    if documents is None:
        raise ValueError("Unexpected Wine profile")
    games = documents / "My Games"
    if games.is_symlink():
        games.unlink()
    elif games.exists():
        shutil.rmtree(games)
    (work / "games").mkdir(mode=0o700)
    games.symlink_to(work / "games")


def display(home, env):
    """A private X server. Without one, the engine's status console has no size and it quits."""
    cookie = home / "xauth"
    fields = (b"", env["DISPLAY"][1:].encode(), b"MIT-MAGIC-COOKIE-1", secrets.token_bytes(16))
    cookie.touch(mode=0o600)
    cookie.write_bytes(struct.pack(">H", 65535) + b"".join(struct.pack(">H", len(v)) + v for v in fields))
    env["XAUTHORITY"] = str(cookie)
    server = helper(["/usr/bin/Xvfb", env["DISPLAY"], "-auth", str(cookie), "-nolisten", "tcp",
                     "-screen", "0", "800x600x24"], env, signal.SIGTERM)
    socket = Path("/tmp/.X11-unix/X" + env["DISPLAY"][1:])
    for _ in range(300):
        if server.poll() is not None:
            raise ValueError("Room display stopped")
        if socket.is_socket():
            return
        time.sleep(.1)
    raise ValueError("Room display unavailable")


def keep_sockets(env):
    """Run wineserver as a child of the room, so its port can be traced to the room."""
    subprocess.run(["wineserver", "-w"], env=env, stdin=subprocess.DEVNULL, check=True, timeout=60)
    # On SIGINT it closes every Wine program of this room.
    server = helper(["wineserver", "-f"], env, signal.SIGINT)
    socket = Path(f"/proc/{server.pid}/cwd/socket")
    for _ in range(80):
        if server.poll() is not None:
            raise ValueError("Room Wine server stopped")
        if socket.is_socket():
            return
        time.sleep(.1)
    raise ValueError("Room Wine server unavailable")


def start(root, work, port, config):
    root, work = Path(root), Path(work)
    if os.getuid() == 0 or not root.is_absolute() or not work.is_absolute() or work.name != "runtime":
        raise ValueError("Private room directory required")
    if work.is_symlink() or work.parent.resolve() != work.parent:
        raise ValueError("Room directory requires review")
    # Configuration and logs are rebuilt on every start. The Wine prefix holds
    # no room settings, so the next room on this port reuses it.
    shutil.rmtree(work, ignore_errors=True)
    work.mkdir(mode=0o700)
    folder, args = prepare(root, work, port, config)
    home = work.parent / "home"
    home.mkdir(mode=0o700, exist_ok=True)
    env = dict(PATH="/usr/bin:/bin", HOME=str(home), WINEPREFIX=str(home / "wine"), WINEARCH="win64",
               LANG="C.UTF-8", WINEDEBUG="-all", WINEDLLOVERRIDES="mscoree,mshtml=",
               # Firestorm parties use displays from 2000.
               DISPLAY=f":{2100 + port - FIRST_PORT}")
    display(home, env)
    ready = home / "prefix-ready"
    if not ready.exists():
        shutil.rmtree(home / "wine", ignore_errors=True)
        subprocess.run(["wineboot", "-i"], env=env, cwd=home, stdin=subprocess.DEVNULL, check=True, timeout=120)
        ready.touch()
    private_logs(home, work)
    keep_sockets(env)
    return folder, args, env


if __name__ == "__main__":
    folder, command, environment = start(sys.argv[1], sys.argv[2], int(sys.argv[3]), json.loads(sys.argv[4]))
    os.chdir(folder)
    os.execve(command[0], command, environment)
