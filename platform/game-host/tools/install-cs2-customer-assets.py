#!/usr/bin/python3 -I
"""Direct-root publication of the fixed Cs2 engine data boundary."""
import importlib.machinery
import json
import os
from pathlib import Path
import stat
import sys

if __name__=='__main__':
    if sys.argv[1:] not in ([], ['--defaults-only']) or os.getuid()!=0 or os.geteuid()!=0 or os.environ.get('SUDO_USER'):
        raise SystemExit('Direct root operator required. Optional argument: --defaults-only')
    here=Path(__file__).resolve().parent
    helper=here/'install-xonotic-customer-assets.py';info=helper.lstat()
    if not stat.S_ISREG(info.st_mode) or info.st_uid!=0 or info.st_nlink!=1 or info.st_mode&0o022:
        raise SystemExit('Untrusted asset publisher')
    profile=here.parent/'customerCs2Assets.json'
    if not profile.is_file():profile=here/'customerCs2Assets.json'
    module=importlib.machinery.SourceFileLoader('publisher',str(helper)).load_module()
    bootstrap = here/'customer-source.py'
    if not bootstrap.exists():
        bootstrap = Path('/usr/local/libexec/playbound-customer-source')
    info = bootstrap.lstat()
    if not stat.S_ISREG(info.st_mode) or info.st_uid != 0 or info.st_nlink != 1 or info.st_mode & 0o022:
        raise SystemExit('Untrusted Source bootstrap')
    source = importlib.machinery.SourceFileLoader('source', str(bootstrap)).load_module()
    defaults = Path('/usr/local/libexec/playbound-cs2-defaults-v1')
    if defaults.exists():
        info = defaults.lstat()
        if not stat.S_ISDIR(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o022:
            raise SystemExit('Unsafe defaults directory')
        source.reviewed_defaults(defaults)
    else:
        import tempfile
        with tempfile.TemporaryDirectory(dir=defaults.parent) as tmp:
            source.seed_cs2(Path(tmp), Path('/opt/playbound-host/games/counter-strike-2/game/csgo/cfg'))
            cfg = Path(tmp)/'private-cfg'
            for item in cfg.iterdir():
                item.chmod(0o444)
            cfg.chmod(0o555)
            cfg.rename(defaults)
    if sys.argv[1:] == ['--defaults-only']:
        source.reviewed_defaults(defaults)
        print('Verified CS2 configuration defaults')
        sys.exit(0)
    print(json.dumps(module.promote(Path('/opt/playbound-host/games/counter-strike-2'),
        Path('/usr/local/libexec/playbound-isolated-cs2-data-v1'),json.loads(profile.read_text()),'counter-strike-2')))
