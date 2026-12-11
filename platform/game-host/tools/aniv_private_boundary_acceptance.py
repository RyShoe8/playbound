#!/usr/bin/python3 -I
"""Operator-only, disposable namespace/UID/filesystem/resource acceptance.

Does not use a Steam token, start a game, or modify a managed room.
"""
import importlib.util
import json
import os
from pathlib import Path
import pwd
import subprocess
import tempfile


def main():
    if os.getuid() != 0 or os.environ.get('SUDO_USER'):
        raise SystemExit('Direct root operator required')
    helper = Path(__file__).with_name('aniv-host.py')
    spec = importlib.util.spec_from_file_location('aniv', helper)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    namespace = 'pb-aniv-27715'
    if namespace in subprocess.check_output(['ip', 'netns', 'list'], text=True):
        raise SystemExit('Acceptance slot is occupied; no changes made')
    subprocess.run(['ip', 'netns', 'add', namespace], check=True)
    try:
        with tempfile.TemporaryDirectory(prefix='pb-aniv-boundary-') as temporary:
            account = pwd.getpwnam('nobody')
            subprocess.run(['/usr/bin/setfacl', '-m', f'u:{account.pw_uid}:--x', temporary], check=True)
            descriptors = []
            for name in ('home', 'data'):
                directory = Path(temporary) / name
                directory.mkdir(mode=0o700)
                os.chown(directory, account.pw_uid, account.pw_gid)
                descriptors.append(os.open(directory, os.O_RDONLY | os.O_DIRECTORY))
            assets = module.sealed_assets()
            gate, release = os.pipe()
            child = None
            try:
                command = module.private_command(account, *descriptors, assets, gate, namespace, {'PATH': '/usr/bin:/bin'}, 'fixture')
                probe = '''import os,json
assert os.getuid()==65534
assert not os.getgroups()
assert not os.path.exists('/var/lib/playbound-host')
assert not os.path.exists('/etc/passwd')
assert not os.path.exists('/server/gslt.txt')
assert not os.access('/game/aniv_server.x86_64', os.W_OK)
status=dict(line.split(':',1) for line in open('/proc/self/status') if ':' in line)
assert int(status['CapEff'].strip(),16)==0
assert status['NoNewPrivs'].strip()=='1'
open('/server/data/probe','w').write('owned')
print(json.dumps({'uid':os.getuid(),'groups':os.getgroups(),'privateDataWritable':True,'hostFilesHidden':True}))
'''
                command = command[:command.index('/game/aniv_server.x86_64')] + ['/usr/bin/python3', '-c', probe]
                child = subprocess.Popen(command, pass_fds=(*descriptors, assets, gate), stdout=subprocess.PIPE, stderr=subprocess.PIPE)
                try:
                    scope = module.place_private_scope('fffffffffffffffffffffff2', child.pid, {'cpuMillis': 1500, 'memoryMiB': 768})
                except Exception:
                    scope_dir = Path('/sys/fs/cgroup/system.slice') / f'playbound-aniv-fffffffffffffffffffffff2-{child.pid}.scope'
                    print(json.dumps({name: (scope_dir / name).read_text().strip() for name in ('cpu.max', 'memory.max', 'memory.swap.max', 'pids.max')}))
                    print('process cgroup:', Path(f'/proc/{child.pid}/cgroup').read_text().strip())
                    child.kill()
                    output, error = child.communicate(timeout=5)
                    print('probe error:', error.decode(errors='replace'))
                    raise
                os.write(release, b'1')
                output, error = child.communicate(timeout=15)
                if child.returncode:
                    raise RuntimeError(error.decode(errors='replace'))
                print(json.dumps({'scope': scope, 'boundary': json.loads(output)}))
            finally:
                if child is not None and child.poll() is None:
                    child.kill()
                    child.wait()
                for descriptor in [*descriptors, assets, gate, release]:
                    os.close(descriptor)
    finally:
        subprocess.run(['ip', 'netns', 'delete', namespace], check=True)


if __name__ == '__main__':
    main()
