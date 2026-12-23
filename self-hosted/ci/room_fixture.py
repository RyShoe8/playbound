"""Exercise the Ubuntu agent's actual command and snapshot handling without game downloads."""
import json
import sys
import tempfile
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "launcher/services/selfHosted"))
import agent


def start(port, level):
    folder = agent.ROOT / str(port)
    folder.mkdir(exist_ok=True)
    (folder / "console.log").touch()
    if agent.GAMES[agent.game_for(port)].get("world"):
        save = agent.world_file(folder / "world")
        # With no existing save, the agent returns the game's search pattern.
        # Use a real matching path, including on Windows where '*' is invalid.
        save = Path(str(save).replace("**", "session").replace("*", "fixture"))
        save.parent.mkdir(parents=True, exist_ok=True)
        save.write_bytes(b"fixture")
    def change_map(message):
        agent.LEVELS[port] = message.decode().strip().split(" ", 1)[1]
    agent.LEVELS[port] = level
    agent.ROOMS[port] = SimpleNamespace(pid=-1, poll=lambda: None,
                                        stdin=SimpleNamespace(write=change_map, flush=lambda: None))


def stop(port):
    agent.ROOMS.pop(port, None)
    agent.LEVELS.pop(port, None)


agent.start = start
agent.stop = stop
agent.probe = lambda port: {"map": agent.LEVELS[port], "players": 0}
agent.subprocess = SimpleNamespace(run=lambda *args: SimpleNamespace(returncode=0),
                                   check_output=lambda *args, **kwargs: "127.0.0.1")
agent.time = SimpleNamespace(sleep=lambda _: None, monotonic=agent.time.monotonic)

with tempfile.TemporaryDirectory() as directory:
    agent.ROOT = Path(directory)
    for line in sys.stdin:
        request = json.loads(line)
        port = request["port"]
        reply = agent.apply(request)
        if agent.GAMES[agent.game_for(port)].get("world"):
            current = agent.world_file(agent.ROOT / str(port) / "world")
            if request["action"] == "backup":
                current.write_bytes(b"after snapshot")
            if request["action"] == "restore":
                assert current.read_bytes() == b"fixture"
        print(json.dumps(reply), flush=True)
