#!/usr/bin/python3 -I
"""Publish only the pinned Red Eclipse 2.0.0 asset set for private runtimes."""
import importlib.machinery
import importlib.util
import json
import os
from pathlib import Path
import sys

if __name__ == '__main__':
    if len(sys.argv) != 1 or os.getuid() != 0 or os.geteuid() != 0 or os.environ.get('SUDO_USER'):
        raise SystemExit('Direct root operator required; no arguments accepted')
    here = Path(__file__).resolve().parent
    loader = importlib.machinery.SourceFileLoader('pb_promote', str(here / 'install-xonotic-customer-assets.py'))
    spec = importlib.util.spec_from_loader('pb_promote', loader)
    module = importlib.util.module_from_spec(spec)
    loader.exec_module(module)
    profile = here.parent / 'customerRedEclipseAssets.json'
    if not profile.is_file():
        profile = here / 'customerRedEclipseAssets.json'
    print(json.dumps(module.promote(
        Path('/opt/playbound-host/games/red-eclipse'),
        Path('/usr/local/libexec/playbound-isolated-red-eclipse-data-v200'),
        json.loads(profile.read_text()),
        game='red-eclipse',
    )))
