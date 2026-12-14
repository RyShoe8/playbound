#!/usr/bin/python3
"""Add file modes and depot IDs to an existing verified inventory without re-reading cold game data."""
import hashlib
import json
from pathlib import Path
import re
import sys

state=Path("/var/lib")
source=state/"playbound-steam-master-inventory"
destination=source/"enriched"
destination.mkdir(exist_ok=True,mode=0o755)
for path in sorted(source.glob("*.json")):
    record=json.loads(path.read_bytes())
    directory=Path("/opt/playbound-host/games")/record["directory"]
    if not directory.is_dir():
        continue
    depots={}
    identity=hashlib.sha256()
    for name,build in record["builds"]:
        acf=(directory/"steamapps"/name).read_text()
        if not re.search(r'"buildid"\s*"'+re.escape(build)+r'"',acf,re.I):
            raise ValueError("Build changed: "+name)
        identity.update(name.encode())
        for k,v in re.findall(r'"(buildid|manifest)"\s*"(\d+)"',acf,re.I):
            identity.update((k.lower()+":"+v+"\n").encode())
        start=acf.index("{",acf.index('"InstalledDepots"'))
        end=start+1;depth=1
        while depth:
            depth+=(acf[end]=="{")-(acf[end]=="}");end+=1
        depots[name]=dict(re.findall(r'"(\d+)"\s*\{\s*"manifest"\s*"(\d+)"',acf[start:end]))
    marker=directory/".pb-rogly-depot.json"
    cold={r["path"]:r["mode"] for r in json.loads(marker.read_bytes())["files"]} if marker.exists() else {}
    for row in record["files"]:
        if len(row)>=4:
            continue
        f=directory/row[0]
        if f.is_file() and f.resolve()==f:
            row.append(f.stat().st_mode & 0o777)
        elif row[0] in cold:
            row.append(cold[row[0]])
        else:
            raise ValueError("Missing file mode: "+str(f))
    record.update(depots=depots,depotIdentity=identity.hexdigest())
    temp=(destination/path.name).with_suffix(".tmp")
    temp.write_text(json.dumps(record,separators=(",",":")))
    temp.replace(destination/path.name)
