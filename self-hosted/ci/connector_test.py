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

    for key, files in {
        'star-wars-jedi-knight-ii': ['linux-amd64/jk2mvded', 'base/assetsmv.pk3', 'base/assetsmv2.pk3',
                                     *[f'base/assets{i}.pk3' for i in (0, 1, 2, 5)]],
        'medal-of-honor-allied-assault': ['omohaaded', 'game.so', *[f'main/Pak{i}.pk3' for i in range(6)], 'main/pak6.pk3'],
        'unreal-tournament': ['System/ucc-bin-amd64', 'System/Engine.so', 'System/Core.so', 'System/libSDL3.so.0',
                              'System/Botpack.u', 'System/Default.ini', 'Maps/DM-Deck16][.unr'],
    }.items():
        root = state/key
        for item in ['.forge-ready', *files]:
            (root/item).parent.mkdir(parents=True, exist_ok=True)
            (root/item).write_bytes(b'test')
        (root/files[0]).chmod(0o755)
        with patch.object(connector, 'Path', return_value=state), patch.object(connector.os.path, 'lexists', return_value=False):
            assert connector.bundled_game(key)
            (root/files[-1]).unlink()
            assert not connector.bundled_game(key)

    arma = 'arma-cold-war-assault-remastered'
    for name in ['PoseidonServer', '.forge-ready', 'BIN/CONFIG.BIN','DTA/Abel.pbo','Worlds/abel.wrp','MPMissions/test/mission.sqm']:
        (state/arma/name).parent.mkdir(parents=True, exist_ok=True)
        (state/arma/name).write_bytes(b'test')
    (state/arma/'PoseidonServer').chmod(0o755)
    with patch.object(connector, 'Path', return_value=state), patch.object(connector.os.path, 'lexists', return_value=False):
        assert connector.bundled_game(arma)
        for edition in [':csla-ii', ':fdfmod']:
            key = arma + edition
            assert not connector.bundled_game(key)
            mod = connector.FORGE[key]['cwrMod']
            package = state/mod['package']
            root = package/'mods'/mod['folder']
            for name in ['mod.json', *mod['files']]:
                (root/name).parent.mkdir(parents=True, exist_ok=True)
                (root/name).write_bytes(b'test')
            assert not connector.bundled_game(key)
            (package/'.forge-ready').touch()
            assert connector.bundled_game(key)
            (root/mod['files'][0]).unlink()
            assert not connector.bundled_game(key)
            assert connector.bundled_game(arma)

    vintage = state / 'vintage-story'
    for name in ['.forge-ready', 'dotnet/dotnet', 'dotnet/host/fxr/10.0.16/libhostfxr.so',
                 'VintagestoryServer.dll', 'VintagestoryServer.runtimeconfig.json', 'VintagestoryAPI.dll',
                 'VintagestoryLib.dll', 'Mods/VSEssentials.dll', 'Mods/VSCreativeMod.dll', 'Mods/VSSurvivalMod.dll']:
        (vintage/name).parent.mkdir(parents=True, exist_ok=True)
        (vintage/name).write_bytes(b'test')
    (vintage/'dotnet/dotnet').chmod(0o755)
    with patch.object(connector, 'Path', return_value=state), patch.object(connector.os.path, 'lexists', return_value=False):
        assert connector.bundled_game('vintage-story')
        (vintage/'Mods/VSSurvivalMod.dll').unlink()
        assert not connector.bundled_game('vintage-story')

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
