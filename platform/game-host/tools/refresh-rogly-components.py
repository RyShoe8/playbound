#!/usr/bin/python3
"""Approve a new component receipt only if the installed file matches the verified Rogly object."""
import hashlib
import json
from pathlib import Path
import re

targets={
 "mindustry":"server-release.jar","openhv":"OpenHV.Server","hypersomnia":"Hypersomnia-Headless.AppImage",
 "hurry-curry":"hurrycurry-server","ysoccer":"ysoccer-server.jar","triplea":"bin/game-headless.jar",
 "xonotic":"xonotic-linux64-dedicated","flightgear":"fgms","red-eclipse":"redeclipse_server_linux",
 "re-volt-rvgl":"rvgl.64","battlefield-1942-anthology":"bf1942_lnxded.static","morrowind":"tes3mp-server.x86_64","freedoom":"zandronum-server"}
registry=Path("/etc/playbound-server-masters")
registry.mkdir(mode=0o755,exist_ok=True)
for slug,rel in targets.items():
    file=Path("/opt/playbound-host/games") / slug / rel
    src=Path("/var/lib/playbound-master-receipts")/("component-"+slug+".json")
    if not file.is_file() or not src.is_file() or file.resolve()!=file:
        continue
    r=json.loads(src.read_bytes())
    if r.get("verified") is not True or r["slug"]!=slug or r["relative"]!=rel or not re.fullmatch("[a-f0-9]{64}",r["sha256"]):
        raise ValueError("Invalid component registration")
    if r["key"]!=f"artifacts/server-masters/v1/{slug}/{r['sha256']}/{rel}" or r["bytes"]!=file.stat().st_size:
        continue
    with file.open("rb") as f:
        if hashlib.file_digest(f,"sha256").hexdigest()!=r["sha256"]:
            continue
    target=registry/(slug+".json")
    tmp=target.with_suffix(".tmp")
    tmp.write_text(json.dumps(r))
    tmp.chmod(0o644)
    tmp.replace(target)
