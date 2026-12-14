#!/usr/bin/python3
"""Restore or evict verified duplicate game files under the game-host identity."""
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import stat
import sys
import tempfile

root=Path("/opt/playbound-host/games")
secure=Path("/usr/local/libexec")
locks=Path("/var/lib/playbound-master-receipts/layout-locks")


def digest(path):
    with path.open("rb") as src:
        return hashlib.file_digest(src,"sha256").hexdigest()


def inside(root,rel):
    if not rel or Path(rel).is_absolute() or ".." in Path(rel).parts or str(Path(rel))!=rel:
        raise ValueError("Invalid game asset path")
    result=root/rel
    if result.parent.resolve()!=result.parent:
        raise ValueError("Game asset path changed")
    return result


def operate(action,game,build):
    if os.getuid()==0 or not re.fullmatch("[a-z0-9][a-z0-9-]*",game):
        raise ValueError("Use the game-host account and an approved game")
    record=Path("/etc/playbound-master-layouts")/(game+".json")
    if not record.is_file() or record.stat().st_uid or record.stat().st_mode & 0o022:
        return
    raw=record.read_bytes();stamp=hashlib.sha256(raw).hexdigest()
    rows=json.loads(raw)["files"]
    folder=root/game
    if folder.resolve()!=folder:
        raise ValueError("Game installation moved")
    marker=folder/".pb-rogly-layout.json"
    if action=="release":
        if marker.exists():
            return
        candidates=[]
        for idx,row in enumerate(rows):
            f=inside(folder,row["path"])
            if not f.is_file():
                continue
            info=f.lstat()
            if not stat.S_ISREG(info.st_mode) or info.st_uid!=os.getuid() or info.st_nlink!=1 or info.st_size!=row["bytes"]:
                continue
            if digest(f)==row["sha256"]:
                candidates.append((idx,info.st_ino,info.st_ctime_ns))
        if not candidates:
            return
        with tempfile.NamedTemporaryFile(mode="w",dir=folder,delete=False) as tmp:
            json.dump({"sha256":stamp,"build":build,"indexes":[idx for idx,_,_ in candidates]},tmp)
            tmp.flush();os.fsync(tmp.fileno())
        try:
            os.link(tmp.name,marker)
        finally:
            os.unlink(tmp.name)
        count=0
        for idx,inode,ctime in candidates:
            row=rows[idx]
            f=inside(folder,row["path"]);info=f.lstat()
            if (info.st_ino,info.st_ctime_ns)==(inode,ctime):
                f.unlink()
                count+=row["bytes"]
        print(count)
        return
    if action!="restore":
        raise ValueError("Invalid action")
    if not marker.exists():
        return
    cold=json.loads(marker.read_bytes())
    if cold["sha256"]!=stamp:
        raise ValueError("Master layout differs from the evicted installation")
    pending=[rows[idx] for idx in cold["indexes"] if not os.path.lexists(inside(folder,rows[idx]["path"]))]
    if shutil.disk_usage(folder).free < sum(row["bytes"] for row in pending)+1024**3:
        raise ValueError("Not enough disk for the working game files")
    for row in pending:
        if not re.fullmatch("playbound-isolated-[a-z0-9-]+",row["source"]):
            raise ValueError("Unrecognized runtime source")
        source=inside(secure/row["source"],row["sourcePath"])
        target=inside(folder,row["path"])
        if source.is_symlink() or not source.is_file() or source.stat().st_size!=row["bytes"]:
            raise ValueError("Source runtime unavailable")
        with tempfile.NamedTemporaryFile(dir=target.parent,delete=False) as out:
            temporary=Path(out.name)
            try:
                sha=hashlib.sha256()
                with source.open("rb") as src:
                    while data:=src.read(1024**2):
                        sha.update(data);out.write(data)
                if sha.hexdigest()!=row["sha256"]:
                    raise ValueError("Server runtime checksum mismatch")
                out.flush();os.fsync(out.fileno());out.close()
                temporary.chmod(row["mode"] & 0o755)
                os.link(temporary,target)
            finally:
                temporary.unlink(missing_ok=True)
    marker.unlink()


if __name__=="__main__":
    action,game=sys.argv[1:3]
    build=sys.argv[3] if len(sys.argv)>3 else ""
    if not re.fullmatch("[a-z0-9][a-z0-9-]*",game):
        raise ValueError("Invalid game")
    locks.mkdir(mode=0o700,exist_ok=True)
    with (locks/game).open("a") as lock:
        fcntl.flock(lock,fcntl.LOCK_EX)
        operate(action,game,build)
