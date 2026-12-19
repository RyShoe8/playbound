#!/usr/bin/python3
"""Provision a named, version-pinned PlayBound runtime on a new game-host node."""
import argparse
import gzip
import hashlib
import io
import json
import os
from pathlib import Path
import re
import subprocess
import urllib.parse
import urllib.request

def fetch_catalog(digest):
    if not re.fullmatch(r"[a-f0-9]{64}",digest):
        raise ValueError("Invalid catalog checksum")
    key=f"artifacts/server-masters/v1/catalog/{digest}/server-masters.json.gz"
    req=urllib.request.Request("https://playbound.club/api/internal/archive-transfer",
        data=json.dumps({"action":"get","key":key}).encode(),headers={"Content-Type":"application/json",
        "Authorization":"Bearer "+os.environ["GAME_HOST_SECRET"]})
    with urllib.request.urlopen(req,timeout=60) as res:
        signed=json.load(res)
    url=signed["url"]
    loc=urllib.parse.urlsplit(url)
    if (loc.scheme,loc.netloc)!=("https","s3.rogly.net") or any(c in url for c in '"\\\r\n'):
        raise ValueError("Invalid storage origin")
    if not 0<signed["sizeBytes"]<=64*1024**2:
        raise ValueError("Unexpected catalog size")
    data=subprocess.run(["curl","-q","--config","-","--proto","=https","--fail","--silent","--max-time","180"],
        input=('url = "'+url+'"\n').encode(),stdout=subprocess.PIPE,check=True).stdout
    if len(data)!=signed["sizeBytes"] or hashlib.sha256(data).hexdigest()!=digest:
        raise ValueError("Catalog verification failed")
    with gzip.GzipFile(fileobj=io.BytesIO(data)) as packed:
        plain=packed.read(256*1024**2+1)
    if len(plain)>256*1024**2:
        raise ValueError("Uncompressed catalog exceeds limit")
    return json.loads(plain)

def provision(catalog,name,verify_only):
    if not re.fullmatch(r"playbound-isolated-[a-z0-9-]+",name):
        raise ValueError("Invalid runtime name")
    if name == "playbound-isolated-arma-3-data-v1":
        # The private volume and the host cache share one immutable publisher
        # object. Permit only this reviewed inventory, never arbitrary portable media.
        item=catalog["portableInventory"]["portable-arma-3"]
        pin="2a0397af2d343badf97940a2b1ba11ef8dcd53bfb76692b1ce58bf832d18b7ae"
        if (item["key"] != "artifacts/server-masters/v1/portable/portable-arma-3/"+pin+"/linux.tar.zst"
                or item["sha256"] != "74476e115304490df2dc6f9afa09c216ed283484b471bde34d4f47b2295f8a47"
                or item["bytes"] != 2785164305 or item["files"]["profile.json"] != [0o444,135485,pin]
                or item["files"]["arma3server_x64"][0] != 0o555 or "steamFiles" in item):
            raise ValueError("Unexpected Arma 3 server master")
    else:
        item=catalog["isolated"][name]
    if name != "playbound-isolated-arma-3-data-v1" and not re.fullmatch(r"artifacts/server-masters/v1/isolated/"+name+r"/[a-f0-9]{64}/linux\.tar\.zst",item["key"]):
        raise ValueError("Invalid runtime object")
    for rel,(mode,size,digest) in item["files"].items():
        if rel!="." and (Path(rel).is_absolute() or ".." in Path(rel).parts or str(Path(rel))!=rel):
            raise ValueError("Unsafe file path")
        if mode & ~0o755 or (size is not None and (size<0 or not re.fullmatch(r"[a-f0-9]{64}",digest))):
            raise ValueError("Invalid published file")
    if verify_only:
        print("Verified",name,len(item["files"]),"entries")
        return
    registry=Path("/etc/playbound-master-volumes")
    registry.mkdir(mode=0o700,exist_ok=True)
    marker=registry/(name+".json")
    if marker.exists():
        if json.loads(marker.read_bytes())!=item:
            raise ValueError("Existing publication differs")
    else:
        with marker.open("x") as out:
            json.dump(item,out)
    subprocess.run(["/usr/local/sbin/pb-rogly-master-cache","provision",name],check=True)

if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("catalog_sha256")
    parser.add_argument("runtime")
    parser.add_argument("--verify-only",action="store_true")
    args=parser.parse_args()
    provision(fetch_catalog(args.catalog_sha256),args.runtime,args.verify_only)
