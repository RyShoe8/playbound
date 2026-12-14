#!/usr/bin/python3
"""Save a portable restore index before releasing this task's verified staging directory."""
import hashlib
import json
import os
from pathlib import Path
import re
import shutil

base=Path("/var/lib/playbound-portable-master-stage")
dest=Path("/var/lib/playbound-portable-master-registry")
for src in sorted(Path("/var/lib/playbound-master-receipts").glob("portable-*.json")):
    name=src.stem
    if not re.fullmatch("portable-[a-z0-9-]+",name):
        raise ValueError("Invalid staging name")
    root=base/name
    if not root.exists():
        continue
    if root.resolve()!=root or root.stat().st_uid!=os.getuid():
        raise ValueError("Invalid staging directory")
    receipt=json.loads(src.read_bytes())
    raw=(root/"profile.json").read_bytes()
    if receipt["key"]!=f"artifacts/server-masters/v1/portable/{name}/{hashlib.sha256(raw).hexdigest()}/linux.tar.zst":
        raise ValueError("Unexpected portable archive")
    files={}
    for entry in [root,*root.rglob("*")]:
        if entry.resolve()!=entry or entry.stat().st_uid!=os.getuid():
            raise ValueError("Unexpected staging entry")
        mode=entry.stat().st_mode & 0o777
        if entry.is_dir():
            files[str(entry.relative_to(root))]=[mode,None,None]
        elif entry.is_file():
            with entry.open("rb") as f:
                digest=hashlib.file_digest(f,"sha256").hexdigest()
            files[str(entry.relative_to(root))]=[mode,entry.stat().st_size,digest]
        else:
            raise ValueError("Unexpected staging entry type")
    marker=dest/(name+".json")
    tmp=marker.with_suffix(".tmp")
    tmp.write_text(json.dumps({**receipt,"files":files},separators=(",",":")))
    tmp.replace(marker)
    for entry in [root,*root.rglob("*")]:
        if entry.is_dir():
            entry.chmod(0o700)
    shutil.rmtree(root)
    print("Released verified staging",name,flush=True)
