"""Extract fixed companion files from checksum-verified Forge archives."""
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tarfile
import zipfile


def save(root, name, stream, size):
    target = root / name
    target.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    if target.parent.resolve() != target.parent:
        raise ValueError("Invalid parent")
    with target.open("xb") as out:
        shutil.copyfileobj(stream, out, 65536)
        if out.tell() != size:
            raise ValueError("Incomplete companion file")


def extract(key, source, root):
    if key == 'vintage-story':
        root.mkdir(mode=0o700)
        count = total = 0
        with tarfile.open(source, "r|gz") as archive:
            for entry in archive:
                count += 1
                total += entry.size
                if (count > 10658 or total > 311779972 or entry.name.startswith('/') or
                        '..' in Path(entry.name).parts or not (entry.isdir() or entry.isfile())):
                    raise ValueError("Invalid server archive")
                if entry.isfile():
                    with archive.extractfile(entry) as stream:
                        save(root, entry.name, stream, entry.size)
        if (count, total) != (10658, 311779972):
            raise ValueError("Incomplete server archive")
        (root / 'VintagestoryServer').chmod(0o750)
        return
    if key == 'rvgl':
        exe = '/usr/bin/7z' if os.path.isfile('/usr/bin/7z') else '/usr/bin/7zz'
        for member, name, size in [('gamecontrollerdb.txt', 'gamecontrollerdb.txt', 503034),
                                   ('lib/lib64/libunistring.so.2.1.0', 'lib/libunistring.so.2', 1570608)]:
            with subprocess.Popen([exe, 'x', '-so', str(source), member], stdout=subprocess.PIPE) as child:
                with child.stdout as stream:
                    save(root, name, stream, size)
                if child.wait(timeout=30):
                    raise ValueError('Cannot read RVGL library')
        return
    if key == 'zandronum':
        with tarfile.open(source, 'r:bz2') as archive:
            for name, size in [('skulltag_actors.pk3', 57280), ('zandronum.pk3', 894778)]:
                entry = archive.getmember(name)
                if not entry.isfile() or entry.size != size:
                    raise ValueError("Wrong Zandronum file")
                with archive.extractfile(entry) as stream:
                    save(root, name, stream, size)
        return
    files = {'et': [('pak0.pk3', 'etmain/pak0.pk3', 228138631),
                    ('pak1.pk3', 'etmain/pak1.pk3', 51616),
                    ('pak2.pk3', 'etmain/pak2.pk3', 89910)],
             'freedoom': [('freedoom-0.13.0/freedoom2.wad', 'freedoom2.wad', 28787748)]}
    with zipfile.ZipFile(source) as archive:
        for member, name, size in files[key]:
            if archive.getinfo(member).file_size != size:
                raise ValueError("Wrong game data")
            with archive.open(member) as stream:
                save(root, name, stream, size)


if __name__ == '__main__':
    import resource
    resource.setrlimit(resource.RLIMIT_FSIZE, (256 * 1024**2, 256 * 1024**2))
    resource.setrlimit(resource.RLIMIT_AS, (384 * 1024**2, 384 * 1024**2))
    extract(sys.argv[1], Path(sys.argv[2]), Path(sys.argv[3]).resolve())
