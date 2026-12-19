#!/usr/bin/python3
"""Materialize a verified Steam master into a new, empty, unprivileged staging directory."""
import argparse
import hashlib
import importlib.machinery
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tarfile
import tempfile

p=importlib.machinery.SourceFileLoader("catalog","/usr/local/sbin/pb-provision-rogly-master").load_module()
v=importlib.machinery.SourceFileLoader("volume","/usr/local/sbin/pb-rogly-master-volume").load_module()


rooms=importlib.machinery.SourceFileLoader("rooms","/usr/local/sbin/pb-steam-room-package").load_module()

def download(row,output):
    checksum=row["sha256"]
    if not re.fullmatch("[a-f0-9]{64}",checksum) or row["key"]!=f"artifacts/server-masters/v1/steam/{checksum[:2]}/{checksum}":
        raise ValueError("Unrecognized depot object")
    url=v.signed_download(row)
    if any(c in url for c in '"\\\r\n'):
        raise ValueError("Invalid signed URL")
    with output.open("xb") as out:
        subprocess.run(["curl","-q","--config","-","--proto","=https","--fail","--silent","--max-time","3600"],
            input=('url = "'+url+'"\n').encode(),stdout=out,check=True)
    if output.stat().st_size!=row["bytes"] or v.digest(output)!=checksum:
        raise ValueError("Downloading the server master failed integrity verification")


def restore(catalog,name,output):
    if os.getuid()==0:
        raise ValueError("Run as the nonprivileged game-host account")
    if output.exists() or not output.parent.is_dir():
        raise ValueError("Use a new path under an existing staging directory")
    if name in rooms.PACKAGES:
        rooms.check(catalog, name)
    inv=catalog["steamDepotFiles"][name]
    parts=catalog["steamPacks"][name]
    large=catalog["steam"][name]
    if inv["missingDepots"] or inv["divergent"] or inv["builds"]!=parts["builds"] or inv["builds"]!=large["builds"]:
        raise ValueError("The full upstream installation has not been verified")
    rows=inv["files"]
    expected={row[0]:row for row in rows}
    if any(Path(rel).is_absolute() or ".." in Path(rel).parts or str(Path(rel))!=rel for rel in expected):
        raise ValueError("Invalid depot path")
    if shutil.disk_usage(output.parent).free < sum(row[1] for row in rows)+1024**3:
        raise ValueError("Insufficient capacity for this installation")
    small=[row for row in rows if row[1]<8*1024**2]
    with tempfile.TemporaryDirectory(dir=output.parent) as tmp:
        work=Path(tmp)/"game"
        work.mkdir()
        seen=set()
        for pack in parts["files"]:
            packed=Path(tmp)/"batch.tar.gz"
            download(pack,packed)
            allowed={row[0] for row in small[pack["start"]:pack["end"]]}
            with tarfile.open(packed,"r|gz") as archive:
                for member in archive:
                    if member.name not in allowed or member.name in seen or not member.isfile() or member.size!=expected[member.name][1]:
                        raise ValueError("Unexpected file in depot pack")
                    dest=work/member.name
                    dest.parent.mkdir(parents=True,exist_ok=True)
                    with archive.extractfile(member) as src,dest.open("xb") as out:
                        shutil.copyfileobj(src,out)
                    dest.chmod(member.mode & 0o755)
                    seen.add(member.name)
            packed.unlink()
        for asset in large["files"]:
            rel=asset["path"]
            if rel not in expected or rel in seen:
                raise ValueError("Unexpected large file")
            dest=work/rel
            dest.parent.mkdir(parents=True,exist_ok=True)
            download(asset,dest)
            row=expected[rel]
            if len(row)<4:
                raise ValueError("Executable mode metadata is missing")
            dest.chmod(row[3] & 0o755)
            seen.add(rel)
        if seen!=expected.keys():
            raise ValueError("Incomplete server installation")
        for rel, row in expected.items():
            with (work/rel).open("rb") as f:
                if hashlib.file_digest(f,"sha1").hexdigest()!=row[2]:
                    raise ValueError("File differs from the Steam depot")
        steam=work/"steamapps";steam.mkdir(exist_ok=True)
        for filename,build in inv["builds"]:
            match=re.fullmatch(r"appmanifest_(\d+)\.acf",filename)
            depots=inv.get("depots",{}).get(filename)
            if not match or not build.isdigit() or not depots:
                raise ValueError("Missing Steam installation metadata")
            lines=['"AppState"','{',f'"appid" "{match[1]}"',f'"buildid" "{build}"','"StateFlags" "4"','"InstalledDepots"','{']
            for depot,manifest in depots.items():
                if not depot.isdigit() or not manifest.isdigit():
                    raise ValueError("Invalid depot identity")
                lines.extend([f'"{depot}"','{',f'"manifest" "{manifest}"','}'])
            (steam/filename).write_text("\n".join([*lines,'}','}'])+"\n")
        work.rename(output)


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("catalog_sha256");parser.add_argument("installation");parser.add_argument("destination",type=Path)
    parser.add_argument("--room-profile",type=Path,help="Write a separate SHA-256 inventory for isolated room review")
    args=parser.parse_args()
    if args.room_profile and args.installation not in rooms.PACKAGES:
        parser.error("Unsupported room package")
    catalog = p.fetch_catalog(args.catalog_sha256)
    restore(catalog, args.installation, args.destination)
    if args.room_profile:
        profile = rooms.room_profile(args.destination.resolve(), args.installation,
                                     catalog["steamDepotFiles"][args.installation]["files"])
        with args.room_profile.open("xb") as output:
            output.write(profile)
        print(args.installation, hashlib.sha256(profile).hexdigest())
