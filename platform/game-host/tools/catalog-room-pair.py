"""Private Linux staging only. Never starts a public service or records a live result."""
import json
import os
from pathlib import Path
import re
import selectors
import shutil
import subprocess
import sys
import time
from contextlib import ExitStack

# One independent operator-owned install per game is required. Licensing,
# payment and account-gated games must not be enrolled by this check.
GAMES = {
    "cs2d", "cube-2-sauerbraten", "dr-robotniks-ring-racers", "dystopia",
    "nazi-zombies-portable", "neverwinter-nights-enhanced-edition",
    "pirates-vikings-and-knights-ii", "pre-fortress-2", "soldat", "srb2",
    "sven-co-op", "unreal-tournament-2004", "urban-terror", "zombie-panic-source",
}


def require(value, reason):
    if not value:
        raise RuntimeError(reason)


def private_copy(source, slug, slots):
    require(os.getuid() != 0 and os.environ.get("PLAYBOUND_CATALOG_STAGING") == "1",
            "Run as the private staging user")
    require(set(os.listdir("/sys/class/net")) == {"lo"}, "Loopback only")
    # PrivateTmp is new for each transient unit. Refuse to reuse an old tree.
    root = Path("/tmp/pb-trial")
    root.mkdir(mode=0o700)
    subprocess.run(["/usr/bin/cp", "-a", "--reflink=auto", "--no-preserve=ownership",
                    "--", str(source), str(root / slug)], check=True)
    os.environ.update(GAME_HOST_GAMES_DIR=str(root), HOME=str(root))
    os.execv("/usr/bin/node", ["node", "tools/catalog-startup-smoke.mjs", slug, str(slots), "--pair"])


def receive(proc, delay=90):
    with selectors.DefaultSelector() as selector:
        selector.register(proc.stdout, selectors.EVENT_READ)
        require(selector.select(delay), "Timed out waiting for a room")
    line = proc.stdout.readline(4096)
    require(line, "Private room exited before verification")
    return json.loads(line)


class Room:
    def __init__(self, stack, root, slug, slots):
        self.slug, self.slots = slug, slots
        command = ["systemd-run", "--quiet", "--wait", "--pipe", "--collect",
                   "-p", "User=playbound", "-p", "PrivateNetwork=yes",
                   "-p", "NoNewPrivileges=yes", "-p", "ProtectHome=yes",
                   "-p", "ProtectSystem=strict", "-p", "PrivateTmp=yes",
                   "-p", "MemoryMax=2400M", "-p", "CPUQuota=130%", "-p", "TasksMax=256",
                   "-p", "RuntimeMaxSec=240", "-p", "KillMode=control-group",
                   "-p", "WorkingDirectory=" + str(Path(__file__).resolve().parents[1]),
                   "-E", "PLAYBOUND_CATALOG_STAGING=1",
                   "/usr/bin/python3", "-IB", str(Path(__file__).resolve()), "--room",
                   str(root / slug), slug, str(slots)]
        self.proc = subprocess.Popen(command, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                     text=True, bufsize=1)
        stack.callback(self.close)
        self.initial = self.sample(False)

    def close(self):
        if not self.proc.stdin.closed:
            self.proc.stdin.close()
        self.proc.wait(timeout=250)
        self.proc.stdout.close()

    def sample(self, again=True):
        if again:
            self.proc.stdin.write("query\n")
            self.proc.stdin.flush()
        row = receive(self.proc)
        require(row["gameSlug"] == self.slug and row["slots"] == self.slots and row["players"] == 0,
                "Unexpected room capacity or player count")
        if again:
            require(row == self.initial, "Room changed during the test")
        return row

    def stop(self):
        self.proc.stdin.write("stop\n")
        self.proc.stdin.flush()
        row = receive(self.proc, 20)
        require(row["gameSlug"] == self.slug and row["port"] == self.initial["port"] and
                (row["exit"] == 0 or row["signal"] in {"SIGTERM", "SIGINT"}) and
                self.proc.wait(timeout=45) == 0, "Unclean shutdown")


def check(root, slug):
    require(slug in GAMES and (root / slug).is_dir() and not (root / slug).is_symlink(),
            "Missing or unsupported staged game")
    require(root.name == "games" and Path("/opt/playbound-host/staging") in root.parents and
            re.fullmatch(r"/[a-zA-Z0-9_./-]+", str(root)), "Use the separate staging games folder")
    require(shutil.disk_usage("/tmp").free > 10 * 1024**3, "Insufficient scratch space")
    # Leave memory for normal host activity. Never use production leases or
    # make the staged service reachable to players.
    available = int(re.search(r"MemAvailable:\s+(\d+)", Path("/proc/meminfo").read_text())[1])
    require(available > 6100 * 1024, "Postpone until the host has spare memory")
    sizes = [2, 4] if slug == "nazi-zombies-portable" else [6, 10]
    with ExitStack() as stack:
        first = Room(stack, root, slug, sizes[0])
        second = Room(stack, root, slug, sizes[1])
        require(first.initial["network"] != second.initial["network"], "Shared network namespace")
        require(first.initial["storage"] != second.initial["storage"], "Shared room data")
        require(first.initial["port"] == second.initial["port"], "Expected the same private port")
        time.sleep(1)
        first.sample()
        second.sample()
        first.stop()
        second.sample()
        second.stop()
    return {"slug": slug, "privateOnly": True, "slots": sizes, "empty": True,
            "survivorRechecked": True, "portsReleased": True}


if __name__ == "__main__":
    if len(sys.argv) == 5 and sys.argv[1] == "--room":
        require(sys.argv[3] in GAMES and sys.argv[4] in {"2", "4", "6", "10"}, "Invalid trial")
        private_copy(Path(sys.argv[2]), sys.argv[3], int(sys.argv[4]))
    require(len(sys.argv) == 3, "Usage: catalog-room-pair.py /opt/playbound-host/staging/NAME/games GAME")
    print(json.dumps(check(Path(sys.argv[1]).resolve(), sys.argv[2])))
