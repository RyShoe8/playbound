"""Prepare the private, read-only game copies that rented rooms of nine party games use.

Party rooms run from a folder the service account can change. Rentals never do:
each gets the same files from a root-owned copy whose inventory is pinned in
customer-xonotic-assets.py.

  stage-party-rentals.py digest GAME SOURCE   read only, prints the digest to review and pin
  stage-party-rentals.py enroll GAME SOURCE   root only, copies and publishes a pinned package
"""
import hashlib
import json
import os
from pathlib import Path
import re
import runpy
import stat
import sys
import tempfile

PUBLISHED = Path('/usr/local/libexec')
# The server program in each package. It is the only file marked executable.
GAMES = {
    'pirates-vikings-and-knights-ii': ('srcds_linux32',),
    'cube-2-sauerbraten': ('usr/lib/cube2/cube2_server',),
    'dr-robotniks-ring-racers': ('ringracers',),
    'srb2': ('lsdlsrb2',),
    'nazi-zombies-portable': ('nzportable64',),
    'cs2d': ('cs2d_dedicated',),
    'soldat': ('soldatserver',),
    'dystopia': ('bin/linux32/srcds',),
    'pre-fortress-2': ('srcds_linux',),
}
# Things a room, Steam or the installer leaves behind. None belong in a package.
LEFTOVERS = re.compile(
    r'^Steam/|(?:^|/)(?:\.[^/]*|steamapps|logs|downloads|downloadlists|crash_log|appcache|userdata)(?:/|$)'
    r'|\.(?:log|mdmp|dmp|pid|tmp)$|(?:^|/)(?:playbound[^/]*\.cfg|banned_(?:user|ip)\.cfg|profile\.json)$', re.I)
EXCLUDED = {
    # The sky's readme restricts commercial use, and only players' own copies draw it.
    # The cache is rebuilt by the engine.
    'nazi-zombies-portable': re.compile(r'^nzp/(?:gfx/env/[^/]*waldon|_cache/)', re.I),
    # Live ban, admin and player address lists, and programs for other systems.
    'soldat': re.compile(r'^(?:iphist\.dat|remote\.txt|banned(?:hw)?\.txt|soldatserver\.exe|soldatserver_arm)$'),
    # The room links these to the files they stand for.
    'pre-fortress-2': re.compile(r'^runtime/sdk2013/[^/]+\.so$'),
}
# Reviewed links to a file outside the source folder. The package gets a copy, and its digest covers it.
OUTSIDE = {'pre-fortress-2': {'runtime/libstdc++.so.6'}}


def members(root, game):
    """Every regular file, with links inside the package replaced by what they point to."""
    root = root.resolve(strict=True)
    skip = EXCLUDED.get(game)
    found = []
    for folder, folders, names in os.walk(root, followlinks=False):
        here = Path(folder)
        for name in list(folders):
            path = here/name
            if LEFTOVERS.search(path.relative_to(root).as_posix() + '/'):
                folders.remove(name)
            elif path.is_symlink():
                raise ValueError('Linked folder: ' + path.relative_to(root).as_posix())
        for name in names:
            path = here/name
            relative = path.relative_to(root).as_posix()
            if LEFTOVERS.search(relative) or skip and skip.search(relative):
                continue
            target = path.resolve(strict=True)
            if not (target.is_relative_to(root) or relative in OUTSIDE.get(game, ())) or not stat.S_ISREG(target.lstat().st_mode):
                raise ValueError('Unexpected package file: ' + relative)
            found.append((relative, target))
    for engine in GAMES[game]:
        if engine not in {name for name, _ in found}:
            raise ValueError('Missing server program: ' + engine)
    return sorted(found)


def read(source, output=None):
    digest, size = hashlib.sha256(), 0
    with source.open('rb') as stream:
        while block := stream.read(1024 * 1024):
            digest.update(block)
            size += len(block)
            if output:
                output.write(block)
    return dict(bytes=size, sha256=digest.hexdigest())


def inventory(game, rows):
    content = json.dumps(dict(game=game, files=rows), separators=(',', ':'), sort_keys=True).encode()
    return content, hashlib.sha256(content).hexdigest()


def inspect(game, source):
    rows = [dict(path=name, **read(target)) for name, target in members(source, game)]
    return rows, inventory(game, rows)[1]


def enroll(game, source, pin, published=PUBLISHED):
    """The copy is hashed as it is written, so a change in the source folder cannot slip in."""
    target = published/('playbound-isolated-' + game + '-data-v1')
    if target.exists() or target.is_symlink():
        raise FileExistsError(target)
    with tempfile.TemporaryDirectory(prefix='.partial-rental-', dir=published) as temp:
        tree, rows = Path(temp)/'tree', []
        tree.mkdir()
        for name, origin in members(source, game):
            path = tree/name
            path.parent.mkdir(parents=True, exist_ok=True)
            with path.open('xb') as output:
                rows.append(dict(path=name, **read(origin, output)))
            path.chmod(0o555 if name in GAMES[game] else 0o444)
        content, digest = inventory(game, rows)
        if digest != pin:
            raise ValueError('These files differ from the reviewed package: ' + digest)
        (tree/'profile.json').write_bytes(content)
        (tree/'profile.json').chmod(0o444)
        for path in tree.rglob('*'):
            if path.is_dir():
                path.chmod(0o555)
        tree.rename(target)
        target.chmod(0o555)
    return target


if __name__ == '__main__':
    action, game, source = sys.argv[1:]
    if game not in GAMES or action not in ('digest', 'enroll'):
        raise SystemExit(__doc__)
    if action == 'digest':
        rows, digest = inspect(game, Path(source))
        print(json.dumps(dict(game=game, files=len(rows), bytes=sum(row['bytes'] for row in rows), digest=digest)))
    else:
        if os.getuid() != 0:
            raise SystemExit('Publishing a package needs root')
        here = Path(__file__).resolve()
        pins = runpy.run_path(str(here.with_name('customer-xonotic-assets.py')))['ROOM_PINS']
        print('Published', enroll(game, Path(source), pins[game]))
