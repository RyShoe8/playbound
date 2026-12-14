#!/usr/bin/python3
"""Pack the small files of a Steam master and verify each against its depot before adding it."""
import hashlib
import io
import json
import os
from pathlib import Path
import sys
import tarfile

inventory, start, end, output = sys.argv[1:]
source = json.loads(Path(inventory).read_bytes())
folder = Path("/opt/playbound-host/games") / source["directory"]
rows = [r for r in source["files"] if r[1] < 8*1024**2][int(start):int(end)]
with tarfile.open(output,"w:gz",compresslevel=1) as archive:
    for row in rows:
        rel,size,sha=row[:3]
        path=folder / rel
        if folder.resolve()!=folder or path.resolve()!=path or folder not in path.parents:
            raise ValueError("Unexpected depot path")
        data=path.read_bytes()
        if len(data)!=size or hashlib.sha1(data).hexdigest()!=sha:
            raise ValueError("Installed file changed: " + rel)
        member=tarfile.TarInfo(rel)
        member.size=size
        member.mode=path.stat().st_mode & 0o777
        archive.addfile(member,io.BytesIO(data))
