#!/usr/bin/python3
"""Activate trusted published masters as systemd automounts and reclaim idle local copies."""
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

v = importlib.machinery.SourceFileLoader("volume", "/usr/local/sbin/pb-rogly-master-volume").load_module()
SYSTEM = Path("/etc/systemd/system")
LOCKS = v.CACHE / ".locks"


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


def idle_mount(name, mount, record):
    # Direct systemd automounts can stay mounted indefinitely even when
    # nobody has files open. Never force or lazily detach a busy filesystem.
    if shutil.disk_usage(v.CACHE).free >= 96 * 1024**3:
        return False
    since = run("systemctl", "show", "-p", "ActiveEnterTimestampMonotonic", "--value", mount)
    if not since.isdecimal() or int(since) <= 0 or time.monotonic() - int(since)/1e6 < 3600:
        return False
    if runtime_uses_cache(name, allow_public_mount=True):
        return False
    try:
        v.signed_download(record)
    except Exception:
        print("Retaining cache, Rogly object unavailable:", name, flush=True)
        return False
    if runtime_uses_cache(name, allow_public_mount=True):
        return False
    # The automount stays enabled. A concurrent start can re-trigger it.
    try:
        return subprocess.run(["systemctl", "--job-mode=fail", "stop", mount], timeout=120).returncode == 0
    except subprocess.TimeoutExpired:
        return False


def release(name, immediate=False, *, sweep=False):
    cache = v.CACHE / name
    if not cache.exists():
        return
    mount, auto, _ = names(name)
    if subprocess.run(["systemctl","is-active","--quiet",auto]).returncode:
        return
    if not immediate and time.time() - cache.stat().st_ctime < 3600:
        return
    record = json.loads((v.REGISTRY / (name + ".json")).read_bytes())
    state = run("systemctl","show","-p","ActiveState","--value",mount)
    if state == "active" and sweep:
        if not idle_mount(name, mount, record):
            return
    elif state != "inactive":
        return
    if subprocess.run(["systemctl","is-active","--quiet",auto]).returncode:
        return
    if v.inventory(cache) != record["files"]:
        raise RuntimeError("Local cache differs from verified publication: " + name)
    if run("systemctl","show","-p","ActiveState","--value",mount) != "inactive":
        return
    if any(mount in line.split() for line in run("systemctl","list-jobs","--no-legend","--plain").splitlines()):
        return
    if runtime_uses_cache(name):
        return
    shutil.rmtree(cache)
    print("Released",name,flush=True)


def locked(action,name):
    if not re.fullmatch(r"playbound-isolated-[a-z0-9-]+",name):
        raise ValueError("Unexpected name")
    v.CACHE.mkdir(mode=0o755,exist_ok=True)
    LOCKS.mkdir(mode=0o700,exist_ok=True)
    with (LOCKS/name).open("a") as lock:
        fcntl.flock(lock,fcntl.LOCK_EX)
        if action=="restore":
            v.restore(name)
        elif action in ("activate","provision"):
            activate(name,fresh=action=="provision")
        elif action in ("release","release-now","sweep"):
            release(name,action=="release-now",sweep=action=="sweep")
        else:
            raise ValueError("Unexpected action")


if __name__=="__main__":
    if sys.argv[1:]==["sweep"]:
        for f in sorted(v.REGISTRY.glob("*.json")):
            locked("sweep",f.stem)
    else:
        locked(*sys.argv[1:])
