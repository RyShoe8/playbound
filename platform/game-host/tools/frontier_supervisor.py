#!/usr/bin/python3 -I
"""One systemd socket-activated process per Frontier room. No Docker socket in agent or game."""
import array
from contextlib import closing, ExitStack
import fcntl
import ipaddress
import json
import os
from pathlib import Path
import pwd
import signal
import select
import socket
import struct
import subprocess
import sys
import time
import zipfile

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import psycopg2
from erupe_rooms import identity, room_config, provision, invalidate_restored_logins, enroll
from pending_room_assets import verify, ERUPE_HASH

STATE = Path("/var/lib/playbound-frontier")
RUN = Path("/run/playbound-frontier")
MASTER = HERE / "master"
PG = "postgres:16-alpine@sha256:e7642ac3e515e24afb33f63eb6a21f3326e4c0ae6110129f5ef206ee48502c93"
OS = "sha256:fe81560990fae86dc4743202b2cb4d3df98d0bcf949173cecef15ce1127ef852"
AGENT = pwd.getpwnam("playbound")


def docker(*args):
    return subprocess.check_output(["/usr/bin/docker", *args], text=True, timeout=40,
                                   stderr=subprocess.DEVNULL).strip()


def peer(conn):
    if struct.unpack("3i", conn.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, 12))[1] != AGENT.pw_uid:
        raise PermissionError("Invalid agent")


def receive(conn, bind):
    peer(conn)
    conn.settimeout(5)
    fds = array.array("i")
    msg, ancillary, flags, _ = conn.recvmsg(256, socket.CMSG_SPACE(3*fds.itemsize))
    if flags or len(ancillary) != 1 or ancillary[0][:2] != (socket.SOL_SOCKET, socket.SCM_RIGHTS):
        raise ValueError("Missing lease descriptors")
    fds.frombytes(ancillary[0][2])
    if len(fds) != 3 or not msg.endswith(b"\n"):
        raise ValueError("Invalid lease")
    room, port, slots = json.loads(msg)
    identity(room)
    if type(port) is not int or port not in range(28611,28623,3) or type(slots) is not int or not 2 <= slots <= 8:
        raise ValueError("Invalid room allocation")
    sockets = [socket.socket(fileno=fd) for fd in fds]
    for offset, sock in enumerate(sockets):
        if (sock.family != socket.AF_INET or sock.type != socket.SOCK_STREAM or
                sock.getsockname() != (bind,port+offset) or sock.getsockopt(socket.SOL_SOCKET,socket.SO_ACCEPTCONN)):
            raise ValueError("Wrong socket")
    return room,port,slots,sockets


def remove(name, room):
    # Only recover containers made by this service, never arbitrary named containers.
    if name in docker("ps","-a","--filter","label=pb.frontier="+room,"--format","{{.Names}}").splitlines():
        docker("stop","-t","20",name)
        docker("rm",name)


def snapshot(pg, key, area):
    target = area / "latest.dump"
    tmp = area / "new.dump"
    with tmp.open("wb") as out:
        subprocess.run(["/usr/bin/docker","exec",pg,"pg_dump","-Fc","-U","postgres",key],
                       stdout=out, check=True, timeout=180)
        out.flush()
        os.fsync(out.fileno())
    if tmp.stat().st_size < 100:
        raise RuntimeError("Empty save backup")
    if target.exists():
        os.replace(target,area/"previous.dump")
    os.replace(tmp,target)


def run(conn, address, bind="0.0.0.0"):
    room,port,slots,socks = receive(conn,bind)
    area = STATE / room
    area.mkdir(mode=0o700,exist_ok=True)
    lock = (area/"lock").open("a")
    # A panel restart can arrive while the old supervisor is flushing a snapshot.
    for _ in range(90):
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            break
        except BlockingIOError:
            if select.select([conn], [], [], .5)[0]:
                return
    else:
        raise RuntimeError("Previous room still stopping")
    pg, engine = "pb-mhf-db-"+room, "pb-mhf-game-"+room
    remove(engine,room)
    remove(pg,room)
    release = HERE/"erupe-Linux-amd64.zip"
    verify(release,ERUPE_HASH)
    with zipfile.ZipFile(release) as z:
        if z.read("erupe-ce") != (MASTER/"erupe-ce").read_bytes():
            raise RuntimeError("Invalid engine")
        cfg = room_config(area,json.loads(z.read("config.reference.json")),room,slots,
                          endpoint=(address,port,port+1,port+2))
    db = cfg["Database"]
    key = db["Database"]
    cfg["DisableShutdownCountdown"] = True
    pgdata, saves, sockdir = area/"database",area/"saves",area/"socket"
    for path, uid in [(pgdata,70),(sockdir,70),(saves,65534)]:
        path.mkdir(mode=0o700,exist_ok=True)
        os.chown(path,uid,uid)
    path = area/"config.json"
    path.unlink(missing_ok=True)
    path.write_text(json.dumps(cfg))
    path.chmod(0o400)
    os.chown(path,65534,65534)
    def connect(**kwargs):
        return psycopg2.connect(host=str(sockdir),user=kwargs.pop("user","postgres"),connect_timeout=4,**kwargs)
    common = ["run","-d","--pull=never","--label","pb.frontier="+room,"--cap-drop","ALL",
              "--security-opt","no-new-privileges","--log-driver","none"]
    with ExitStack() as stack:
        stack.callback(path.unlink,missing_ok=True)
        stack.callback(remove,pg,room)
        docker(*common,"--name",pg,"--network","none","--user","postgres","--memory","512m",
               "--cpus","0.5","--pids-limit","80","-v",f"{pgdata}:/var/lib/postgresql/data",
               "-v",f"{sockdir}:/var/run/postgresql","-e","POSTGRES_HOST_AUTH_METHOD=trust",
               PG,"postgres","-c","listen_addresses=127.0.0.1")
        for _ in range(60):
            if docker("exec",pg,"cat","/proc/1/comm")=="postgres" and (sockdir/".s.PGSQL.5432").exists():
                break
            time.sleep(.5)
        else:
            raise RuntimeError("Database unavailable")
        docker("exec",pg,"sh","-ec",'printf "local all postgres trust\\nlocal all all scram-sha-256\\nhost all all 127.0.0.1/32 scram-sha-256\\n" > "$PGDATA/pg_hba.conf"; pg_ctl reload')
        time.sleep(1)
        provision(connect,room,db,HERE/"SCHEMA.sql")
        def account():
            return connect(dbname=key,user=key,password=db["Password"])
        with closing(account()) as session:
            invalidate_restored_logins(session,room)
        # Keep snapshots taken before startup if the engine fails during migration.
        backup_ready = False
        def backup():
            if backup_ready:
                snapshot(pg,key,area)
        stack.callback(backup)
        stack.callback(remove,engine,room)
        docker(*common,"--name",engine,"--network","container:"+pg,"--read-only","--user","65534:65534",
               "--memory","1408m","--cpus","1.5","--pids-limit","96","--tmpfs","/tmp:rw,noexec,nosuid,nodev,size=64m",
               "-v",f"{MASTER}/bin:/room/bin:ro","-v",f"{MASTER}/erupe-ce:/room/erupe-ce:ro",
               "-v",f"{path}:/room/config.json:ro","-v",f"{saves}:/room/save-backups",
               "--workdir","/room",OS,"./erupe-ce")
        for _ in range(60):
            rows = docker("exec",pg,"cat","/proc/net/tcp","/proc/net/tcp6").splitlines()
            ports = {int(r.split()[1].split(":")[1],16) for r in rows if r.split()[3]=="0A"}
            if ports == {5432,port,port+1,port+2}:
                break
            if docker("inspect","-f","{{.State.Running}}",engine)!="true":
                raise RuntimeError("Engine stopped")
            time.sleep(.5)
        else:
            raise RuntimeError("Room readiness timed out")
        backup_ready = True
        pid = int(docker("inspect","-f","{{.State.Pid}}",pg))
        fds = [s.fileno() for s in socks]
        bridge = subprocess.Popen(["/usr/bin/nsenter","-t",str(pid),"-n","--",
            "/usr/bin/setpriv","--reuid=65534","--regid=65534","--clear-groups","--no-new-privs",
            "/usr/bin/python3","-I",str(HERE/"frontier_proxy.py"),"bridge",*map(str,fds)],
            pass_fds=fds,stdin=subprocess.DEVNULL,cwd="/")
        stack.callback(bridge.wait,timeout=5)
        stack.callback(bridge.terminate)
        login = RUN/(room+".sock")
        login.unlink(missing_ok=True)
        stack.callback(login.unlink,missing_ok=True)
        listener = stack.enter_context(socket.socket(socket.AF_UNIX))
        listener.bind(str(login))
        os.chown(login,AGENT.pw_uid,AGENT.pw_gid)
        login.chmod(0o600)
        listener.listen(12)
        credentials = {}
        heartbeat = 0
        while bridge.poll() is None:
            if time.monotonic() >= heartbeat:
                if docker("inspect","-f","{{.State.Running}}",engine)!="true":
                    break
                conn.sendall(b"1")
                heartbeat = time.monotonic()+10
            ready,_,_ = select.select([conn,listener],[],[],2)
            if conn in ready:
                break
            if listener in ready:
                with listener.accept()[0] as client:
                    try:
                        peer(client)
                        client.settimeout(3)
                        member = identity(client.recv(24,socket.MSG_WAITALL).decode("ascii"))
                        if member not in credentials:
                            if len(credentials) >= 257:
                                raise ValueError("Room roster limit")
                            with closing(account()) as session:
                                pair = enroll(session,room,member,lambda r,m: (r,m)==(room,member))
                            if not pair:
                                raise ValueError("Room restart required")
                            credentials[member] = pair
                        client.sendall(json.dumps(credentials[member]).encode())
                    except (ValueError, OSError):
                        continue


if __name__=="__main__":
    def stop(*_):
        raise SystemExit(0)
    signal.signal(signal.SIGTERM,stop)
    os.umask(0o077)
    with socket.socket(fileno=0) as control:
        run(control,str(ipaddress.IPv4Address(os.environ["FRONTIER_PUBLIC_IP"])))
