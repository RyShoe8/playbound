#!/usr/bin/python3 -I
"""Publish a reviewed, unprivileged Steam restore for private customer rooms."""
import argparse
import hashlib
from importlib.machinery import SourceFileLoader
import json
import os
from pathlib import Path
import shutil
import stat
import tempfile

BASE = Path('/usr/local/libexec')


def copy_asset(root_fd, row, target, engine):
    # Never follow a link in the restore account's writable tree, even during a rename.
    relative = row['path']
    parts = relative.split('/')
    if any(part in ('', '.', '..') for part in parts) or relative == 'profile.json':
        raise ValueError('Invalid package path')
    parent = os.dup(root_fd)
    try:
        for part in parts[:-1]:
            child = os.open(part, os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=parent)
            os.close(parent)
            parent = child
        fd = os.open(parts[-1], os.O_RDONLY | os.O_NONBLOCK | os.O_NOFOLLOW, dir_fd=parent)
    finally:
        os.close(parent)
    with os.fdopen(fd, 'rb') as source:
        info = os.fstat(fd)
        if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1 or info.st_size != row['bytes']:
            raise ValueError('Unexpected source file')
        dest = target / relative
        dest.parent.mkdir(parents=True, exist_ok=True)
        with dest.open('xb') as output:
            remaining = row['bytes']
            while remaining:
                chunk = source.read(min(1024**2, remaining))
                if not chunk:
                    raise ValueError('Truncated source')
                output.write(chunk)
                remaining -= len(chunk)
        # Only the reviewed entry point receives execute permission.
        dest.chmod(0o555 if relative == engine else 0o444)


def publish(game, source, manifest, assets, packages):
    if game not in packages or hashlib.sha256(manifest).hexdigest() != assets.ROOM_PINS.get(game):
        raise ValueError('Missing or mismatched reviewed package pin')
    profile = json.loads(manifest)
    if profile['game'] != game:
        raise ValueError('Wrong game')
    target = BASE / ('playbound-isolated-' + game + '-data-v1')
    if os.path.lexists(target):
        raise ValueError('Refusing to replace an existing installation')
    if shutil.disk_usage(BASE).free < sum(row['bytes'] for row in profile['files']) + 1024**3:
        raise ValueError('Insufficient disk for private installation')
    root = os.open(source, os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        with tempfile.TemporaryDirectory(dir=BASE, prefix='.pb-room-') as tmp:
            tree = Path(tmp) / 'package'
            tree.mkdir()
            for row in profile['files']:
                copy_asset(root, row, tree, packages[game][1])
            (tree / 'profile.json').write_bytes(manifest)
            (tree / 'profile.json').chmod(0o444)
            for item in tree.rglob('*'):
                if item.is_dir():
                    item.chmod(0o555)
            tree.chmod(0o555)
            # Rehash the copy and reject extra files before it can be mounted.
            os.close(assets.open_assets(root=tree, game=game))
            tree.rename(target)
    finally:
        os.close(root)


if __name__ == '__main__':
    if os.geteuid() != 0:
        raise SystemExit('Requires root')
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('game')
    parser.add_argument('source', type=Path)
    parser.add_argument('manifest', type=Path)
    args = parser.parse_args()
    assets = SourceFileLoader('assets', str(BASE / 'playbound-customer-xonotic-assets')).load_module()
    rooms = SourceFileLoader('rooms', str(BASE / 'playbound-steam-room-package')).load_module()
    if args.game not in rooms.PACKAGES or args.game not in assets.ROOM_PINS:
        parser.error('No reviewed room package for this game')
    fd = os.open(args.manifest, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, 'rb') as file:
        if not stat.S_ISREG(os.fstat(fd).st_mode):
            raise ValueError('Expected regular profile file')
        publish(args.game, args.source, file.read(rooms.PACKAGES[args.game][2] * 512 + 1), assets, rooms.PACKAGES)
