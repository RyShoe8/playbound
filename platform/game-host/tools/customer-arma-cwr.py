#!/usr/bin/python3 -I
"""Typed Remastered bootstrap inside the existing per-customer namespace.

Only reviewed content IDs become paths. The caller cannot supply arguments,
environment, an executable, an asset root, or a configuration fragment.
"""
import json
import os
from pathlib import Path
import re
import stat
import tempfile

GAME = 'arma-cold-war-assault-remastered'
EDITIONS = {'official': '', 'base': '', 'fdfmod': 'finmod', 'csla-ii': '@CSLA'}
MODS = {'arma-cwr-ffur': '@ffsx85', 'arma-cwr-mfcti': '@MFCTI',
        'arma-cwr-ww4': '@ww4mod25', 'arma-cwr-amazing-animation': '@AmazingAnimation'}
FIELDS = {'name', 'editionSlug', 'mod', 'maxPlayers', 'mission', 'difficulty',
          'password', 'voiceOverNet', 'votePercent', 'voteMissionPlayers'}


def text_value(value, maximum):
    if not isinstance(value, str) or len(value) > maximum or re.search(r'[\x00-\x1f\x7f"\\]', value):
        raise ValueError('Invalid ARMA text setting')
    return value


def settings(text, port):
    if not isinstance(text, str) or len(text.encode()) > 16384:
        raise ValueError('Invalid ARMA configuration')
    value = json.loads(text)
    if not isinstance(value, dict) or set(value) != FIELDS:
        raise ValueError('Undeclared ARMA setting')
    if type(port) is not int or not 1985 <= port <= 2005:
        raise ValueError('Invalid ARMA port')
    for key, minimum, maximum in [('maxPlayers', 2, 64), ('votePercent', 1, 100), ('voteMissionPlayers', 1, 64)]:
        if type(value[key]) is not int or not minimum <= value[key] <= maximum:
            raise ValueError('Invalid ARMA ' + key)
    for key, maximum in [('name', 120), ('mission', 120), ('password', 64), ('mod', 200)]:
        text_value(value[key], maximum)
    if not value['name'] or type(value['voiceOverNet']) is not bool or value['difficulty'] not in ('cadet', 'veteran'):
        raise ValueError('Invalid ARMA rules')
    if not isinstance(value['editionSlug'], str) or value['editionSlug'] not in EDITIONS:
        raise ValueError('Unsupported ARMA edition')
    if value['mission'] and (not re.fullmatch(r'[A-Za-z0-9_ .()-]{1,120}', value['mission']) or '..' in value['mission']):
        raise ValueError('Invalid ARMA mission')
    folders(value)
    return value


def folders(value):
    edition = EDITIONS[value['editionSlug']]
    selected = set(filter(None, value['mod'].split(';')))
    if not selected.issubset(MODS) or (edition and selected):
        raise ValueError('Unsupported ARMA content')
    if len(selected) > 1 and selected != {'arma-cwr-ffur', 'arma-cwr-mfcti'}:
        raise ValueError('Conflicting ARMA content')
    return ([edition] if edition else []) + [folder for key, folder in MODS.items() if key in selected]


def config(value):
    quote = lambda text: '"' + text + '"'
    lines = ['hostname=' + quote(value['name']) + ';', 'maxPlayers=' + str(value['maxPlayers']) + ';',
             'equalModRequired=1;', 'password=' + quote(value['password']) + ';',
             'voiceOverNet=' + ('1' if value['voiceOverNet'] else '0') + ';',
             'voteThreshold=' + format(value['votePercent'] / 100, 'g') + ';',
             'voteMissionPlayers=' + str(value['voteMissionPlayers']) + ';']
    if value['mission']:
        lines.append('class Missions { class PlayBound { template=' + quote(value['mission']) +
                     '; cadetMode=' + ('0' if value['difficulty'] == 'veteran' else '1') + '; }; };')
    return '\n'.join(lines) + '\n'


def prepare(root, value):
    for name in ('user', 'cache', 'temp', 'workshop', 'config'):
        directory = root / name
        directory.mkdir(mode=0o700, exist_ok=True)
        info = directory.lstat()
        if not stat.S_ISDIR(info.st_mode) or info.st_uid != os.getuid() or info.st_mode & 0o077:
            raise ValueError('Unsafe ARMA private directory')
    file = root / 'config' / 'server.cfg'
    try:
        info = file.lstat()
        if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1 or info.st_uid != os.getuid() or info.st_mode & 0o077:
            raise ValueError('Unsafe ARMA configuration')
    except FileNotFoundError:
        pass
    descriptor, temporary = tempfile.mkstemp(prefix='.cwr-', dir=file.parent)
    try:
        with os.fdopen(descriptor, 'w') as output:
            output.write(config(value))
            output.flush()
            os.fsync(output.fileno())
        os.replace(temporary, file)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)


def server_args(value, port):
    return ['/game-data/PoseidonServer', '--config', '/server/config/server.cfg',
            '--password', value['password'],
            '--pid', '/server/server.pid', '--port', str(port), '--bind-address', '0.0.0.0', '--private', '--max-threads', '2',
            '--log-file', '/server/server.log', '--mods-dir', '/game-data/mods',
            '--workshop-dir', '/server/workshop', '--mod', ';'.join(folders(value))]


if __name__ == '__main__':
    if not 40000 <= os.getuid() <= 40255:
        raise SystemExit('Reserved runtime identity required')
    payload = json.loads(Path('/server/server.cfg').read_text())
    value = settings(json.dumps(payload['configuration']), payload['port'])
    selected = folders(value)
    for folder in selected:
        if not Path('/game-data/mods', folder, 'mod.json').is_file():
            raise SystemExit('Reviewed ARMA content is missing')
    prepare(Path('/server'), value)
    os.chdir('/game-data')
    os.environ.update({'HOME': '/server', 'XDG_CONFIG_HOME': '/server/config', 'XDG_CACHE_HOME': '/server/cache',
                       'POSEIDON_USER_DIR': '/server/user', 'POSEIDON_CACHE_DIR': '/server/cache', 'POSEIDON_TEMP_DIR': '/server/temp'})
    os.execv('/game-data/PoseidonServer', server_args(value, payload['port']))
