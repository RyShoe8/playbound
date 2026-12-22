#!/usr/bin/python3
"""Activate trusted published masters as systemd automounts and keep the local copies in use.

Local copies stay until the disk is over HIGH percent full. Then the least
recently used games are released until it is back at LOW. Games that are
running, held for an event, popular or rented are kept in that order.
"""
import fcntl
import importlib.machinery
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.request

v = importlib.machinery.SourceFileLoader("volume", "/usr/local/sbin/pb-rogly-master-volume").load_module()
SYSTEM = Path("/etc/systemd/system")
LOCKS = v.CACHE / ".locks"
GAMES = Path("/opt/playbound-host/games")
AGENT = "http://127.0.0.1:8741"
# Root-only and cleared by a reboot.
RUN = Path("/run/playbound-master-cache")
HIGH, LOW = 75, 70
PROTECTED = 3
# A full pass that frees nothing rereads many files. Do not repeat it at once.
RETRY, URGENT_RETRY = 1800, 300


def run(*args):
    return subprocess.run(args, check=True, text=True, capture_output=True).stdout.strip()


def names(name):
    stem = run("systemd-escape", "--path", str(v.PUBLISHED / name))
    return stem + ".mount", stem + ".automount", "pb-master-" + name + ".service"


def activate(name, fresh=False):
    live, cache = v.PUBLISHED / name, v.CACHE / name
    mount, auto, service = names(name)
    marker = v.REGISTRY / (name + ".json")
    if fresh and not marker.exists():
        raise ValueError("Missing approved master registry")
    if not marker.exists():
        v.register(name)
    if subprocess.run(["systemctl","is-active","--quiet",auto]).returncode == 0:
        return
    record = json.loads(marker.read_bytes())
    if fresh and (live.exists() or cache.exists()):
        raise ValueError("Existing runtime requires local registration")
    if not fresh and v.inventory(live) != record["files"]:
        raise ValueError("Source no longer matches registry")
    units = {
      service: f"""[Unit]
Description=Restore verified PlayBound server master {name}
[Service]
Type=oneshot
EnvironmentFile=/etc/playbound-game-host.env
ExecStart=/usr/local/sbin/pb-rogly-master-cache restore {name}
TimeoutStartSec=65min
PrivateTmp=yes
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
ReadWritePaths={v.CACHE} {LOCKS}
""",
      mount: f"""[Unit]
Description=PlayBound verified game files {name}
Requires={service}
After={service}
[Mount]
What={cache}
Where={live}
Type=none
Options=bind,ro
TimeoutSec=65min
""",
      auto: f"""[Unit]
Description=PlayBound on-demand master {name}
[Automount]
Where={live}
TimeoutIdleSec=10min
[Install]
WantedBy=multi-user.target
"""}
    for unit, body in units.items():
        dest = SYSTEM / unit
        if dest.exists() and dest.read_text() != body:
            raise ValueError("Conflicting unit: " + unit)
        dest.write_text(body)
    run("systemctl","daemon-reload")
    v.CACHE.mkdir(mode=0o755,exist_ok=True)
    if cache.exists():
        if v.inventory(cache) != record["files"]:
            raise ValueError("Unexpected preexisting cache")
        shutil.rmtree(cache)
    run("systemctl","enable",auto)
    if not fresh:
        live.rename(cache)
    try:
        live.mkdir(mode=0o755)
        run("systemctl","start",auto)
    except BaseException:
        subprocess.run(["systemctl","disable","--now",auto])
        if live.exists():
            live.rmdir()
        if not fresh:
            cache.rename(live)
        raise


def runtime_uses_cache(name, *, allow_public_mount=False):
    roots = [str(v.CACHE/name), str(v.PUBLISHED/name)]
    namespaces = set()
    for proc in Path("/proc").glob("[0-9]*"):
        try:
            namespace = (proc/"ns/mnt").stat().st_ino
            if namespace not in namespaces:
                namespaces.add(namespace)
                for line in (proc/"mountinfo").read_text().splitlines():
                    fields = line.split()
                    # A normal publication is inherited by unrelated services.
                    # A customer bind at any other destination must block eviction.
                    if allow_public_mount and fields[3] == roots[0] and fields[4] == roots[1]:
                        continue
                    if any(fields[3] == root or fields[3].startswith(root + "/") for root in roots):
                        return True
            for ref in (proc/"cwd", proc/"exe", *(proc/"fd").glob("*")):
                try:
                    target = os.readlink(ref)
                except FileNotFoundError:
                    continue
                if any(target == root or target.startswith(root + "/") for root in roots):
                    return True
            if any(root + "/" in (proc/"maps").read_text() for root in roots):
                return True
        except (FileNotFoundError, ProcessLookupError):
            continue
        except PermissionError:
            return True
    return False


def close_idle_mount(name, mount):
    """Unmount a volume that has been open for an hour with nothing using it."""
    # Systemd automounts can stay mounted indefinitely even when nobody has
    # files open. Never force or lazily detach a busy filesystem.
    since = run("systemctl", "show", "-p", "ActiveEnterTimestampMonotonic", "--value", mount)
    if not since.isdecimal() or int(since) <= 0 or time.monotonic() - int(since)/1e6 < 3600:
        return False
    if runtime_uses_cache(name, allow_public_mount=True):
        return False
    # The automount stays enabled. A concurrent start can re-trigger it.
    try:
        return subprocess.run(["systemctl", "--job-mode=fail", "stop", mount], timeout=120).returncode == 0
    except subprocess.TimeoutExpired:
        return False


def archived_copy_available(record):
    try:
        v.signed_download(record)
        return True
    except Exception:
        return False


def busy(mount):
    # A bind mount can be starting while its hydrate unit is still finishing.
    # Leave all occupied or transitioning mount units in place.
    return (run("systemctl","show","-p","ActiveState","--value",mount) != "inactive" or
        any(mount in line.split() for line in run("systemctl","list-jobs","--no-legend","--plain").splitlines()))


def release(name, *, close_idle=False):
    """Remove a verified local copy that nothing is using. Returns whether it was removed."""
    cache = v.CACHE / name
    if not cache.exists():
        return False
    mount, auto, _ = names(name)
    if subprocess.run(["systemctl","is-active","--quiet",auto]).returncode:
        return False
    record = json.loads((v.REGISTRY / (name + ".json")).read_bytes())
    # The archive must be able to give the files back before they go.
    if not archived_copy_available(record):
        print("Retaining cache, Rogly object unavailable:", name, flush=True)
        return False
    if close_idle and run("systemctl","show","-p","ActiveState","--value",mount) == "active" and not close_idle_mount(name, mount):
        return False
    if busy(mount):
        return False
    if v.inventory(cache) != record["files"]:
        raise RuntimeError("Local cache differs from verified publication: " + name)
    if busy(mount) or runtime_uses_cache(name):
        return False
    shutil.rmtree(cache)
    print("Released",name,flush=True)
    return True


def agent(path, payload=None, timeout=30):
    request = urllib.request.Request(AGENT + path, data=None if payload is None else json.dumps(payload).encode(),
        headers={"Authorization": "Bearer " + os.environ["GAME_HOST_SECRET"], "Content-Type": "application/json"})
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return json.load(response)


def release_installation(request):
    try:
        return agent("/updates", request, 3600).get("bytesReleased", 1) > 0
    except urllib.error.HTTPError as error:
        if error.code == 409:  # In use, or no longer matches the archived build.
            return False
        raise


def used_percent(path):
    disk = os.statvfs(path)
    used = disk.f_blocks - disk.f_bfree
    return 100 * used / max(1, used + disk.f_bavail)


def free_bytes(path):
    disk = os.statvfs(path)
    return disk.f_bavail * disk.f_frsize


def volume_game(name, aliases):
    stem = re.sub(r"-(data|python)(-[a-z0-9]+)?$", "", name.removeprefix("playbound-isolated-"))
    return aliases.get(stem, stem)


def candidates(report):
    """Everything that may be released, least valuable first."""
    rows = [(item["tier"], item["lastUsedAt"], GAMES, item["key"], lambda item=item: release_installation(item["request"]))
        for item in report["items"]]
    for registered in v.REGISTRY.glob("*.json"):
        cache = v.CACHE / registered.stem
        if not cache.is_dir():
            continue
        game = report["games"].get(volume_game(registered.stem, report["volumeGames"]), {"tier": 0, "lastUsedAt": 0})
        rows.append((game["tier"], max(game["lastUsedAt"], cache.stat().st_ctime * 1000), v.CACHE, registered.stem,
            lambda name=registered.stem: try_release(name)))
    return sorted((row for row in rows if row[0] < PROTECTED), key=lambda row: row[:2])


def try_release(name):
    # Never wait here: another process holding this lock is restoring the volume.
    with (LOCKS/name).open("a") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return False
        return release(name, close_idle=True)


def make_room(volume_bytes=0, exclude=None):
    """Release files until each disk is back at its target and the incoming restore fits."""
    prepare_directories()
    # One cleanup at a time. A second restore waits here, then rechecks.
    with (LOCKS/".sweep").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        report = agent("/cache")
        needs = {v.CACHE: volume_bytes, GAMES: report["needBytes"]}
        same_disk = os.stat(v.CACHE).st_dev == os.stat(GAMES).st_dev
        if same_disk:
            needs = dict.fromkeys(needs, max(needs.values()))
        cleaning = {path for path in needs if used_percent(path) > HIGH or free_bytes(path) < needs[path]}
        if not cleaning:
            return
        urgent = any(free_bytes(path) < needs[path] for path in cleaning)
        marker = RUN / "nothing-to-release"
        if marker.exists() and time.time() - marker.stat().st_mtime < (URGENT_RETRY if urgent else RETRY):
            return
        def done(path):
            return used_percent(path) <= LOW and free_bytes(path) >= needs[path]
        released = False
        for _, _, path, name, remove in candidates(report):
            if path not in cleaning or done(path) or name == exclude:
                continue
            try:
                released = remove() or released
            except Exception as error:
                # One damaged copy must not stop the rest from being cleaned.
                print("Could not release", name + ":", error, flush=True)
        for path in cleaning:
            if not done(path):
                print(f"{path} is {used_percent(path):.0f}% full and nothing else can be released", flush=True)
        if not released:
            marker.touch()


def prepare_directories():
    v.CACHE.mkdir(mode=0o755,exist_ok=True)
    LOCKS.mkdir(mode=0o700,exist_ok=True)
    try:
        RUN.mkdir(mode=0o700,exist_ok=True)
    except OSError:
        pass  # Only bookkeeping lives here; a restore can go ahead without it.


def login_shell_request(name, attempts=10):
    """The login-session command whose file access asked for this restore, if that is what it was.

    Opening a sleeping volume downloads the whole game. Game servers and
    maintenance jobs run as services. A person or script listing files over SSH
    runs in a login session, and must ask for the files with "warm" instead.
    Anything that cannot be identified is allowed, so a server never fails to start.
    """
    auto = names(name)[1]
    for _ in range(attempts):
        result = subprocess.run(["journalctl","-u",auto,"-n","20","-o","cat","--since","-60s","--no-pager"], text=True, capture_output=True)
        requests = re.findall(r"triggered by (\d+) \((.*)\)", result.stdout)
        if requests:
            pid, command = requests[-1]
            try:
                # The caller is still blocked on its file access, so it exists.
                session = re.search(r"/user\.slice/.*/session-[^/]+\.scope", Path("/proc", pid, "cgroup").read_text())
            except OSError:
                return None
            return command if session else None
        time.sleep(0.2)
    return None


def restore(name):
    if (v.CACHE / name).is_dir():
        return
    wanted = RUN / name
    if not (wanted.exists() and time.time() - wanted.stat().st_mtime < 3600):
        command = login_shell_request(name)
        if command:
            raise SystemExit(f"Not restoring {name} because {command} looked inside it from a login session. "
                f"Use 'pb-rogly-master-cache status' to inspect, or 'warm {name}' to download it.")
    record = json.loads((v.REGISTRY / (name + ".json")).read_bytes())
    # Match the spare space the volume restore insists on.
    reserve = (16 if record.get("steamFiles") else 1) * 2**30
    try:
        make_room(sum(row[1] or 0 for row in record["files"].values()) + reserve, exclude=name)
    except (OSError, KeyError, ValueError) as error:
        print("Cache cleanup unavailable:", error, flush=True)
    v.restore(name)


def warm(name):
    """Deliberately restore a volume from a login session."""
    prepare_directories()
    if not (v.REGISTRY / (name + ".json")).exists():
        raise ValueError("Unknown volume: " + name)
    wanted = RUN / name
    wanted.touch()
    try:
        os.listdir(v.PUBLISHED / name)
    finally:
        wanted.unlink(missing_ok=True)


def status():
    """Show what is local. Reads the cache, never the on-demand paths."""
    for path in (v.CACHE, GAMES):
        print(f"{path}: {used_percent(path):.0f}% used, {free_bytes(path) / 2**30:.1f} GiB free")
    for registered in sorted(v.REGISTRY.glob("*.json")):
        size = sum(row[1] or 0 for row in json.loads(registered.read_bytes())["files"].values())
        print("local   " if (v.CACHE / registered.stem).is_dir() else "archived", f"{size / 2**30:7.2f} GiB", registered.stem)


def locked(action,name):
    if not re.fullmatch(r"playbound-isolated-[a-z0-9-]+",name):
        raise ValueError("Unexpected name")
    prepare_directories()
    with (LOCKS/name).open("a") as lock:
        fcntl.flock(lock,fcntl.LOCK_EX)
        if action=="restore":
            restore(name)
        elif action in ("activate","provision"):
            activate(name,fresh=action=="provision")
        elif action=="release-now":
            release(name)
        else:
            raise ValueError("Unexpected action")


if __name__=="__main__":
    if sys.argv[1:]==["sweep"]:
        make_room()
    elif sys.argv[1:]==["status"]:
        status()
    elif sys.argv[1:2]==["warm"]:
        warm(*sys.argv[2:])
    else:
        locked(*sys.argv[1:])
