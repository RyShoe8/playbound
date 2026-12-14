#!/usr/bin/python3
"""Restore reviewed legacy server distributions or installer media into a fresh local cache."""
import argparse
import importlib.machinery
import json
import os
from pathlib import Path
import re
import tempfile

p=importlib.machinery.SourceFileLoader("catalog","/usr/local/sbin/pb-provision-rogly-master").load_module()
v=importlib.machinery.SourceFileLoader("volume","/usr/local/sbin/pb-rogly-master-volume").load_module()

if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("catalog_sha256");parser.add_argument("name");parser.add_argument("destination",type=Path)
    a=parser.parse_args()
    if os.getuid()==0 or not re.fullmatch("portable-[a-z0-9-]+",a.name):
        raise ValueError("Use the game-host account and a named portable master")
    dest=a.destination.absolute()
    if dest.exists() or dest.parent.resolve()!=dest.parent or not dest.parent.is_dir():
        raise ValueError("Choose a new destination under a real existing directory")
    catalog=p.fetch_catalog(a.catalog_sha256)
    item=catalog["portableInventory"][a.name]
    if not re.fullmatch(r"artifacts/server-masters/v1/portable/"+a.name+r"/[a-f0-9]{64}/linux\.tar\.zst",item["key"]):
        raise ValueError("Unexpected archive identity")
    with tempfile.TemporaryDirectory(dir=dest.parent) as tmp:
        v.REGISTRY=Path(tmp)/"registry"; v.REGISTRY.mkdir()
        v.CACHE=Path(tmp)/"cache"
        (v.REGISTRY/(a.name+".json")).write_text(json.dumps(item))
        v.restore(a.name)
        tree=v.CACHE/a.name
        tree.chmod(0o755)
        # The packer's inventory belongs to the archive. Updaters expect
        # the original game directory to contain only publisher files.
        (tree/"profile.json").unlink()
        tree.rename(dest)
    print("Verified and restored",a.name)
