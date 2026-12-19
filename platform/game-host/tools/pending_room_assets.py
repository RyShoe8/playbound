"""Offline room preparation only. No listeners, game execution or changes to a shared install."""
import hashlib
import ipaddress
import json
import re
import secrets
import stat
import subprocess
import zipfile
from pathlib import Path

ERUPE_HASH = "bff43625e6685e6d0ad6565b57bedefe224268eb6145a2db16f6b82131614df5"
SCHEMA_HASH = "8d10a0c58f6b402150c0da6eed70f5948e3ae36f63a1d44404ebc4c0ece06de2"
# Observed hash, not a publisher signature or permission to redistribute.
QUEST_HASH = "347e606fe299bbaef3eedaf1c573eae0d8555b7357960002c29a3f0d0fd594b2"
RX_HASH = "876df509541f9c90fc5e86083350545f35967d140ed378b0ecfb23efbc0cb778"


def verify(file, digest):
    info = file.lstat()
    if not stat.S_ISREG(info.st_mode) or file.resolve() != file.absolute():
        raise ValueError("Not a regular asset: " + file.name)
    with file.open("rb") as stream:
        if hashlib.file_digest(stream, "sha256").hexdigest() != digest.lower():
            raise ValueError("Unexpected asset digest: " + file.name)


def check_erupe(root):
    release = root / "erupe-Linux-amd64.zip"
    verify(release, ERUPE_HASH)
    verify(root / "SCHEMA.sql", SCHEMA_HASH)
    quests = root / "quests.7z"
    verify(quests, QUEST_HASH)
    subprocess.run(["7z", "t", str(quests.absolute())], check=True,
                   stdout=subprocess.DEVNULL, timeout=90)
    with zipfile.ZipFile(release) as archive:
        if archive.testzip() or archive.read("erupe-ce")[:4] != b"\x7fELF":
            raise ValueError("Incomplete Erupe Linux package")
        return json.loads(archive.read("config.reference.json"))


def bounded(value, maximum):
    if type(value) is not int or not 2 <= value <= maximum:
        raise ValueError("Invalid slot count")
    return value


def frontier_config(reference, room_id, slots, *, endpoint=None):
    """Only operator-assigned IPv4 addresses and three TCP leases are accepted."""
    host, sign, entrance, channel = "127.0.0.1", 53312, 53310, 54001
    if endpoint is not None:
        host, sign, entrance, channel = endpoint
        ip = ipaddress.IPv4Address(host)
        if not isinstance(host, str) or ip.is_loopback or ip.is_multicast or ip.is_unspecified or ip.is_link_local or ip.is_reserved:
            raise ValueError("Invalid room address")
        ports = (sign, entrance, channel)
        if any(type(n) is not int or not 1024 <= n <= 65535 or n == 5432 for n in ports) or len(set(ports)) != 3:
            raise ValueError("Invalid Frontier port lease")
    if not re.fullmatch("[a-f0-9]{24}", room_id):
        raise ValueError("Invalid server identity")
    cfg = json.loads(json.dumps(reference))
    key = "mhf_" + room_id
    cfg.update(Host=host, ClientMode="ZZ", AutoCreateAccount=False,
               DisableSaveIntegrityCheck=False, DeleteOnSaveCorruption=False,
               Database=dict(Host="127.0.0.1", Port=5432, Database=key, User=key,
                             Password=secrets.token_hex(32)))
    for service in ["Capture", "Screenshots", "API", "Discord"]:
        cfg[service]["Enabled"] = False
    cfg["DebugOptions"].update(CleanDB=False, DisableTokenCheck=False)
    cfg["Sign"].update(Enabled=True, Port=sign)
    cfg["Channel"]["Enabled"] = True
    cfg["Entrance"].update(Enabled=True, Port=entrance)
    for cmd in cfg.get("Commands", []):
        if cmd["Name"] not in ("Help", "Playtime", "Language", "Timer", "Raviente"):
            cmd["Enabled"] = False
    world = next((w for w in cfg["Entrance"]["Entries"] if w.get("Type") == 1), None)
    if world is None:
        raise ValueError("Missing normal world")
    world.update(Name="PlayBound", IP=host,
                 Channels=[dict(Port=channel, Enabled=True, MaxPlayers=bounded(slots, 32))])
    cfg["Entrance"]["Entries"] = [world]
    return cfg


def check_renegade(root, portable=None):
    verify(root / "manifest.json", RX_HASH)
    assets = {}
    hashes = {}
    for item in json.loads((root / "manifest.json").read_bytes()):
        name = item["Path"].replace("\\", "/")
        if name in assets or any(part in ("", ".", "..") or ":" in part for part in name.split("/")):
            raise ValueError("Bad package member")
        if portable is not None and (not name.startswith(("Binaries/Win64/", "Engine/", "UDKGame/"))
                                     or name.startswith("UDKGame/Movies/")):
            continue
        file = (portable if portable is not None else root / "server") / name
        verify(file, item["NewHash"])
        assets[name] = file
        hashes[name] = item["NewHash"].lower()
    if portable is not None:
        rows = [dict(path=n, bytes=f.stat().st_size, sha256=hashes[n]) for n, f in sorted(assets.items())]
        expected = json.dumps(dict(game="renegade-x-staging", files=rows), sort_keys=True).encode()
        verify(portable / "profile.json", hashlib.sha256(expected).hexdigest())
        for file in portable.rglob("*"):
            if file.is_symlink() or (not file.is_dir() and file != portable / "profile.json"
                                     and file.relative_to(portable).as_posix() not in assets):
                raise ValueError("Unlisted portable asset")
    return assets


def renegade_plan(assets, mission, slots, name="PlayBound"):
    """Only use verified stock maps. Write the INIs into a private overlay."""
    if not re.fullmatch("CNC-[A-Za-z0-9_-]+", mission):
        raise ValueError("Invalid map")
    if "UDKGame/CookedPC/Maps/RenX/" + mission + ".udk" not in assets:
        raise ValueError("Missing map")
    binary = "Binaries/Win64/UDK.exe"
    if binary not in assets:
        raise ValueError("Missing server executable")
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9 _.-]{0,39}", name):
        raise ValueError("Invalid room name")
    slots = bounded(slots, 8)
    configs = {}
    for config_name, values in [
        ("DefaultRenegadeX", {"bEnableRcon": "False", "bLogRcon": "False"}),
        ("DefaultGame", {"MaxPlayers": str(slots), "MaxSpectators": "0", "ServerName": name}),
        ("DefaultEngine", {"bSerializeStartupPackagesFromMemory": "false", "QueryPort": "27777"}),
    ]:
        rel = "UDKGame/Config/" + config_name + ".ini"
        data = assets[rel].read_bytes()
        for key, value in values.items():
            data, count = re.subn(rb"(?im)^" + key.encode() + rb"=[^\r\n]*",
                                  (key + "=" + value).encode(), data)
            if count != 1:
                raise ValueError("Unexpected INI layout: " + key)
        if config_name == "DefaultRenegadeX":
            data, count = re.subn(rb"(?im)^(\[RenX_Game\.Rx_Rcon_Out\]\r?\n)Address=[^\r\n]*\r?\nPort=[0-9]+",
                                  rb"\1Address=\r\nPort=0", data)
            if count != 1:
                raise ValueError("Unexpected outbound console layout")
        if config_name == "DefaultEngine":
            if data.count(b"[URL]") != 1 or re.search(rb"(?im)^(?:Peer)?Port=", data):
                raise ValueError("Unexpected URL port overrides")
            data = data.replace(b"[URL]", b"[URL]\r\nPort=27775\r\nPeerPort=27776")
        configs[rel] = data
    # Namespace-local ports. No host port or public firewall allocation.
    return ["wine", binary, "server", f"{mission}?Game=RenX_Game.Rx_Game?MaxPlayers={slots}?bIsLanMatch=true",
            "-port=27775", "-unattended", "-nullrhi", "-seekfreeloading", "-nosound", "-nosplash", "-log"], configs


OPENJK_HASH = "12d7a30b49cf71607f09bd91e0d85750a37fc9484fca456a2744b1d6d747f45f"


def verify_openjk_engine(root):
    import tarfile
    archive = root / "openjk.tar.gz"
    verify(archive, OPENJK_HASH)
    with tarfile.open(archive) as release:
        for name in ("openjkded.x86_64", "base/jampgamex86_64.so"):
            member = release.getmember(name)
            if not member.isfile():
                raise ValueError("Missing dedicated runtime")
            with release.extractfile(member) as stream:
                verify(root / name, hashlib.file_digest(stream, "sha256").hexdigest())


def check_openjk(root):
    verify_openjk_engine(root)
    return "mp/ffa1" in academy_maps(root)


def academy_maps(root):
    # Outcast has an assets5 pack instead of Academy's assets3.
    files = [root / "base" / f"assets{i}.pk3" for i in range(4)]
    if any(not f.is_file() for f in files):
        return set()
    maps = set()
    default = False
    for file in files:
        if file.resolve() != file.absolute():
            raise ValueError("Unexpected asset path")
        with zipfile.ZipFile(file) as archive:
            entries = archive.infolist()
            if not entries or sum(e.file_size for e in entries) > 8 * 1024**3:
                raise ValueError("Empty or oversized Academy pack")
            for entry in entries:
                name = entry.filename.lower().replace(chr(92), "/")
                if name.startswith("/") or ".." in name.split("/") or ":" in name or entry.flag_bits & 1:
                    raise ValueError("Unexpected Academy pack member")
                if name == "default.cfg" and entry.file_size:
                    default = True
                if re.fullmatch(r"maps/mp/[a-z0-9_]+[.]bsp", name) and entry.file_size:
                    with archive.open(entry) as stream:
                        if stream.read(8) != b"RBSP" + (1).to_bytes(4, "little"):
                            raise ValueError("Invalid multiplayer map header")
                    maps.add(name[5:-4])
            if archive.testzip() is not None:
                raise ValueError("Corrupt Academy pack")
    return maps if default else set()


def private_overlay(assets, changes, dest):
    """Build only the writable config tree. Bind large content read-only in the room namespace."""
    from tempfile import TemporaryDirectory
    if dest.exists() or dest.parent.resolve() != dest.parent:
        raise ValueError("Require fresh private absolute destination")
    if not set(changes) <= assets.keys():
        raise ValueError("Unknown override")
    with TemporaryDirectory(dir=dest.parent) as temp:
        overlay = Path(temp) / "room"
        overlay.mkdir(mode=0o700)
        (overlay / "Shaders/WorkingDirectory").mkdir(parents=True)
        for name in sorted(assets):
            if name.startswith("Engine/Shaders/"):
                target = overlay / name.removeprefix("Engine/")
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(assets[name].read_bytes())
                continue
            if name == "UDKGame/Cloud/CloudStorage.ini":
                (overlay / "UDKGame/Cloud").mkdir(parents=True)
                (overlay / name).write_bytes(assets[name].read_bytes())
                continue
            if not name.startswith("UDKGame/Config/"):
                continue
            if not re.fullmatch(r"UDKGame/Config/[A-Za-z0-9_.-]+\.ini", name):
                raise ValueError("Unexpected config name: " + name)
            target = overlay / name
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(changes[name] if name in changes else assets[name].read_bytes())
        (overlay / "UDKGame/Logs").mkdir()
        overlay.rename(dest)


def renegade_mounts(master, room):
    """Arguments for a private mount namespace. No writable access to the master."""
    if master.resolve() != master or room.resolve() != room or room == master or master in room.parents or room in master.parents:
        raise ValueError("Expected separate absolute installation and room paths")
    args = []
    # The compiler creates WorkerInputOnly.in under Engine/Shaders.
    # Mount the source read-only and give each room its own scratch tree.
    shaders = room / "shader-work"
    shaders.mkdir(mode=0o700, exist_ok=True)
    if shaders.resolve() != shaders or shaders.stat().st_mode & 0o077:
        raise ValueError("Unsafe shader workspace")
    for relative in ("Binaries", "Engine", "UDKGame/CookedPC", "UDKGame/Localization",
                     "UDKGame/Movies", "UDKGame/Splash"):
        src = master / relative
        if relative == "UDKGame/Movies" and not src.exists() and not src.is_symlink():
            continue
        if src.resolve() != src or not src.is_dir():
            raise ValueError("Missing read-only package directory: " + relative)
        args += ["--ro-bind", str(src), "/game/" + relative]
    source = room / "Shaders"
    if source.resolve() != source or not (source / "WorkingDirectory").is_dir():
        raise ValueError("Missing private shader tree")
    args += ["--ro-bind", str(source), "/game/Engine/Shaders",
             "--bind", str(shaders), "/game/Engine/Shaders/WorkingDirectory"]
    for toc in ("PCTOC.txt", "PCTOC_CHN.txt", "PCTOC_JPN.txt", "PCTOC_KOR.txt"):
        file = master / "UDKGame" / toc
        if file.exists():
            if not file.is_file() or file.resolve() != file:
                raise ValueError("Unexpected table of contents")
            args += ["--ro-bind", str(file), "/game/UDKGame/" + toc]
    for name in ("Config", "Logs", "Cloud"):
        path = room / "UDKGame" / name
        if path.resolve() != path or not path.is_dir():
            raise ValueError("Invalid writable directory")
        args += ["--bind", str(path), "/game/UDKGame/" + name]
    return args


def check_mounts(master, room):
    # This runs the system shell only, with no network or inherited credentials.
    subprocess.run(["/usr/bin/bwrap", "--unshare-all", "--die-with-parent",
                    "--clearenv", "--ro-bind", "/usr", "/usr", "--symlink", "usr/lib", "/lib",
                    "--symlink", "usr/lib64", "/lib64", *renegade_mounts(master, room),
                    "--chdir", "/game", "/usr/bin/sh", "-ec",
                    "test -s Binaries/Win64/UDK.exe; test ! -w Binaries/Win64/UDK.exe; "
                    "test -s UDKGame/CookedPC/Maps/RenX/CNC-Canyon.udk; test ! -w UDKGame/CookedPC; "
                    "test ! -w Engine/Shaders; test -w Engine/Shaders/WorkingDirectory; "
                    "test -w UDKGame/Config/DefaultGame.ini; echo checked > UDKGame/Logs/probe"],
                   check=True, timeout=10)
    if (room / "UDKGame/Logs/probe").read_text().strip() != "checked":
        raise ValueError("Private log mount is not writable")


def main():
    import argparse
    from tempfile import TemporaryDirectory
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("game", choices=["renegade-x", "monster-hunter-frontier", "jedi-academy"])
    parser.add_argument("root", type=Path)
    parser.add_argument("--portable", type=Path, help="Validate an unpacked Renegade X server archive")
    args = parser.parse_args()
    if args.portable and args.game != "renegade-x":
        parser.error("--portable applies only to Renegade X")
    root = args.root.absolute()
    if args.game == "jedi-academy":
        if not check_openjk(root):
            parser.exit(2, "OpenJK server verified. Missing or incompatible Academy PK3 files.\n")
        print("Server and Academy map present. Licensing review still required.")
    elif args.game == "monster-hunter-frontier":
        cfg = frontier_config(check_erupe(root), secrets.token_hex(12), 8)
        print("Erupe package, schema and quest archive verified. Offline channel count:",
              len(cfg["Entrance"]["Entries"][0]["Channels"]))
    else:
        portable = args.portable.absolute() if args.portable else None
        assets = check_renegade(root, portable)
        maps = [Path(n).stem for n in assets if n.startswith("UDKGame/CookedPC/Maps/RenX/CNC-") and n.endswith(".udk")]
        for mission in maps:
            renegade_plan(assets, mission, 8)
        _, config = renegade_plan(assets, "CNC-Canyon", 8)
        with TemporaryDirectory() as tmp:
            dest = Path(tmp).resolve() / "test"
            private_overlay(assets, config, dest)
            check_mounts(portable or root / "server", dest)
            print("Verified", len(assets), "files and", len(maps), "stock maps.",
                  "Writable configuration bytes:", sum(p.stat().st_size for p in dest.rglob("*.ini")))


if __name__ == "__main__":
    main()
