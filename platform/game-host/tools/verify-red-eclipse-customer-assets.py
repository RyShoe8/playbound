#!/usr/bin/python3 -I
"""Read-only verification of the fixed, root-published Red Eclipse bundle."""
import importlib.machinery
import importlib.util
import json
from pathlib import Path

here = Path(__file__).resolve().parent
loader = importlib.machinery.SourceFileLoader('pb_assets', str(here / 'customer-xonotic-assets.py'))
spec = importlib.util.spec_from_loader('pb_assets', loader)
module = importlib.util.module_from_spec(spec)
loader.exec_module(module)
descriptor = module.open_assets(game='red-eclipse')
try:
    print(json.dumps({'verified': True, 'game': 'red-eclipse'}))
finally:
    import os
    os.close(descriptor)
