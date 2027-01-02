"""Renegade X bootstrap. Run only inside the managed customer's private mounts."""
import os
from pathlib import Path
import subprocess
import shutil
import time
import runpy


def prepare(root, work, port, config, tools):
    game = work / "game"
    assets = {p.relative_to(root).as_posix(): p for p in root.rglob("*") if p.is_file()}
    args, changes = tools["renegade_plan"](assets, config["map"], config["maxPlayers"], config["name"])
    engine = "UDKGame/Config/DefaultEngine.ini"
    for before, after in ((27775, port), (27776, port+1), (27777, port+2)):
        changes[engine] = changes[engine].replace(f"Port={before}".encode(), f"Port={after}".encode())
    tools["private_overlay"](assets, changes, game)
    (game / "Engine").mkdir()
    (game / "Shaders").rename(game / "Engine/Shaders")
    for folder, skip in [("Engine", {"Shaders"}), ("UDKGame", {"Logs", "Config", "Cloud"})]:
        for p in (root / folder).iterdir():
            if p.name not in skip:
                (game / folder / p.name).symlink_to(p)
    (game / "Binaries").symlink_to(root / "Binaries")
    args[0] = "/usr/bin/wine"
    args.append("-forcelogflush")
    args[args.index("-port=27775")] = f"-port={port}"
    return game, args


def start(root, work, port, config):
    uid = os.getuid()
    if not 40000 <= uid <= 40255:
        raise ValueError("Private customer identity required")
    tools = runpy.run_path("/rx-assets.py")
    game, args = prepare(root, work, port, config, tools)
    home = work / "home"
    home.mkdir(mode=0o700)
    prefix = home / "wine"
    (work / ".X11-unix").mkdir(mode=0o700, exist_ok=True)
    env = dict(PATH="/usr/bin:/bin", HOME=str(home), WINEPREFIX=str(prefix), WINEARCH="win64",
               LANG="C.UTF-8", WINEDEBUG="-all", WINEDLLOVERRIDES="mshtml=", DISPLAY=f":{uid-39000}")
    import secrets
    import struct
    cookie = home / "xauth"
    fields = (b"", env["DISPLAY"][1:].encode(), b"MIT-MAGIC-COOKIE-1", secrets.token_bytes(16))
    cookie.write_bytes(struct.pack(">H", 65535) + b"".join(struct.pack(">H", len(v)) + v for v in fields))
    env["XAUTHORITY"] = str(cookie)
    display = subprocess.Popen(["/usr/bin/Xvfb", env["DISPLAY"], "-auth", str(cookie), "-nolisten", "tcp", "-screen", "0",
                                "800x600x24"], env=env, stdin=subprocess.DEVNULL)
    for _ in range(80):
        if display.poll() is not None:
            raise ValueError("Room display stopped")
        if (work / ".X11-unix" / ("X"+env["DISPLAY"][1:])).is_socket():
            break
        time.sleep(.1)
    else:
        raise ValueError("Room display unavailable")
    def run(argv, **extra):
        subprocess.run(argv, env={**env, **extra}, cwd=home, stdin=subprocess.DEVNULL, check=True, timeout=90)
    run(["wineboot", "-i"], WINEDLLOVERRIDES="mscoree,mshtml=")
    # Wine takes an exclusive lock on the MSI. Keep shared assets read-only
    # and let the installer lock a copy in this room's private scratch space.
    package = home / "wine-mono-8.1.0-x86.msi"
    try:
        shutil.copyfile(root / "redist" / package.name, package)
        run(["wine", "msiexec", "/i", "Z:" + str(package).replace("/", "\\"), "/qn"])
    finally:
        package.unlink(missing_ok=True)
    dx = root / "redist/dx-check"
    for file in ("D3DCompiler_43.dll", "d3dx9_43.dll", "d3dx11_43.dll"):
        for src, directory in ((dx, "system32"), (dx/"x86", "syswow64")):
            shutil.copyfile(src / file, prefix / "drive_c/windows" / directory / file.lower())
    env["WINEDLLOVERRIDES"] = "mshtml=;d3dcompiler_43,d3dx9_43,d3dx11_43=n"
    # Neither library is needed by a server, and both open connections of their own.
    env["WINEDLLOVERRIDES"] += ";discord=;rx_tcplink="
    return game, args, env
