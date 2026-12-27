"""Offline process integration. Only run inside check-erupe-rooms.sh's disposable cluster."""
from contextlib import closing
from pathlib import Path
import json
import os
import re
import subprocess
import sys
import tempfile
import time
import zipfile

import psycopg2
from erupe_rooms import room_config, provision, enroll, revoke, invalidate_restored_logins, reconcile_members
from pending_room_assets import ERUPE_HASH, verify

source, socket, container, master = sys.argv[1:]
source, master = Path(source), Path(master)
image = "sha256:fe81560990fae86dc4743202b2cb4d3df98d0bcf949173cecef15ce1127ef852"


def docker(*args):
    return subprocess.check_output(["docker", *args], text=True, timeout=25).strip()


def connect(**opts):
    return psycopg2.connect(host=socket, user=opts.pop("user", "postgres"), connect_timeout=5, **opts)


def listeners():
    lines = docker("exec", container, "cat", "/proc/net/tcp", "/proc/net/tcp6")
    return {(row[1].split(":")[0], int(row[1].split(":")[1], 16))
            for line in lines.splitlines() if (row := line.split())[3] == "0A"}


def boot(room, ports):
    cid = docker("run", "--detach", "--network", "container:" + container,
                 "--read-only", "--user", "999:988", "--cap-drop", "ALL",
                 "--security-opt", "no-new-privileges", "--memory", "1g", "--cpus", "1",
                 "--pids-limit", "96", "--tmpfs", "/tmp:rw,noexec,nosuid,nodev,size=64m",
                 "--mount", f"type=bind,source={master}/bin,destination=/room/bin,readonly",
                 "--mount", f"type=bind,source={master}/erupe-ce,destination=/room/erupe-ce,readonly",
                 "--mount", f"type=bind,source={room}/config.json,destination=/room/config.json,readonly",
                 "--mount", f"type=bind,source={room}/save-backups,destination=/room/save-backups",
                 "--workdir", "/room", image, "./erupe-ce")
    try:
        for _ in range(60):
            if docker("inspect", "-f", "{{.State.Running}}", cid) != "true":
                raise RuntimeError("Erupe exited before readiness")
            sockets = listeners()
            if any(p == 5432 and addr != "0100007F" for addr,p in sockets):
                raise RuntimeError("Unexpected database listener")
            if {p for _,p in sockets} == {5432, *ports}:
                time.sleep(3)
                if sockets == listeners():
                    print("Verified isolated sign, entrance and channel listeners")
                    return
            time.sleep(1)
        raise RuntimeError(f"Unexpected listener set: {sockets}")
    finally:
        try:
            docker("stop", "-t", "15", cid)
        finally:
            docker("rm", "-f", cid)


if not re.fullmatch("[a-f0-9]{64}", container):
    raise ValueError("Invalid disposable container ID")
if docker("inspect", "-f", "{{.HostConfig.NetworkMode}}", container) != "none":
    raise ValueError("Only a disconnected database container is allowed")
release = source / "erupe-Linux-amd64.zip"
verify(release, ERUPE_HASH)
with zipfile.ZipFile(release) as archive:
    ref = json.loads(archive.read("config.reference.json"))
    if archive.read("erupe-ce") != (master / "erupe-ce").read_bytes():
        raise ValueError("Unexpected server executable")
with tempfile.TemporaryDirectory() as temp:
    path = Path(temp)
    room, member = "f"*24, "e"*24
    ports = (53312, 53310, 54001)
    cfg = room_config(path, ref, room, 8)
    cfg["DisableShutdownCountdown"] = True
    db = cfg["Database"]
    provision(connect, room, db, source / "SCHEMA.sql")
    config = path / "config.json"
    config.write_text(json.dumps(cfg))
    config.chmod(0o400)
    os.chown(config, 999, 988)
    saves = path / "save-backups"
    saves.mkdir(mode=0o700)
    os.chown(saves, 999, 988)
    with closing(connect(dbname=db["Database"],user=db["User"],password=db["Password"])) as conn:
        allowed = lambda r,m: (r,m) == (room,member)
        if not enroll(conn,room,member,allowed):
            raise RuntimeError("Missing fresh login")
        boot(path, ports)
        with conn, conn.cursor() as cur:
            cur.execute("UPDATE characters SET savedata=decode('fa00bb','hex')")
        # Snapshot after Erupe has run all of its own migrations.
        key = db["Database"]
        cmd = ["docker", "exec", "-i", container]
        backup = subprocess.check_output(cmd + ["pg_dump", "-Fc", "-U", "postgres", key])
        if not revoke(conn,room,member):
            raise RuntimeError("Missing membership")
    docker("exec", container, "psql", "-Xq", "-U", "postgres", "-v", "ON_ERROR_STOP=1",
           "-c", f"ALTER DATABASE {key} RENAME TO {key}_prior")
    docker("exec", container, "createdb", "-U", "postgres", "-O", key, key)
    docker("exec", container, "psql", "-Xq", "-U", "postgres", "-v", "ON_ERROR_STOP=1",
           "-c", f"REVOKE ALL ON DATABASE {key} FROM PUBLIC")
    subprocess.run(cmd + ["pg_restore", "--exit-on-error", "--no-owner", "--role", key,
                           "-U", "postgres", "-d", key], input=backup, check=True)
    with closing(connect(dbname=key,user=key,password=db["Password"])) as conn:
        invalidate_restored_logins(conn, room)
        # Change leases between starts, without attaching any network interface.
        ports = (28611, 28612, 28613)
        moved = room_config(path, ref, room, 8, endpoint=("192.0.2.1", *ports))
        moved["DisableShutdownCountdown"] = True
        if moved["Database"] != db:
            raise RuntimeError("Lease change replaced database identity")
        config.unlink()
        config.write_text(json.dumps(moved))
        config.chmod(0o400)
        os.chown(config, 999, 988)
        boot(path, ports)
        with conn.cursor() as cur:
            cur.execute("SELECT count(*) FROM users WHERE password <> ''")
            if cur.fetchone() != (0,):
                raise RuntimeError("Old credentials reactivated")
            cur.execute("SELECT encode(savedata,'hex') FROM characters")
            if cur.fetchall() != [('fa00bb',)]:
                raise RuntimeError("Character recovery failed")
        if not enroll(conn, room, member, allowed):
            raise RuntimeError("Failed to issue replacement login")
        with conn, conn.cursor() as cur:
            cur.execute("SELECT encode(savedata,'hex') FROM characters")
            if cur.fetchall() != [('fa00bb',)]:
                raise RuntimeError("Re-enrollment lost the character")
        with conn, conn.cursor() as cur:
            cur.execute("INSERT INTO sign_sessions(user_id, token) SELECT id, 'expired' FROM users")
        if reconcile_members(conn, room, [member]) != 0 or reconcile_members(conn, room, []) != 1:
            raise RuntimeError("Roster update failed")
        with conn.cursor() as cur:
            cur.execute("SELECT count(*) FROM sign_sessions")
            if cur.fetchone() != (0,):
                raise RuntimeError("Removed player retained session")
            cur.execute("SELECT encode(savedata,'hex') FROM characters")
            if cur.fetchall() != [('fa00bb',)]:
                raise RuntimeError("Removal lost the character")
        print("Verified post-migration restore, restart, roster and credential invalidation")
