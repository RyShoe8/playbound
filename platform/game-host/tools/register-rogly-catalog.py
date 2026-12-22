#!/usr/bin/python3
"""Choose the approved private master catalog on a PlayBound game host."""
import argparse
import importlib.machinery
import json
from pathlib import Path
import re

p=importlib.machinery.SourceFileLoader("catalog","/usr/local/sbin/pb-provision-rogly-master").load_module()
rooms=importlib.machinery.SourceFileLoader("rooms","/usr/local/sbin/pb-steam-room-package").load_module()
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument("sha256")
parser.add_argument("--isolated",action="store_true",help="Register on-demand mounts for missing isolated publications")
args=parser.parse_args()
catalog=p.fetch_catalog(args.sha256)
games={}
sizes={}
steamBuilds={}
for key,inv in catalog["steamDepotFiles"].items():
    if not re.fullmatch("[a-z0-9][a-z0-9-]+",key):
        continue
    small=catalog["steamPacks"].get(key,{})
    large=catalog["steam"].get(key,{})
    if (inv["missingDepots"] or inv["divergent"] or not inv.get("depots") or not inv["files"] or
        inv["builds"]!=small.get("builds") or inv["builds"]!=large.get("builds") or
        any(len(row)<4 for row in inv["files"])):
        continue
    small_count=sum(1 for row in inv["files"] if row[1]<8*1024**2)
    if sum(r["end"]-r["start"] for r in small["files"])!=small_count or len(large["files"])!=len(inv["files"])-small_count:
        continue
    # Only complete dedicated installations are candidates for provisioning.
    # A Steam tools depot without the game runtime is insufficient.
    if key in ("risk-of-rain-2","starbound"):
        continue
    if key in rooms.PACKAGES:
        try:
            rooms.check(catalog, key)
        except (ValueError, TypeError, KeyError, AttributeError) as exc:
            print(f"Skipping invalid dedicated master {key}: {exc}")
            continue
    games[key]="steam"
    sizes[key]=sum(row[1] for row in inv["files"])
    # Preserve the signed catalog's build identity for metadata-only daily
    # checks. A tool or dependency depot must never stand in for the server.
    steamBuilds[key]={manifest:build for manifest,build in inv["builds"]
        if re.fullmatch(r"appmanifest_[0-9]+\.acf",manifest) and re.fullmatch(r"[0-9]{1,20}",build)}
for key in ("arma-3","star-wars-jedi-knight-ii","unreal-tournament","openspades","fistful-of-frags","no-more-room-in-hell","barotrauma","vintage-story","sonic-robo-blast-2-kart","soldier-of-fortune-platinum-edition","quake-ii-original",
            "openra","factorio","combined-arms","crystallized-nexus","earth-2140-trilogy","openhv","romanovs-vengeance","tiberian-dawn-hd"):
    if "portable-"+key in catalog["portableInventory"]:
        games.setdefault(key,"portable")
if args.isolated:
    for name in sorted(catalog["isolated"]):
        if not (Path("/usr/local/libexec")/name).exists():
            p.provision(catalog,name,False)
directory=Path("/etc/playbound-master-catalog")
directory.mkdir(mode=0o755,exist_ok=True)
tmp=directory/"approved.tmp"
tmp.write_text(json.dumps(dict(sha256=args.sha256,games=games,bytes=sizes,steamBuilds=steamBuilds,media=[g for g in ("goldeneye-source","open-fortress") if "portable-"+g+"-media" in catalog["portableInventory"]])))
tmp.chmod(0o644)
tmp.replace(directory/"approved.json")
print("Approved verified on-demand installations:",", ".join(sorted(games)))
