"""Run from a trusted game-host checkout on the staging host. No production paths."""
import os
from pathlib import Path
import re
import subprocess
import sys

TOOLS = Path(__file__).resolve().parent
SLUGS = {"operation-harsh-doorstop", "broke-protocol", "mount-and-blade-warband", "wreckfest", "puck"}


def command(stage, slug, slots):
    game = stage / "games" / slug
    if slug not in SLUGS or slots not in ("6", "10") or game.resolve(strict=True) != game:
        raise ValueError("Unknown test target")
    if slug == "puck":
        # Separate bridge namespaces, anonymous outbound Steam and no published ports.
        return ["bash", str(TOOLS / "puck-private-smoke.sh"), str(game), slots]
    launch = ["systemd-run", "--wait", "--pipe", "--collect", "--quiet"]
    for setting in ("User=playbound", "PrivateNetwork=yes", "PrivateTmp=yes", "ProtectSystem=strict",
                    "ProtectHome=yes", "TemporaryFileSystem=/run", "InaccessiblePaths=/etc/playbound-network",
                    "NoNewPrivileges=yes", "MemoryMax=2550M", "CPUQuota=125%", "TasksMax=210",
                    "RuntimeMaxSec=255", f"WorkingDirectory={stage}"):
        launch.extend(["-p", setting])
    launch.extend(["-E", "PLAYBOUND_CATALOG_STAGING=1", "-E", "PB_PAIR_CHECK=1",
                   "-E", f"GAME_HOST_GAMES_DIR={stage}/games"])
    if slug == "mount-and-blade-warband":
        return launch + ["/bin/bash", str(TOOLS / "warband-shutdown-smoke.sh"), str(game), slots]
    if slug == "wreckfest":
        return launch + ["/usr/bin/xvfb-run", "-a", "/bin/bash", str(TOOLS / "wreckfest-private-smoke.sh"), slots]
    return launch + ["/bin/bash", str(TOOLS / "catalog-startup-only.sh"), slug, slots]


def ready(child):
    for line in child.stdout:
        if re.fullmatch(r"READY net:\[\d+\]\n", line):
            return line.strip()
    raise RuntimeError("Did not observe private startup")


def pair(stage, slug):
    if not re.fullmatch(r"/opt/playbound-host/staging/[\w-]+", str(stage)) or stage.resolve(strict=True) != stage:
        raise ValueError("Expected the absolute private staging directory")
    children = []
    try:
        for slots in ("6", "10"):
            children.append(subprocess.Popen(command(stage, slug, slots), cwd=stage, text=True,
                            env={**os.environ, "PB_PAIR_CHECK": "1"}, stdin=subprocess.PIPE, stdout=subprocess.PIPE))
        first, second = children
        if ready(first) == ready(second):
            raise RuntimeError("Shared network namespace")
        for child in children:
            if child.poll() is not None or second.poll() is not None:
                raise RuntimeError("Room disappeared before recheck")
            output, _ = child.communicate("recheck\n", timeout=45)
            if child.returncode or not output.strip():
                raise RuntimeError("Server failed recheck or shutdown")
            print(output.strip(), flush=True)
        print(slug, "separate networks, second room rechecked after first shutdown", flush=True)
    finally:
        for child in children:
            if child.poll() is None:
                child.stdin.close()
                try:
                    child.wait(timeout=20)
                except subprocess.TimeoutExpired:
                    child.terminate()
                    child.wait(timeout=10)


if __name__ == "__main__":
    pair(Path(sys.argv[1]), sys.argv[2])
