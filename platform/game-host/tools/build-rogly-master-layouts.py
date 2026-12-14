#!/usr/bin/python3
"""Find duplicate upstream runtime bytes in installed dedicated servers by SHA-256."""
from collections import defaultdict
import hashlib
import json
import os
from pathlib import Path
import pwd
import re
import stat

root=Path("/opt/playbound-host/games")
registry=Path("/etc/playbound-master-volumes")
layouts=Path("/etc/playbound-master-layouts")
layouts.mkdir(mode=0o755,exist_ok=True)
uid=pwd.getpwnam("playbound").pw_uid
by_size=defaultdict(lambda:defaultdict(list))
for f in sorted(registry.glob("playbound-isolated-*.json")):
    record=json.loads(f.read_bytes())
    for rel,(_,size,digest) in record["files"].items():
        if size is None or size<4096 or rel=="profile.json":
            continue
        by_size[size][digest].append((f.stem,rel))
skip={"saves","save","userdata","accounts","players","logs","config","replays","screenshots","cache","tmp","steamapps","demos","backup","backups","private","keys","tokens","secrets"}
content=re.compile(r"\.(?:vpk|pak|pk3|pk4|wad|assets|resource|resources|bundle|bank|bsp|dat|dds|png|jpg|ogg|wav|mesh|kfm|nif|bsa|esm|esp|zip|pbo|dll|so(?:\.\d+)*|jar|AppImage|exe|mpq|vxl|smd|map|shp|mix|rte|glb|pck)$",re.I)
for folder in sorted(root.iterdir()):
    game=folder.name
    if not re.fullmatch("[a-z0-9][a-z0-9-]*",game) or game=="config" or not folder.is_dir() or folder.resolve()!=folder:
        continue
    # Steam games have a separate complete depot manifest and restore path.
    if list((folder/"steamapps").glob("appmanifest_*.acf")):
        continue
    if (folder/".pb-rogly-layout.json").exists():
        continue
    rows=[]
    for top,dirs,files in os.walk(folder,followlinks=False):
        dirs[:]=[n for n in dirs if not n.startswith(".") and n.lower() not in skip and not n.endswith(".app") and not (Path(top)/n).is_symlink()]
        for n in files:
            if n.startswith(".") or not content.search(n):
                continue
            file=Path(top)/n
            info=file.lstat()
            if info.st_uid!=uid or not stat.S_ISREG(info.st_mode) or info.st_nlink!=1 or info.st_size not in by_size or file.parent.stat().st_uid!=uid:
                continue
            with file.open("rb") as src:
                checksum=hashlib.file_digest(src,"sha256").hexdigest()
            matches=by_size[info.st_size].get(checksum)
            if not matches:
                continue
            rel=file.relative_to(folder).as_posix()
            source,file_path=min(matches,key=lambda m:(not rel.endswith(m[1]),m))
            rows.append(dict(path=rel,source=source,sourcePath=file_path,sha256=checksum,bytes=info.st_size,mode=info.st_mode&0o777))
    if rows:
        target=layouts/(game+".json")
        tmp=target.with_suffix(".tmp")
        tmp.write_text(json.dumps({"game":game,"files":rows},separators=(",",":")))
        tmp.chmod(0o644)
        tmp.replace(target)
        print(game,len(rows),sum(r["bytes"] for r in rows),flush=True)
