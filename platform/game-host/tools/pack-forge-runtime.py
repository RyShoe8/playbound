"""Stage only the reviewed runtime files for a private test machine. Never copy game data or host credentials."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import shutil
import subprocess
import tarfile
import tempfile


def package(target):
    src = Path(__file__).resolve().parents[1]
    script = (src / 'install.sh').read_text()
    first = script.index('cp -f "$AGENT_SRC/index.js"')
    end = script.index('chown -R playbound:playbound "$AGENT_DIR"', first)
    files = set(re.findall(r'"\$AGENT_SRC/([a-zA-Z0-9_./-]+)"', script[first:end]))
    files.add('tools/forge-bombsquad.sh')
    files.add('tools/forge-assets.py')
    files.add('tools/forge-owner-games.mjs')
    files.add('tools/install-forge-runtime.py')
    files.add('tools/stage-forge-steam.mjs')
    files.add('tools/desktop-steam.mjs')
    files.add('tools/inspect-forge-staging.mjs')
    files.add('tools/prepare-forge-games.mjs')
    for unit in ('playbound-forge.socket', 'playbound-forge.service', 'playbound-forge-qualify.service'):
        files.add(unit)
    if not {'index.js', 'forgeControl.js', 'forgeRuntime.js', 'forgeGames.json', 'package.json'} <= files:
        raise RuntimeError('Incomplete host manifest')
    target.mkdir(mode=0o755, parents=True, exist_ok=False)
    try:
        for name in sorted(files):
            source = src / name
            if not source.is_file() or source.resolve() != source or not source.resolve().is_relative_to(src):
                raise RuntimeError('Invalid runtime file: ' + name)
            dest = target / name
            dest.parent.mkdir(mode=0o755, parents=True, exist_ok=True)
            if source.suffix == '.sh':
                dest.write_bytes(source.read_bytes().replace(b'\r\n', b'\n'))
            else:
                shutil.copyfile(source, dest)
            dest.chmod(0o644)
        manifest = target / 'runtime-files.json'
        manifest.write_text(json.dumps({name: hashlib.sha256((target / name).read_bytes()).hexdigest()
                                        for name in sorted(files)}, indent=2) + '\n')
        manifest.chmod(0o644)
        for folder in [target, *(item for item in target.rglob('*') if item.is_dir())]:
            folder.chmod(0o755)
    except BaseException:
        shutil.rmtree(target)
        raise


def bundle(destination):
    """Build a private setup archive from the checked-in catalog, without local games or evidence."""
    repo = Path(__file__).resolve().parents[3]
    with tempfile.TemporaryDirectory() as temp:
        root = Path(temp)
        agent = root / 'agent'
        package(agent)
        subprocess.run(['python3', '-I', '-B', 'tools/install-forge-runtime.py'], cwd=agent, check=True)
        for name, command in [
            ('requirements.json', agent / 'tools/prepare-forge-games.mjs'),
            ('PlayBound-hosting-compatibility.csv', repo / 'launcher/scripts/hosting-coverage.mjs'),
        ]:
            args = ['node', str(command)]
            if name.endswith('.json'):
                args.append('--list')
            with (root / name).open('xb') as output:
                subprocess.run(args, check=True, cwd=agent, stdout=output)
        shutil.copyfile(repo / 'docs/forge-private-runtimes.md', root / 'README.md')
        checklist = 'dedicated-server-game-checklist.md'
        shutil.copyfile(repo / 'docs' / checklist, root / checklist)

        def normalize(entry):
            entry.uid = entry.gid = 0
            entry.uname = entry.gname = ''
            entry.mode = 0o755 if entry.isdir() else 0o644
            return entry

        with tarfile.open(destination, 'x:gz') as archive:
            for item in sorted(root.iterdir()):
                archive.add(item, arcname=item.name, filter=normalize)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--bundle', action='store_true', help='Write a new private setup tar.gz with documentation and catalog')
    parser.add_argument('destination', type=Path)
    args = parser.parse_args()
    (bundle if args.bundle else package)(args.destination)
