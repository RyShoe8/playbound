"""Run only in an isolated Ubuntu test namespace as an unprivileged user."""
import os
import argparse
import json
import subprocess
from unittest.mock import patch
from pathlib import Path
import socket
import tempfile
import time
import uuid

import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'services' / 'selfHosted'))
import agent
import connector


def exercise(games=None):
    if os.getuid() == 0 or {name for _, name in socket.if_nameindex()} != {'lo'}:
        raise RuntimeError('Use a disposable unprivileged network namespace with loopback only.')
    # Only inside the isolated namespace. Factorio contacts its account service
    # before binding a socket. Check the production settings first, then give
    # this test process an ephemeral config that works with loopback alone.
    spawn = subprocess.Popen

    def isolated_spawn(args, *positional, **kwargs):
        if str(args[0]).endswith('/bin/x64/factorio') and '--start-server' in args:
            args = list(args)
            index = args.index('--server-settings') + 1
            source = Path(args[index])
            config = json.loads(source.read_text())
            if config['require_user_verification'] is not True or any(config['visibility'].values()):
                raise RuntimeError('Unexpected Factorio account or listing settings')
            config['require_user_verification'] = False
            fixture = source.with_name('offline.json')
            fixture.write_text(json.dumps(config))
            args[index] = str(fixture)
        return spawn(args, *positional, **kwargs)

    with tempfile.TemporaryDirectory() as temp, patch.object(subprocess, 'Popen', isolated_spawn):
        agent.ROOT = connector.STATE = Path(temp)
        connector.local = agent.apply
        installed = set(connector.capabilities()['games'])
        targets = set(games or agent.GAMES)
        assert targets <= installed, targets - installed
        if not games:
            assert installed == targets, installed.symmetric_difference(targets)
        try:
            for game, spec in agent.GAMES.items():
                if game not in targets:
                    continue
                def run(action, **options):
                    payload = dict(action=action, game=game, room=min(2,spec.get('rooms',10)), **options)
                    result = connector.execute(dict(key=str(uuid.uuid4()), payload=payload))
                    for _ in range(120):
                        if result.get('phase') != 'starting': break
                        time.sleep(1)
                        result=connector.execute(dict(key=str(uuid.uuid4()),payload={**payload,'action':'status'}))
                    assert result['port'] == spec['port'] + payload['room'] - 1
                    return result

                if spec.get('lobby'):
                    assert run('start')['online']
                    assert 'limit' not in run('restart')
                    assert not run('stop')['online']
                    assert run('start')['online']
                    print(game, 'OK', flush=True)
                    continue
                assert not run('configure', limit=6)['online']
                status = run('start')
                assert status['online'] and status['limit'] == 6
                if game in ('space-station-14','unvanquished','bzflag','openttd','openarena','teeworlds','teeworlds:ddnet'):
                    assert status['players'] == 0
                for level in spec['maps']:
                    if level != status['map']:
                        status = run('map', map=level)
                    assert status['online'] and status['map'] == level
                assert run('restart')['online']
                assert not run('stop')['online']
                world = agent.ROOT / str(status['port']) / 'world'
                if game == 'rollercoaster-tycoon:openrct2':
                    assert agent.world_file(world).stat().st_size
                    assert not (world / 'save/pending.park').exists()
                if game == 'rimworld:rimworld-together':
                    config = json.loads((world / 'Configs/ServerConfig.json').read_text())
                    assert config['Port'] == status['port'] and config['MaxPlayers'] == 6
                    for key in ('UseUPnP', 'EnableServerBrowser', 'EnableServerTelemetry'):
                        assert config[key] is False
                assert run('backup')['backup']
                run('configure', limit=4)
                restored = run('restore')
                assert restored['limit'] == (4 if spec.get('world') else 6)
                if spec.get('world'):
                    assert restored['worldReady']
                    if game == 'rollercoaster-tycoon:openrct2':
                        assert agent.world_file(world).is_file()
                assert run('start')['online']
                print(game, 'OK', flush=True)
            assert len(agent.ROOMS) == len(targets)
            for child in agent.ROOMS.values():
                assert child.poll() is None
            agent.stop_all()
            assert not agent.ROOMS
            for name in targets:
                spec = agent.GAMES[name]
                if spec.get('world'):
                    assert agent.world_file(agent.ROOT / str(spec['port'] + min(2, spec.get('rooms', 10)) - 1) / 'world').stat().st_size
        finally:
            for port, child in list(agent.ROOMS.items()):
                try:
                    agent.stop(port)
                finally:
                    if child.poll() is None:
                        child.kill()
                        child.wait()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--game", action="append", choices=sorted(agent.GAMES))
    exercise(parser.parse_args().game)
