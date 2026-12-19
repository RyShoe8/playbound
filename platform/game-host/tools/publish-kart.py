#!/usr/bin/python3 -I
"""Publish only the reviewed SRB2Kart package as root-owned, immutable data."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import tempfile
from importlib.machinery import SourceFileLoader

GAME = 'sonic-robo-blast-2-kart'
BASE = Path('/usr/local/libexec')
SOURCE = Path('/opt/playbound-host/games') / GAME
TARGET = BASE / ('playbound-isolated-' + GAME + '-data-v1')

def publish(manifest, pins):
    if hashlib.sha256(manifest).hexdigest() != pins[GAME]:
        raise ValueError('Unexpected Kart release')
    if os.path.lexists(TARGET):
        raise ValueError('Existing package must be reviewed before replacement')
    temp = Path(tempfile.mkdtemp(prefix='.kart-',dir=BASE))
    try:
        for row in json.loads(manifest)['files']:
            relative = row['path']
            src = SOURCE / relative
            if src.resolve() != src or not src.is_file():
                raise ValueError('Unexpected source')
            dst = temp / relative
            dst.parent.mkdir(parents=True,exist_ok=True)
            with src.open('rb') as source, dst.open('xb') as target:
                shutil.copyfileobj(source,target)
            with dst.open('rb') as copied:
                if hashlib.file_digest(copied,'sha256').hexdigest()!=row['sha256']:
                    raise ValueError('Kart source changed')
            dst.chmod(0o555 if relative == 'srb2kart' else 0o444)
        (temp/'profile.json').write_bytes(manifest)
        (temp/'profile.json').chmod(0o444)
        for item in temp.rglob('*'):
            if item.is_dir(): item.chmod(0o555)
        temp.chmod(0o555)
        temp.rename(TARGET)
    finally:
        if temp.exists(): shutil.rmtree(temp)

if __name__=='__main__':
    if os.geteuid()!=0: raise ValueError('Requires root')
    import sys
    assets = SourceFileLoader('assets',str(Path(__file__).with_name('customer-xonotic-assets.py'))).load_module()
    publish(Path(sys.argv[1]).read_bytes(),assets.ROOM_PINS)
    os.close(assets.open_assets(game=GAME))
