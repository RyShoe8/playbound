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
            if len(seen) > 4:
                raise connector.Unauthorized()
            return {'job': {'key': job, 'lease': 'a'*64, 'payload': {'action': 'map', 'map': 'oa_dm4'}}}
        assert payload['op'] == 'ack' and key == 'a'*64
        assert payload['ok'] and payload['output']['map'] == 'oa_dm4'
        return {'ok': True}

    def local(request):
        assert request == {'action': 'map', 'map': 'oa_dm4', 'job': job}
        return {'rooms': [{'port': 27960, 'map': 'oa_dm4', 'state': 'online'}], 'free': 2048}

    original = connector.tick
    with patch.object(connector, 'STATE', state), patch.object(connector, 'Path', lambda _: state/'machine'), \
         patch.object(connector, 'send', transport), patch.object(connector, 'local', local), \
         patch.object(connector, 'tick', lambda data: original(data, transport)), \
         patch.object(sys, 'argv', ['connector', 'cloud']), patch.object(connector.time, 'sleep'):
        connector.serve()
        connector.serve()
    assert [op for _,op in seen] == ['cloud','cloud','poll','ack','poll','poll']
    assert (state/'enrolled').exists()
    print('Ubuntu offline identity, retry, enrollment, map change, acknowledgement and revocation passed.')
