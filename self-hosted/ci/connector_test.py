"""No network, service manager or system directories required."""
import sys
import tempfile
import uuid
from pathlib import Path
from unittest.mock import patch

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'launcher/services/selfHosted'))
import connector

with tempfile.TemporaryDirectory() as folder:
    state = Path(folder)
    deployment = str(uuid.uuid4())
    job = str(uuid.uuid4())
    (state / 'machine').write_text(deployment)
    seen = []

    def transport(key, payload):
        assert payload['id'] == deployment
        seen.append((key, payload['op']))
        if len(seen) == 1:
            raise connector.Unauthorized()
        if payload['op'] == 'cloud':
            assert len(key) == 64 and seen[0][0] == key
            return {'id': deployment}
        if payload['op'] == 'poll':
            assert key == seen[0][0]
            assert 'idleCores' not in payload['capabilities']
            assert payload['capabilities']['availableMB'] == 4
            assert payload['capabilities']['totalMB'] == 16
            assert payload['capabilities']['diskTotal'] >= payload['capabilities']['free']
            assert payload['capabilities']['publicKey'] == 'A'*392
            assert 'counter-strike-2' not in payload['capabilities']['games']
            if len(seen) > 4:
                raise connector.Unauthorized()
            return {'job': {'key': job, 'lease': 'a'*64, 'payload': {'action': 'map', 'map': 'oa_dm4'}}}
        assert payload['op'] == 'ack' and key == 'a'*64
        assert payload['ok'] and payload['output']['map'] == 'oa_dm4'
        return {'ok': True}

    def local(request):
        if request == {'action': 'public-key'}:
            return {'publicKey': 'A'*392}
        assert request == {'action': 'map', 'map': 'oa_dm4', 'job': job, 'port': 27960}
        return {'rooms': [{'port': 27960, 'map': 'oa_dm4', 'state': 'online'}], 'free': 2048}

    # Absent or partial proc files must not interrupt enrollment or commands.
    (state/'memory').write_text("MemTotal: 16384 kB\nMemAvailable: 4096 kB\n")
    (state/'stats').write_text("cpu 1 2\n")
    def fixture_path(value):
        return {"/etc/playbound-cloud-id": state/"machine", "/proc/stat": state/"stats",
                "/proc/meminfo": state/"memory"}.get(value, state/"absent")

    # The installer marker alone cannot qualify a host whose owner files were removed.
    engine = state / 'quake-ii-original'
    (engine/'baseq2').mkdir(parents=True)
    for name in ['.forge-ready','q2ded','baseq2/game.so','baseq2/pak0.pak','baseq2/pak1.pak']:
        (engine/name).write_bytes(b'test')
    (engine/'q2ded').chmod(0o755)
    with patch.object(connector, 'Path', return_value=state), patch.object(connector.os.path, 'lexists', return_value=False):
        assert not connector.bundled_game('quake-ii-enhanced:original')
        (engine/'baseq2/pak2.pak').write_bytes(b'test')
        assert connector.bundled_game('quake-ii-enhanced:original')
        assert not connector.bundled_game('quake-ii-enhanced')
        (engine/'.forge-ready').unlink()
        assert not connector.bundled_game('quake-ii-enhanced:original')

    original = connector.tick
    with patch.object(connector, 'STATE', state), patch.object(connector, 'Path', fixture_path), \
         patch.object(connector, 'forge', return_value={'games': []}), \
         patch.object(connector, 'send', transport), patch.object(connector, 'local', local), \
         patch.object(connector, 'tick', lambda data: original(data, transport)), \
         patch.object(sys, 'argv', ['connector', 'cloud']), patch.object(connector.time, 'sleep'):
        connector.serve()
        connector.serve()
    assert [op for _,op in seen] == ['cloud','cloud','poll','ack','poll','poll']
    assert (state/'enrolled').exists()
    print('Ubuntu offline identity, retry, enrollment, map change, acknowledgement and revocation passed.')
