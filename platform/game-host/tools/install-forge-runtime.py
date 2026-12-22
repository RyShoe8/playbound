"""Verify a trusted staged Forge runtime or install it once on a dedicated Ubuntu host."""
import argparse
from contextlib import contextmanager
import fcntl
import stat
import re
import hashlib
import json
import os
from pathlib import Path
import pwd
import shutil
import subprocess
import tempfile

UNITS = ('playbound-forge.socket', 'playbound-forge.service', 'playbound-forge-qualify.service')


def verify(source):
    manifest = source / 'runtime-files.json'
    if manifest.is_symlink() or not manifest.is_file():
        raise ValueError('Missing file list')
    hashes = json.loads(manifest.read_text())
    if not {*UNITS, 'index.js', 'forgeRuntime.js', 'forgeGames.json'} <= set(hashes):
        raise ValueError('Incomplete package')
    actual = set()
    for item in source.rglob('*'):
        if item.is_symlink() or not (item.is_file() or item.is_dir()):
            raise ValueError('Unexpected link or special file')
        if item.is_file() and item != manifest:
            name = str(item.relative_to(source))
            actual.add(name)
            if hashlib.sha256(item.read_bytes()).hexdigest() != hashes.get(name):
                raise ValueError('Unexpected or altered runtime file')
    if actual != set(hashes):
        raise ValueError('Missing runtime file')


def trusted(folder):
    for item in (folder, *folder.parents):
        if item.is_symlink() or not item.is_dir() or item.stat().st_uid or item.stat().st_mode & 0o022:
            raise ValueError('Use a root-controlled directory for ' + str(folder))


def copy_new(source, base, units):
    destination = base / 'agent'
    for item in [destination, *(units / name for name in UNITS)]:
        if os.path.lexists(item):
            raise FileExistsError('Existing installation at ' + str(item))
    created = []
    with tempfile.TemporaryDirectory(dir=base) as temp:
        stage = Path(temp) / 'agent'
        shutil.copytree(source, stage, symlinks=True, copy_function=shutil.copyfile)
        verify(stage)
        for item in [stage, *stage.rglob('*')]:
            item.chmod(0o755 if item.is_dir() else 0o644)
        try:
            for name in UNITS:
                unit = units / name
                with unit.open('xb') as output:
                    created.append(unit)
                    output.write((stage / name).read_bytes())
                unit.chmod(0o644)
            stage.rename(destination)
        except BaseException:
            for unit in created:
                unit.unlink(missing_ok=True)
            raise


def install(source):
    if os.geteuid():
        raise ValueError('Installation requires root')
    trusted(source)
    base = Path('/opt/playbound-host')
    units = Path('/etc/systemd/system')
    trusted(base)
    trusted(units)
    if not os.access('/usr/bin/node', os.X_OK) or not Path('/var/lib/playbound-host').is_dir():
        raise ValueError('Provision Node and the service home first')
    for account in ('playbound', 'pbconnector'):
        if not pwd.getpwnam(account).pw_uid:
            raise ValueError('Expected unprivileged service accounts')
    for name in ('playbound-game-host.service', *UNITS):
        result = subprocess.run(['/usr/bin/systemctl', 'show', '--property=LoadState', '--value', name],
                                capture_output=True, text=True)
        if result.returncode not in (0, 4) or result.stdout.strip() != 'not-found':
            raise ValueError('Existing service or socket: ' + name)
    copy_new(source, base, units)
    subprocess.run(['/usr/bin/systemctl', 'daemon-reload'], check=True)
    print('Installed inactive units. Configure and qualify games before enabling the socket.')



@contextmanager
def staged(base, source, ids, uid, gid, run, assemble=False):
    """Only the unprivileged service user reads and assembles game packages."""
    catalog = json.loads((base / 'agent/forgeGames.json').read_text())
    if not ids or not all(key in catalog for key in ids):
        raise ValueError('Select exact private game IDs')
    if not source.is_absolute():
        raise ValueError('Use an absolute staging directory')
    # The parent stays under root control. No input file can supply a command,
    # server credential or approval, including the batch report and profile.
    with tempfile.TemporaryDirectory(dir=base) as temp:
        work = Path(temp)
        os.chown(work, uid, gid)
        output = work / 'batch'
        run(['/usr/bin/node', str(base / 'agent/tools/prepare-forge-games.mjs'),
             '--assemble' if assemble else '--copy', str(source), str(output), *ids], check=True, cwd=base / 'agent',
            env={'HOME': '/var/lib/playbound-host', 'PATH': '/usr/bin:/bin'},
            user=uid, group=gid, extra_groups=[], umask=0o027)
        os.chown(work, os.geteuid(), os.getegid())
        if output.is_symlink() or not output.is_dir():
            raise ValueError('No completed batch')
        os.chown(output, os.geteuid(), os.getegid(), follow_symlinks=False)
        output.chmod(0o700)
        checked = output / 'games'
        if checked.is_symlink() or not checked.is_dir():
            raise ValueError('No checked games')
        os.chown(checked, os.geteuid(), gid, follow_symlinks=False)
        checked.chmod(0o750)
        yield checked


def prepare_new(base, config, source, ids, uid, gid, run=subprocess.run, assemble=False):
    games = base / 'games'
    if os.path.lexists(games) or os.path.lexists(config):
        raise FileExistsError('An installation or room profile already exists')
    with staged(base, source, ids, uid, gid, run, assemble) as checked:
        # Publish the complete profile in one operation, without replacing
        # another operator's configuration or activating the socket.
        with tempfile.NamedTemporaryFile(mode='w', dir=config.parent) as profile:
            json.dump({key: {'players': 6, 'approved': False} for key in ids}, profile, indent=2)
            profile.flush()
            os.fchown(profile.fileno(), os.geteuid(), gid)
            os.fchmod(profile.fileno(), 0o640)
            if os.path.lexists(games):
                raise FileExistsError('Existing game directory')
            checked.rename(games)
            try:
                os.link(profile.name, config)
            except BaseException:
                games.rename(checked)
                raise


def inactive():
    for name in ('playbound-game-host.service', *UNITS):
        state = subprocess.run(['/usr/bin/systemctl', 'show', '--property=ActiveState', '--value', name],
                               capture_output=True, text=True)
        allowed = {'inactive', 'failed'} if name == 'playbound-forge-qualify.service' else {'inactive'}
        if state.returncode or state.stdout.strip() not in allowed:
            raise ValueError('Expected an inactive dedicated host')


def unique(pairs):
    obj = dict(pairs)
    if len(obj) != len(pairs):
        raise ValueError('Duplicate profile setting')
    return obj


def update_profiles(base, config, action, ids, uid, gid, source=None, run=subprocess.run, check=inactive, assemble=False):
    agent = base / 'agent'
    catalog = json.loads((agent / 'forgeGames.json').read_text())
    if not ids or len(set(ids)) != len(ids) or not all(key in catalog for key in ids):
        raise ValueError('Select distinct private game IDs')
    info = config.lstat()
    if (not stat.S_ISREG(info.st_mode) or info.st_uid != os.geteuid() or info.st_gid != gid
            or info.st_mode & 0o7777 != 0o640 or info.st_nlink != 1 or info.st_size > 262144):
        raise ValueError('Expected protected profiles owned by root:playbound with mode 0640')
    original = config.read_bytes()
    profiles = json.loads(original, object_pairs_hook=unique)
    if (not isinstance(profiles, dict) or not profiles.keys() <= catalog.keys()
            or any((key in profiles) == (action == 'add') for key in ids)):
        raise ValueError('Select only new games for addition or existing profiles for approval changes')

    def node(*args):
        result = run(['/usr/bin/node', *args], cwd=agent, check=True, capture_output=True,
                     env={'HOME': '/var/lib/playbound-host', 'PATH': '/usr/bin:/bin'},
                     user=uid, group=gid, extra_groups=[], umask=0o027, timeout=60)
        return json.loads(result.stdout, object_pairs_hook=unique)

    def guard():
        check()
        if config.lstat().st_ino != info.st_ino or config.read_bytes() != original:
            raise ValueError('Profiles changed during maintenance')
        return node('forgeRuntime.js', '--maintenance', *(ids if action == 'approve' else []))

    def publish():
        with tempfile.NamedTemporaryFile(mode='w', dir=config.parent, delete=False) as temp:
            filename = Path(temp.name)
            try:
                json.dump(profiles, temp, indent=2, allow_nan=False)
                temp.write('\n')
                temp.flush()
                if temp.tell() > 262144:
                    raise ValueError('Profiles too large')
                os.fchown(temp.fileno(), os.geteuid(), gid)
                os.fchmod(temp.fileno(), 0o640)
                os.fsync(temp.fileno())
                if guard() != builds:
                    raise ValueError('Evidence changed during maintenance')
                os.replace(filename, config)
            finally:
                filename.unlink(missing_ok=True)

    builds = guard()
    if action in ('approve', 'revoke'):
        for key in ids:
            profile = profiles[key]
            profile['approved'] = action == 'approve'
            if action == 'approve':
                if not re.fullmatch('[0-9a-f]{64}', builds.get(key, '')):
                    raise ValueError('Missing current qualification')
                profile['approvedBuild'] = builds[key]
            else:
                profile.pop('approvedBuild', None)
        publish()
        return
    if action != 'add':
        raise ValueError('Unknown maintenance action')
    games = base / 'games'
    parent = games.lstat()
    if not stat.S_ISDIR(parent.st_mode) or parent.st_uid != os.geteuid() or parent.st_mode & 0o022:
        raise ValueError('Expected a root-controlled games parent')
    rows = node('tools/prepare-forge-games.mjs', '--list', *ids)
    names = [row['directory'] for row in rows]
    if ([row['id'] for row in rows] != ids or len(set(names)) != len(ids)
            or any(not re.fullmatch('[a-z0-9-]+', name) for name in names)):
        raise ValueError('Invalid installation targets')
    if any(os.path.lexists(games / name) for name in names):
        raise FileExistsError('Existing game package')
    with staged(base, source, ids, uid, gid, run, assemble) as checked:
        if set(checked.iterdir()) != {checked / name for name in names}:
            raise ValueError('Unexpected package selection')
        moved = []
        try:
            for key, name in zip(ids, names):
                item = checked / name
                if not stat.S_ISDIR(item.lstat().st_mode) or os.path.lexists(games / name):
                    raise ValueError('Cannot add package')
                item.rename(games / name)
                moved.append(name)
                profiles[key] = {'players': 6, 'approved': False}
            publish()
        except BaseException:
            for name in reversed(moved):
                (games / name).rename(checked / name)
            raise


def maintain(action, source, ids):
    if os.geteuid():
        raise ValueError('Host setup requires root')
    base = Path('/opt/playbound-host')
    agent = base / 'agent'
    trusted(agent)
    verify(agent)
    for item in agent.rglob('*'):
        if item.stat().st_uid or item.stat().st_mode & 0o022:
            raise ValueError('Expected a root-controlled runtime')
    account = pwd.getpwnam('playbound')
    if not account.pw_uid or not account.pw_gid:
        raise ValueError('Expected an unprivileged service account')
    folder = Path('/etc/playbound')
    folder.mkdir(exist_ok=True, mode=0o755)
    trusted(folder)
    config = folder / 'forge-rooms.json'
    fd = os.open(base, os.O_DIRECTORY)
    try:
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        inactive()
        assemble = action == 'provision'
        if assemble:
            action = 'add' if config.exists() else 'prepare'
        if action == 'prepare':
            prepare_new(base, config, source, ids, account.pw_uid, account.pw_gid, assemble=assemble)
        else:
            update_profiles(base, config, action, ids, account.pw_uid, account.pw_gid, source, assemble=assemble)
    finally:
        os.close(fd)
    print('Completed', action, 'for', len(ids), 'games. No service was started.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group()
    group.add_argument('--provision', nargs='+', metavar='ARG', help='Stage reviewed downloads and supplied files as disabled profiles: STAGING_DIRECTORY GAME_ID ...')
    group.add_argument('--prepare-games', nargs='+', metavar='ARG', help='New host only: STAGING_DIRECTORY GAME_ID [GAME_ID ...]')
    group.add_argument('--install', action='store_true', help='Install new inactive units and runtime')
    group.add_argument('--add-games', nargs='+', metavar='ARG', help='Add disabled profiles: STAGING_DIRECTORY GAME_ID ...')
    group.add_argument('--approve', nargs='+', metavar='GAME_ID', help='Approve currently qualified profiles')
    group.add_argument('--revoke', nargs='+', metavar='GAME_ID', help='Disable selected profiles')
    args = parser.parse_args()
    source = Path(__file__).resolve().parents[1]
    verify(source)
    print('Runtime file list and checksums verified.')
    if args.install:
        install(source)
    elif args.provision or args.prepare_games or args.add_games:
        selection = args.provision or args.prepare_games or args.add_games
        maintain('provision' if args.provision else 'prepare' if args.prepare_games else 'add', Path(selection[0]), selection[1:])
    elif args.approve or args.revoke:
        maintain('approve' if args.approve else 'revoke', None, args.approve or args.revoke)
