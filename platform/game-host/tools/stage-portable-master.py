#!/usr/bin/python3
"""Build a private staging tree from reviewed server distribution files only."""
import gzip
import hashlib
import json
import os
from pathlib import Path
import re
import runpy
import shutil
import sys
import subprocess

SOURCE=Path("/opt/playbound-host/games")
STAGE=Path("/var/lib/playbound-portable-master-stage")
PROFILES=Path("/usr/local/libexec")
patterns={
    "vintage-story":r"(?:Vintagestory[\w.]*(?:dll|pdb|xml|json)|VintagestoryServer|assets/.+|Lib/[\w.+-]+|Mods/(?:VS(?:CreativeMod|Essentials|SurvivalMod)\.(?:dll|pdb)|do_not_add_mods_here\.txt)|credits\.txt|server\.sh)",
    "sonic-robo-blast-2-kart":r"(?:srb2kart|srb2\.srb|mdls\.dat|[\w-]+\.kart|(?:README|LICENSE[-\w]*|HISTORY)\.txt|mdls/[\w./-]+\.(?:png|md3|md2))",
    "soldier-of-fortune-platinum-edition":r"(?:openMerc(?:-ded)?|openMERC\.sh|(?:OMsnd|ref_gl3|ref_gles3)\.so|base/(?:pak[0-9]+|gs)\.pak|openmerc/(?:gamex86\.so|player\.so|zz_openmerc\.pak|README\.txt|THIRD_PARTY\.md|LICENSE|lib/(?:libSDL3\.so\.0|libopenal\.so\.1|[\w.-]+\.txt))|win107f/(?:[\w.-]+\.(?:dll|exe)|base/(?:[\w.-]+\.dll|(?:pak[0-9]+|gs)\.pak)))",
    "quake-ii-original":r"(?:q2ded|baseq2/(?:game\.so|pak[0-9]+\.pak))",
    "chris-sawyers-locomotion":r"(?:openloco\.zip|bin/OpenLoco|share/(?:openloco|applications|icons|OpenLoco)/.+)",
    "freedoom":r"(?:freedoom[12]\.wad|libfmodex64-[\d.]+\.so|liboutput_sdl\.so|odasrv|skulltag_actors\.pk3|zandronum|zandronum\.pk3)",
    "open-fortress-media":r"openfortress-4ac3451e099e8057af5e5ebe765c3b90fb5e6afdaeedaeb9d7a0ea47eb609b1e\.7z",
    "goldeneye-source-media":r"goldeneye-79643189e9d6549e13ed9545d2277cb34bac05fff645d44d9de1f0ab030610d3\.7z",
}
# These releases ship as self-contained AppImages. Reuse the game-host's
# pinned verifier and include only its executable and optional release record.
app_images = {
    "combined-arms": ("OpenRA.Server", ".pb-combined-arms-release.json"),
    "crystallized-nexus": ("OpenRA.Server", ".pb-cn-release.json"),
    "earth-2140-trilogy": ("OpenE2140", ".pb-opene2140-release.json"),
    "openhv": ("OpenHV.Server", ".pb-openhv-release.json"),
    "romanovs-vengeance": ("OpenRA.Server", ".pb-rv-release.json"),
    "tiberian-dawn-hd": ("OpenRA.Server", ".pb-tdhd-release.json"),
}
for slug, names in app_images.items():
    patterns[slug] = "(?:" + "|".join(re.escape(name) for name in names) + ")"

def verify_game(directory, game):
    subprocess.run(["node", "--input-type=module", "-e",
                    'import {verifyInstallation} from "./installationTargets.js";'
                    'verifyInstallation(process.argv[1], process.argv[2]);',
                    str(directory), game], cwd="/opt/playbound-host/agent", check=True)

pinned={"assaultcube":"assaultcube","hurry-curry":"hurry"}

release_manifests = {"openra": ".pb-openra-manifest.json", "factorio": ".pb-factorio-release.json"}

def copy_manifest_release(game, root, target):
    marker = release_manifests[game]
    record = (root / marker).read_bytes()
    files = json.loads(record)["files"]
    layout_file = Path("/etc/playbound-master-layouts") / (game + ".json")
    layout = {r["path"]: r for r in json.loads(layout_file.read_bytes())["files"]}
    publication = {"openra": "playbound-isolated-openra-data-v1",
                   "factorio": "playbound-isolated-factorio-data-v1"}[game]
    with gzip.open("/var/lib/playbound-master-catalog/server-masters.json.gz", "rt") as index:
        remote = json.load(index)["isolated"][publication]
    trusted = {row[2] for row in remote["files"].values() if row[2]}
    for rel, entry in files.items():
        expected = entry if isinstance(entry, str) else entry["sha256"]
        if Path(rel).is_absolute() or any(part in (".", "..", "") for part in rel.split("/")):
            raise ValueError("Invalid release manifest path")
        if game == "openra" and expected not in trusted and rel != "run-server":
            raise ValueError("OpenRA file is outside its reviewed distribution")
        if game == "factorio" and not (rel.startswith("data/") or rel in ("config-path.cfg", "bin/x64/factorio")):
            raise ValueError("Unexpected Factorio distribution file")
        source = root / rel
        if source.is_file():
            mode = source.stat().st_mode
        else:
            row = layout[rel]
            if row["source"] != publication or row["sha256"] != expected:
                raise ValueError("Cold source differs from release")
            parent = PROFILES / publication
            source = parent / row["sourcePath"]
            if parent not in source.resolve().parents:
                raise ValueError("Cold source escaped its publication")
            mode = row["mode"]
        if source.resolve() != source or not source.is_file():
            raise ValueError("Unreviewed file type")
        destination = target / rel
        destination.parent.mkdir(parents=True, exist_ok=True)
        with source.open("rb") as src, destination.open("xb") as dst:
            shutil.copyfileobj(src, dst, 1024**2)
        with destination.open("rb") as src:
            if hashlib.file_digest(src, "sha256").hexdigest() != expected:
                raise ValueError("Release file changed: " + rel)
        destination.chmod(0o555 if mode & 0o111 else 0o444)
    (target / marker).write_bytes(record)
    (target / marker).chmod(0o444)
    verify_game(target, game)
    return [{"path": rel, "bytes": (target/rel).stat().st_size,
             "sha256": val if isinstance(val, str) else val["sha256"]} for rel, val in files.items()] + [
             {"path": marker, "bytes": len(record), "sha256": hashlib.sha256(record).hexdigest()}]

def stage_vanilla_steam(game, source):
    # Use only anonymous, fresh vendor depots to fill a missing stock build.
    if game != "barotrauma" or source.resolve() != source:
        raise ValueError("Unsupported stock installation")
    planner = Path(__file__).with_name("steam-master-inventory.py")
    inventory = runpy.run_path(str(planner))["plan"](source)
    if not inventory or inventory["missingDepots"] or inventory["divergent"]:
        raise ValueError("Vendor installation is incomplete")
    target = STAGE / ("portable-" + game)
    target.mkdir(mode=0o700)
    rows = []
    for rel, size, upstream, mode in inventory["files"]:
        file = target / rel
        file.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source/rel, file)
        with file.open("rb") as content:
            if hashlib.file_digest(content, "sha1").hexdigest() != upstream:
                raise ValueError("Vendor source changed: " + rel)
        file.chmod(0o555 if mode & 0o111 else 0o444)
        with file.open("rb") as content:
            rows.append(dict(path=rel, bytes=size, sha256=hashlib.file_digest(content, "sha256").hexdigest()))
    for filename, build in inventory["builds"]:
        if filename != "appmanifest_1026340.acf" or not build.isdigit():
            raise ValueError("Wrong app or build")
        lines = ['"AppState"', '{', '"appid" "1026340"', '"StateFlags" "4"',
                 f'"buildid" "{build}"', '"InstalledDepots"', '{']
        for depot, manifest in inventory["depots"][filename].items():
            if not depot.isdigit() or not manifest.isdigit():
                raise ValueError("Invalid depot identity")
            lines.extend([f'"{depot}"', '{', f'"manifest" "{manifest}"', '}'])
        data = ("\\n".join(lines + ['}', '}']) + "\\n").encode()
        rel = "steamapps/" + filename
        (target / "steamapps").mkdir(exist_ok=True)
        (target / rel).write_bytes(data)
        (target / rel).chmod(0o444)
        rows.append(dict(path=rel, bytes=len(data), sha256=hashlib.sha256(data).hexdigest()))
    verify_game(target, game)
    finish_stage(target, game, rows)

def stage(game):
    root=SOURCE/(".pb-artifact-cache" if game.endswith("-media") else game)
    if game in app_images:
        verify_game(root, game)
    profile={}
    if game in pinned:
        reference=json.loads((PROFILES/("playbound-customer-"+pinned[game]+"-assets.json")).read_bytes())
        base="data/" if game=="hurry-curry" else ""
        profile={base+f["path"]:f for f in reference["files"]}
    target=STAGE/("portable-"+game)
    target.mkdir(mode=0o700)
    rows=copy_manifest_release(game, root, target) if game in release_manifests else []
    for file in (() if game in release_manifests else root.rglob("*")):
        rel=file.relative_to(root).as_posix()
        if not file.is_file() or file.resolve()!=file:
            continue
        if rel not in profile and (game not in patterns or not re.fullmatch(patterns[game],rel,flags=re.I)):
            continue
        dest=target/rel
        dest.parent.mkdir(mode=0o755,parents=True,exist_ok=True)
        sha=hashlib.sha256()
        with file.open("rb") as src,dest.open("xb") as out:
            while data:=src.read(1024**2):
                sha.update(data);out.write(data)
        digest=sha.hexdigest()
        if rel in profile and digest!=profile[rel]["sha256"]:
            raise ValueError("Reviewed source changed: "+rel)
        if game.endswith("-media") and digest not in rel:
            raise ValueError("Installer differs from pinned release")
        dest.chmod(0o555 if file.stat().st_mode&0o111 else 0o444)
        rows.append(dict(path=rel,bytes=dest.stat().st_size,sha256=digest))
    if not rows or not set(profile).issubset(r["path"] for r in rows):
        raise ValueError("Missing reviewed files for "+game)
    if game in app_images:
        verify_game(target, game)
    finish_stage(target, game, rows)


def finish_stage(target, game, rows):
    marker=target/"profile.json"
    marker.write_text(json.dumps({"game":game,"files":sorted(rows,key=lambda r:r["path"])},sort_keys=True))
    marker.chmod(0o444)
    for d in [target,*target.rglob("*")]:
        if d.is_dir():
            d.chmod(0o555)
    print(game,len(rows),sum(r["bytes"] for r in rows),flush=True)

if __name__=="__main__":
    if sys.argv[1:2] == ["--steam-vendor"] and len(sys.argv) == 4:
        stage_vanilla_steam(sys.argv[2], Path(sys.argv[3]))
        sys.exit(0)
    for game in (sys.argv[1:] or [*patterns,*pinned,*release_manifests]):
        if game not in patterns and game not in pinned and game not in release_manifests:
            raise ValueError("Unknown portable game")
        stage(game)
