#!/usr/bin/python3
"""Emit validated upstream files from installed Steam depot manifests. Read only."""
import hashlib
import json
from pathlib import Path, PurePosixPath
import re
import struct
import sys

ROOT=Path("/opt/playbound-host/games")
DEPOTS=Path("/var/lib/playbound-host/Steam/depotcache")


DIRECTORY=64
EMPTY=hashlib.sha1().digest()


def varint(buf, offset):
    n=0
    for shift in range(0,70,7):
        b=buf[offset]; offset+=1
        n|=(b&127)<<shift
        if b<128:
            return n,offset
    raise ValueError("Invalid manifest integer")


def fields(buf):
    i=0
    while i<len(buf):
        tag,i=varint(buf,i)
        wire=tag&7
        if wire==0:
            val,i=varint(buf,i)
        elif wire==2:
            size,i=varint(buf,i)
            val=buf[i:i+size]
            if len(val)!=size:
                raise ValueError("Incomplete depot manifest")
            i+=size
        elif wire in (1,5):
            size=8 if wire==1 else 4
            val=buf[i:i+size]; i+=size
        else:
            raise ValueError("Unrecognized depot manifest")
        yield tag>>3,val


def read_manifest(path):
    with path.open("rb") as f:
        magic,size=struct.unpack("<II",f.read(8))
        if magic!=0x71f617d0 or size>200_000_000:
            raise ValueError("Unsupported depot format")
        payload=f.read(size)
    for number,mapping in fields(payload):
        if number!=1:
            continue
        info=dict((k,v) for k,v in fields(mapping) if k<=7)
        if not isinstance(info.get(5),bytes) or len(info[5])!=20:
            continue
        if info[5]==bytes(20):
            # Folders and links have no content hash. Neither do empty files, and
            # some servers refuse to start without theirs.
            if info.get(2,0) or info.get(3,0) & DIRECTORY or info.get(7):
                continue
            info[5]=EMPTY
        rel=info[1].decode().replace("\\","/")
        if ".." in PurePosixPath(rel).parts or rel.startswith("/") or any(ord(c)<32 for c in rel):
            raise ValueError("Invalid depot path")
        yield rel,info.get(2,0),info[5].hex()


def plan(folder, cached=None):
    steam=folder/"steamapps"
    manifests=sorted(steam.glob("appmanifest_*.acf"))
    fingerprint=hashlib.sha256()
    for f in manifests:
        text=f.read_text()
        fingerprint.update(f.name.encode())
        for name,value in re.findall(r'"(buildid|manifest)"\s*"(\d+)"',text,re.I):
            fingerprint.update((name.lower()+":"+value+"\n").encode())
    identity=fingerprint.hexdigest()
    if cached and cached.get("depotIdentity")==identity and not cached.get("missingDepots"):
        return None
    content={}
    absent=[]
    builds=[]
    depots={}
    for acf in manifests:
        data=acf.read_text()
        section=re.search(r'"InstalledDepots"\s*\{(.*?)(?=\n\s*\}\s*\n\s*(?:"\w+"\s*\{|\}))',data,re.S)
        if not section:
            continue
        build=re.search(r'"buildid"\s*"(\d+)"',data,re.I)
        builds.append([acf.name,build[1] if build else None])
        # Match directly within the InstalledDepots section using brace depth.
        block=data[section.start():]
        start=block.index("{")
        depth=1; pos=start+1
        while depth:
            depth+=(block[pos]=="{")-(block[pos]=="}"); pos+=1
        for depot,manifest in re.findall(r'"(\d+)"\s*\{\s*"manifest"\s*"(\d+)"',block[start:pos]):
            depots.setdefault(acf.name,{})[depot]=manifest
            p=DEPOTS/f"{depot}_{manifest}.manifest"
            if not p.is_file():
                absent.append(depot); continue
            for rel,size,sha in read_manifest(p):
                content.setdefault(rel,set()).add((size,sha))
    if not content:
        return
    verified=[]
    discrepancy=0
    for rel,known in sorted(content.items()):
        f=folder/rel
        if (0,EMPTY.hex()) in known and not f.exists():
            # Installations restored from an older archive never got their empty files.
            continue
        if f.resolve()!=f or not f.is_file() or f.stat().st_size not in {n for n,_ in known}:
            discrepancy+=1;continue
        with f.open("rb") as stream:
            actual=hashlib.file_digest(stream,"sha1").hexdigest()
        size=f.stat().st_size
        if (size,actual) in known:
            verified.append([rel,size,actual,f.stat().st_mode & 0o777])
        else:
            discrepancy+=1
    return dict(directory=folder.name,depotIdentity=identity,depots=depots,builds=builds,missingDepots=absent,divergent=discrepancy,files=verified)


if __name__=="__main__":
    out=Path(sys.argv[1])
    for folder in sorted(ROOT.iterdir()):
        if folder.resolve()!=folder or not folder.is_dir() or folder.name.startswith(".") and not folder.name.startswith(".pb-rollback-"):
            continue
        dst=out/(folder.name+".json")
        cached=json.loads(dst.read_bytes()) if dst.is_file() else None
        enriched=out/"enriched"/dst.name
        if cached and not cached.get("depotIdentity") and enriched.is_file():
            candidate=json.loads(enriched.read_bytes())
            if candidate["builds"]==cached["builds"] and len(candidate["files"])==len(cached["files"]):
                cached=candidate
                tmp=dst.with_suffix(".tmp")
                tmp.write_text(json.dumps(cached,separators=(",",":")))
                tmp.replace(dst)
        result=plan(folder,cached)
        if result:
            dst=out/(folder.name+".json")
            tmp=dst.with_suffix(".tmp")
            tmp.write_text(json.dumps(result,separators=(",",":")))
            tmp.replace(dst)
            print(folder.name,len(result["files"]),sum(f[1] for f in result["files"]),result["divergent"],result["missingDepots"],flush=True)
