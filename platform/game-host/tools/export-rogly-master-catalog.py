#!/usr/bin/python3
"""Export the metadata a PlayBound node needs to retrieve privately archived master files."""
import gzip
import json
import os
from pathlib import Path

state=Path("/var/lib")
destination=state/"playbound-master-catalog"
destination.mkdir(mode=0o755,exist_ok=True)
record={}
for section,source,pattern in (
    ("isolated",Path("/etc/playbound-master-volumes"),"*.json"),
    ("portable",state/"playbound-master-receipts","portable-*.json"),
    ("portableInventory",state/"playbound-portable-master-registry","portable-*.json"),
    ("components",state/"playbound-master-receipts","component-*.json"),
    ("steam",state/"playbound-steam-master-files","*.json"),
    ("steamPacks",state/"playbound-steam-master-small","*.json"),
    ("steamDepotFiles",state/"playbound-steam-master-inventory","*.json"),
    ("packages",state/"playbound-distro-masters","packages.json")):
    record[section]={file.stem:json.loads(file.read_bytes()) for file in sorted(source.glob(pattern))}
for file in sorted((state/"playbound-steam-master-prefetched").glob("*.json")):
    record["steam"].setdefault(file.stem,json.loads(file.read_bytes()))
for file in sorted((state/"playbound-steam-master-inventory"/"enriched").glob("*.json")):
    enriched=json.loads(file.read_bytes())
    original=record["steamDepotFiles"].get(file.stem)
    if original and enriched["builds"]==original["builds"] and len(original["files"])==len(enriched["files"]):
        record["steamDepotFiles"][file.stem]=enriched
data=gzip.compress(json.dumps(record,separators=(",",":"),sort_keys=True).encode(),compresslevel=6,mtime=0)
tmp=destination/"server-masters.json.gz.tmp"
tmp.write_bytes(data)
os.chmod(tmp,0o644)
tmp.replace(destination/"server-masters.json.gz")
print("Exported",len(data),"compressed bytes", {key:len(value) for key,value in record.items()})
