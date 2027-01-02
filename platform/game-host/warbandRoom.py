#!/usr/bin/python3 -I
"""Mount & Blade: Warband dedicated party room under Wine.

Runs as the hosting user with one private folder per leased port. The server
writes beside its program, so a room runs a private copy of the shared files
and keeps only its Wine prefix for the next room on the port.
"""
import json
import os
from pathlib import Path
import re
import runpy
import secrets
import shutil
import subprocess
import sys

FIRST_PORT, LAST_PORT, MAX_PLAYERS = 29320, 29338, 32
ENGINE = "mb_warband_dedicated.exe"
CONFIG = "playbound.txt"
# The display and Wine server handling is the same as MechWarrior's.
wine = runpy.run_path(str(Path(__file__).resolve().with_name("mwllRoom.py")))


def check(port, config):
    if type(port) is not int or not FIRST_PORT <= port <= LAST_PORT or port % 2:
        raise ValueError("Invalid room port")
    if not isinstance(config, dict) or set(config) != {"name", "maxPlayers"}:
        raise ValueError("Unexpected room settings")
    if not isinstance(config["name"], str) or not re.fullmatch(r"[A-Za-z0-9 ._-]{1,30}", config["name"]):
        raise ValueError("Invalid room name")
    if type(config["maxPlayers"]) is not int or not 2 <= config["maxPlayers"] <= MAX_PLAYERS:
        raise ValueError("Invalid slots")


def settings(sample, port, config):
    """TaleWorlds' own deathmatch file with this room's values. Everything must precede the start command."""
    check(port, config)
    values = {
        "set_server_name": config["name"].replace(" ", "_"),
        "set_port": port,
        "set_steam_port": port + 1,
        "set_max_players": f"{config['maxPlayers']} {config['maxPlayers']}",
        "set_add_to_game_servers_list": 0,
        # Warband also sells outside Steam, and those copies cannot join a VAC server.
        "set_enable_valve_anti_cheat": 0,
        "set_num_bots_voteable": 0,
        "set_pass_admin": secrets.token_hex(12),
    }
    lines = [line for line in sample.splitlines()
             if line.split(" ")[0].strip() not in {*values, "set_bot_count", "set_pass", "set_pass_private"}]
    start = [i for i, line in enumerate(lines) if line.strip() == "start"]
    if len(start) != 1:
        raise ValueError("Unexpected sample configuration")
    added = [f"{key} {value}" for key, value in values.items()] + ["set_bot_count 1 0", "set_bot_count 2 0"]
    return "\r\n".join(lines[:start[0]] + added + lines[start[0]:]) + "\r\n"


def start(root, work, port, config):
    root, work = Path(root), Path(work)
    if os.getuid() == 0 or not root.is_absolute() or not work.is_absolute() or work.name != "runtime":
        raise ValueError("Private room directory required")
    if work.is_symlink() or work.parent.resolve() != work.parent:
        raise ValueError("Room directory requires review")
    check(port, config)
    if not (root / ENGINE).is_file() or not (root / "Modules/Native/module.ini").is_file():
        raise ValueError("Missing server files")
    shutil.rmtree(work, ignore_errors=True)
    # The archive carries old logs from its makers.
    shutil.copytree(root, work, ignore=shutil.ignore_patterns("Logs", "rgl_log.txt"))
    work.chmod(0o700)
    (work / "Logs").mkdir(mode=0o700)
    sample = (root / "Sample_Deathmatch.txt").read_text(encoding="latin-1")
    (work / CONFIG).touch(mode=0o600)
    (work / CONFIG).write_text(settings(sample, port, config), encoding="latin-1", newline="")
    home = work.parent / "home"
    home.mkdir(mode=0o700, exist_ok=True)
    env = dict(PATH="/usr/bin:/bin", HOME=str(home), WINEPREFIX=str(home / "wine"), WINEARCH="win32",
               LANG="C.UTF-8", WINEDEBUG="-all", WINEDLLOVERRIDES="mscoree,mshtml=",
               # Firestorm parties use displays from 2000 and MechWarrior from 2100.
               DISPLAY=f":{2200 + (port - FIRST_PORT) // 2}")
    wine["display"](home, env)
    ready = home / "prefix-ready"
    if not ready.exists():
        shutil.rmtree(home / "wine", ignore_errors=True)
        subprocess.run(["wineboot", "-i"], env=env, cwd=home, stdin=subprocess.DEVNULL, check=True, timeout=120)
        ready.touch()
    wine["keep_sockets"](env)
    return work, ["/usr/bin/wine", ENGINE, "-r", CONFIG, "-m", "Native"], env


if __name__ == "__main__":
    folder, command, environment = start(sys.argv[1], sys.argv[2], int(sys.argv[3]), json.loads(sys.argv[4]))
    os.chdir(folder)
    os.execve(command[0], command, environment)
