#!/usr/bin/env python3
"""Operator review aid: inventory the already checksum-verified 2.0.0 install.

This emits a manifest for review; it never publishes an identity asset bundle.
"""
import hashlib
import json
from pathlib import Path
import stat

ROOT = Path('/opt/playbound-host/games/red-eclipse')
ROWS = []
for entry in sorted(ROOT.rglob('*')):
    info = entry.lstat()
    if stat.S_ISDIR(info.st_mode):
        continue
    if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1:
        raise ValueError(f'Unexpected Red Eclipse asset type: {entry}')
    relative = entry.relative_to(ROOT).as_posix()
    if not relative.startswith(('data/', 'config/')) and relative not in {
        'bin/amd64/libsteam_api.so', 'redeclipse_server_linux', 'version.txt',
    }:
        continue
    digest = hashlib.sha256()
    with entry.open('rb') as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b''):
            digest.update(chunk)
    ROWS.append({'path': relative, 'bytes': info.st_size, 'sha256': digest.hexdigest()})
print(json.dumps({'version': 'v2.0.0', 'files': ROWS}, separators=(',', ':')))
