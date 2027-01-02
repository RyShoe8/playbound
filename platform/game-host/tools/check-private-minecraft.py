"""Run inside a disposable systemd DynamicUser unit with private network and tmp."""
import hashlib
import json
import os
from pathlib import Path
import secrets
import subprocess
import sys
import time
import urllib.request
import urllib.error

game = sys.argv[1]
if game not in ('minecraft-java', 'minecraft-bedrock') or not os.getuid() or not __debug__:
    raise SystemExit('Requires a disposable unprivileged Minecraft staging unit and enabled checks')
# PrivateNetwork does not hide the host supervisor's filesystem socket.
def authorized_network():
    from socket import if_nameindex
    interfaces = {name for _, name in if_nameindex()}
    if interfaces == {'lo'}:
        return True
    # Bedrock needs outbound Microsoft signaling. The operator's read-only
    # namespace mount must identify this exact disposable bridge.
    if game != 'minecraft-bedrock' or interfaces != {'lo', 'eth0'}:
        return False
    approved = Path('/run/netns/playbound-staging-outbound')
    return approved.exists() and approved.samefile('/proc/self/ns/net')


if not authorized_network() or any(os.path.lexists(p) for p in (
        '/etc/playbound-network/enabled', '/run/playbound-network/control.sock')):
    raise SystemExit('Use a private test network and InaccessiblePaths=-/etc/playbound-network -/run/playbound-network')
root = Path('/tmp/room')
root.mkdir(mode=0o700)
sid = secrets.token_hex(12)
key = secrets.token_hex(32)
env = dict(os.environ, HOME=str(root), GAME_HOST_STATE_DIR=str(root/'state'),
           GAME_HOST_MANAGED_LOG_DIR=str(root/'logs'), GAME_HOST_GAMES_DIR='/srv/games',
           PLAYBOUND_PRIVATE_ROOM_ID=sid, PLAYBOUND_PRIVATE_ROOM_GAME=game,
           GAME_HOST_SECRET=key, GAME_HOST_BIND_ADDRESS='127.0.0.1',
           GAME_HOST_PUBLIC_IP='127.0.0.1', GAME_HOST_PORT='18742')
env['PLAYBOUND_' + game.upper().replace('-', '_') + '_STAGING'] = '1'
request = dict(communityServerId=sid, customerOwned=True, gameSlug=game,
               name='Private staging', settings={'maxPlayers': 4})
path = 'managed/' + sid


def call(route='managed', body=None, method=None):
    req = urllib.request.Request('http://127.0.0.1:18742/' + route, method=method,
                                 headers={'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json'},
                                 data=json.dumps(body).encode() if body is not None else None)
    with urllib.request.urlopen(req, timeout=40) as response:
        return json.load(response)


def deny(route, body=None):
    try:
        call(route, body)
    except urllib.error.HTTPError as error:
        if error.code == 403:
            return
        raise
    raise RuntimeError('Unexpected private room access')


def launch():
    call(body=request)
    for _ in range(120):
        data = call()
        job = data['jobs'].get(sid, {})
        if job.get('status') == 'failed':
            raise RuntimeError('Private room failed to start')
        for room in data['rooms']:
            if room['communityServerId'] == sid and job.get('status') == 'running':
                return room['roomId']
        time.sleep(1)
    raise TimeoutError('Room startup')


def verify():
    for _ in range(20):
        status = call(path + '/players')
        if status.get('players') == 0 and status.get('maxPlayers') == 4:
            return
        time.sleep(1)
    raise RuntimeError('Expected 0/4 players')


def snapshot(action, **values):
    return call(path + '/world-backups', dict(gameSlug=game, action=action, **values))


def run():
    folder = root/(game + '-servers')/('pb-' + sid)
    for phase in ('launch', 'recover', 'restore'):
        agent = subprocess.Popen(['node', '/srv/pb-agent/index.js'], cwd=root, env=env)
        try:
            for _ in range(80):
                if agent.poll() is not None:
                    raise RuntimeError('Agent exited')
                try:
                    call()
                    break
                except urllib.error.URLError:
                    time.sleep(.25)
            deny('updates')
            deny('managed', dict(request, communityServerId=secrets.token_hex(12)))
            deny(path + '/world-backups', dict(action='list', gameSlug='rust'))
            if phase == 'launch':
                rid = launch()
                assert folder.stat().st_uid == os.getuid() and folder.stat().st_mode & 0o077 == 0
                verify()
                time.sleep(12)
            elif phase == 'recover':
                assert any(r['roomId'] == rid for r in call()['rooms'])
                verify()
                assert call(path, method='DELETE')['ok']
            else:
                backup = snapshot('create')['backup']
                assert backup['files'] > 0
                level, = folder.rglob('level.dat')
                digest = hashlib.sha256(level.read_bytes()).digest()
                level.rename(root/'saved-level')
                snapshot('restore', backupId=backup['id'])
                assert hashlib.sha256(level.read_bytes()).digest() == digest
                launch()
                verify()
                assert call(path, method='DELETE')['ok']
            print('passed', game, phase, os.getuid(), os.stat('/proc/self/ns/net').st_ino)
        finally:
            agent.terminate()
            agent.wait(20)


if __name__ == '__main__':
    run()
