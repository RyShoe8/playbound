"""Install PlayBound's read-only player counter against this room's server build."""
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile


def install(depot, room):
    folder = room
    for name in ("data", "Mods", "PlayBoundOccupancy"):
        folder = folder / name
        folder.mkdir(mode=0o700, exist_ok=True)
        if folder.is_symlink() or not folder.is_dir():
            raise ValueError("Invalid 7 Days to Die mod directory")

    versions = subprocess.check_output(["/usr/bin/dotnet", "--list-sdks"], text=True)
    sdks = []
    for line in versions.splitlines():
        match = re.fullmatch(r"([0-9]+(?:\.[0-9]+)+) \[(.+)\]", line)
        if match:
            compiler = Path(match[2]) / match[1] / "Roslyn/bincore/csc.dll"
            if compiler.is_file():
                sdks.append((tuple(map(int, match[1].split("."))), compiler))
    if not sdks:
        raise RuntimeError("The .NET SDK is required to build the 7 Days to Die occupancy reporter")
    managed = depot / "7DaysToDieServer_Data/Managed"
    names = ("mscorlib", "System", "System.Core", "Assembly-CSharp", "UnityEngine.CoreModule", "netstandard")
    references = ",".join(str(managed / (name + ".dll")) for name in names)
    with tempfile.TemporaryDirectory(dir=folder) as scratch:
        scratch = Path(scratch)
        assembly = scratch / "PlayBoundOccupancy.dll"
        subprocess.run(["/usr/bin/dotnet", str(max(sdks)[1]), "-nologo", "-noconfig", "-nostdlib",
                        "-target:library", "-out:" + str(assembly), "-reference:" + references,
                        str(Path(__file__).with_name("PlayBoundOccupancy.cs").resolve())],
                       check=True, cwd=scratch, timeout=25)
        manifest = scratch / "ModInfo.xml"
        manifest.write_text('<xml><Name value="PlayBoundOccupancy"/><DisplayName value="PlayBound Occupancy"/>'
                            '<Description value="Reports the local player count"/><Author value="PlayBound"/>'
                            '<Version value="1.0.0"/></xml>', encoding="utf8")
        for file in (assembly, manifest):
            os.replace(file, folder / file.name)


if __name__ == "__main__":
    install(Path(sys.argv[1]), Path(sys.argv[2]))
