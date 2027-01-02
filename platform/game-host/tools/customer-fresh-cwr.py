"""Create an empty, isolated game data home for a never-before-run server.

This is not legacy migration: existing legacy/private data and partial attempts
are refused for operator review. No caller path, UID, game or command is used.
"""
import json
import os
from pathlib import Path
import pwd
import stat

ROOT = Path('/var/lib/playbound-customer-runtime')
HOST = Path('/var/lib/playbound-host')
LEGACY = HOST / 'arma-cwr-servers'


def fresh_candidate(server_id, root=None, legacy=None):
    if not isinstance(server_id, str) or len(server_id) != 24 or any(c not in '0123456789abcdef' for c in server_id):
        raise ValueError('Invalid fresh ARMA identity')
    root = root or ROOT
    legacy = legacy or LEGACY
    return not (root / server_id).exists() and not (root / server_id).is_symlink() and not (legacy / ('pb-' + server_id)).exists() and not (legacy / ('pb-' + server_id)).is_symlink()


def initialize(server_id, runtime, identities, game='arma-cold-war-assault-remastered'):
    if game not in ("rust", "7-days-to-die", "project-zomboid", "satisfactory", "palworld", "ark-survival-evolved", "ark-survival-ascended", "enshrouded", 'valheim', 'hypersomnia', 'unvanquished', 'red-eclipse', 'sonic-robo-blast-2-kart', 'triplea', 'veloren', 'dont-starve-together', 'unturned', 'openra', 'openhv', 'earth-2140-trilogy', 'barotrauma', 'necesse', 'space-station-14', 'rimworld-together', 'core-keeper', 'open-fortress', 'counter-strike-2','counter-strike-source','team-fortress-2','factorio','terraria','xonotic','openspades','unreal-tournament','tf2-classified','alien-swarm-reactive-drop','unfortunate-spacemen','renegade-x','firestorm','ddnet','openrct2','fistful-of-frags','no-more-room-in-hell','pirates-vikings-and-knights-ii','pre-fortress-2','dystopia','soldat','cs2d','cube-2-sauerbraten','srb2','dr-robotniks-ring-racers','nazi-zombies-portable','arma-3','star-wars-jedi-knight-ii','arma-cold-war-assault-remastered'):
        raise ValueError('Unsupported fresh server')
    parent_path = LEGACY if game=='arma-cold-war-assault-remastered' else HOST / {"7-days-to-die":"seven-days-servers","project-zomboid":"zomboid-servers","ark-survival-evolved":"ark-evolved-servers","ark-survival-ascended":"ark-ascended-servers",'hypersomnia':'hypersomnia','unvanquished':'unvanquished','sonic-robo-blast-2-kart':'srb2kart-servers','earth-2140-trilogy':'earth-2140-servers'}.get(game,game+'-servers')
    if not fresh_candidate(server_id, legacy=parent_path):
        raise ValueError('Server data already exists; fresh enrollment refused')
    parent = parent_path.lstat()
    service_uid = pwd.getpwnam('playbound').pw_uid
    if not stat.S_ISDIR(parent.st_mode) or parent.st_uid != service_uid or parent.st_mode & 0o077:
        raise ValueError('Unsafe server legacy parent')
    runtime.directory(ROOT)
    # Reserve the identity durably before any per-server directories are made.
    account = identities.ensure_identity(server_id)
    uid = account['uid']
    if not 40000 <= uid <= 40255:
        raise ValueError('Invalid private server UID')
    server_root = ROOT / server_id
    source = parent_path / ('pb-' + server_id)
    # Exclusive creation makes interrupted provisioning fail closed. The
    # operator can inspect a partial tree; no retry may overwrite game data.
    server_root.mkdir(mode=0o711)
    control = server_root / 'control'
    data = server_root / 'data'
    control.mkdir(mode=0o700)
    data.mkdir(mode=0o700)
    os.chown(data, uid, uid)
    source.mkdir(mode=0o700)
    source_info = source.lstat()
    data_info = data.lstat()
    value = {
        'version': 1, 'serverId': server_id, 'gameSlug': game,
        'origin': 'fresh', 'phase': 'active', 'uid': uid,
        'activationInode': [data_info.st_dev, data_info.st_ino],
        'sealedSourceInode': [source_info.st_dev, source_info.st_ino],
        'profileTransition': {'target': 'uid', 'state': 'complete'},
    }
    fd = os.open(control / 'migration.json', os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, 'w') as handle:
        json.dump(value, handle)
        handle.flush()
        os.fsync(handle.fileno())
    for directory in (control, server_root, source):
        fd = os.open(directory, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
        try: os.fsync(fd)
        finally: os.close(fd)
    if not runtime.migration_ready(server_id, uid):
        raise ValueError('Fresh server enrollment was not verified')
    return account
