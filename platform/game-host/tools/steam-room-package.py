"""Offline checks for the dedicated Steam packages used by persistent worlds."""
from pathlib import PurePosixPath
import re

# Dedicated tool ID, required server executable, file count, largest MiB, total GiB.
PACKAGES = {
    'valheim': (896660, 'valheim_server.x86_64', 2048, 768, 4),
    'rust': (258550, 'RustDedicated', 4096, 3072, 8),
    '7-days-to-die': (294420, '7DaysToDieServer.x86_64', 24576, 768, 20),
    'ark-survival-evolved': (376030, 'ShooterGame/Binaries/Linux/ShooterGameServer', 160000, 2048, 28),
    'ark-survival-ascended': (2430930, 'ShooterGame/Binaries/Win64/ArkAscendedServer.exe', 512, 3072, 20),
    'enshrouded': (2278520, 'enshrouded_server.exe', 256, 1280, 16),
    'satisfactory': (1690800, 'Engine/Binaries/Linux/FactoryServer-Linux-Shipping', 2048, 768, 4),
    'palworld': (2394010, 'Pal/Binaries/Linux/PalServer-Linux-Shipping', 512, 5120, 8),
    'project-zomboid': (380870, 'jre64/bin/java', 49152, 768, 10),
}


def check(catalog, game):
    app, engine, count, largest, total = PACKAGES[game]
    inv = catalog['steamDepotFiles'][game]
    packs = catalog['steamPacks'][game]
    large = catalog['steam'][game]
    manifest = f'appmanifest_{app}.acf'
    builds = dict(inv['builds'])
    if (inv['missingDepots'] or inv['divergent'] or not inv['depots'].get(manifest)
            or len(builds) != len(inv['builds']) or not builds.get(manifest, '').isdigit()
            or inv['builds'] != packs['builds'] or inv['builds'] != large['builds']):
        raise ValueError('Inconsistent dedicated server build')
    rows = inv['files']
    if not 1 <= len(rows) <= count:
        raise ValueError('Unexpected depot file count')
    seen = set()
    big = {}
    size = 0
    for path, length, digest, mode in rows:
        parts = PurePosixPath(path).parts
        if (not parts or path.startswith('/') or '..' in parts or '/'.join(parts) != path
                or path in seen or path == 'profile.json' or parts[0] == 'steamapps'
                or not re.fullmatch(r'(?:[^/\\\x00-\x1f]{1,255}/){0,30}[^/\\\x00-\x1f]{1,255}', path)
                or type(length) is not int or not 0 <= length <= largest * 1024**2
                or not re.fullmatch('[a-f0-9]{40}', digest) or type(mode) is not int):
            raise ValueError('Invalid dedicated server inventory entry')
        seen.add(path)
        size += length
        if length >= 8 * 1024**2:
            big[path] = length
    if engine not in seen or size > total * 1024**3:
        raise ValueError('Missing server executable or oversized package')
    if len(large['files']) != len(big) or any(big.get(f['path']) != f['bytes'] for f in large['files']):
        raise ValueError('Incomplete large object coverage')
    if len({f['path'] for f in large['files']}) != len(big):
        raise ValueError('Duplicate large object')
    cursor = 0
    for pack in sorted(packs['files'], key=lambda f: f['start']):
        if pack['start'] != cursor or pack['end'] <= cursor:
            raise ValueError('Overlapping or missing pack range')
        cursor = pack['end']
    if cursor != len(rows) - len(big):
        raise ValueError('Incomplete pack coverage')
    return builds[manifest], size

def room_profile(root, game, rows):
    """Hash only the reviewed depot files. Exclude generated Steam state."""
    import hashlib
    import json
    from pathlib import Path
    files = []
    for name, length, expected, _ in sorted(rows, key=lambda row: Path(row[0])):
        file = root / name
        if file.resolve() != file or not file.is_file() or file.stat().st_size != length:
            raise ValueError('Missing or linked package file')
        steam = hashlib.sha1()
        digest = hashlib.sha256()
        with file.open('rb') as source:
            while block := source.read(1024**2):
                steam.update(block)
                digest.update(block)
        if steam.hexdigest() != expected:
            raise ValueError('Package changed after restore')
        files.append(dict(path=name, bytes=length, sha256=digest.hexdigest()))
    return json.dumps(dict(game=game, files=files), separators=(',', ':')).encode()
