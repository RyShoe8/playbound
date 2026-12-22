#!/usr/bin/python3
"""Read one checksum-pinned engine; never extract package paths or save data."""
import hashlib
import json
import os
from pathlib import Path
import resource
import subprocess
import sys
import tarfile
import tempfile


def extract(archive, destination, profile):
    if profile['format'] == 'deb':
        members=subprocess.check_output(['/usr/bin/ar','t',str(archive)],timeout=10).decode().splitlines()
        payloads=[name for name in members if name in ('data.tar.xz','data.tar.zst','data.tar.gz')]
        if len(payloads)!=1: raise ValueError('ambiguous Debian payload')
        with tempfile.TemporaryFile(dir=Path(archive).parent) as payload:
            subprocess.run(['/usr/bin/ar','p',str(archive),payloads[0]],stdout=payload,check=True,timeout=30)
            if payload.tell()>32*1024**2: raise ValueError('oversized Debian payload')
            payload.seek(0)
            return extract(payload,destination,{**profile,'format':'tar'})
    if Path(destination).exists() or Path(destination).is_symlink():
        raise ValueError('output must be new')
    member = profile['member']
    checked_member = member[2:] if member.startswith('./') else member
    if checked_member.startswith('/') or '\\' in checked_member or any(p in ('', '.', '..') for p in checked_member.split('/')):
        raise ValueError('invalid reviewed member')
    if profile['format'] == 'tar':
        with (tarfile.open(fileobj=archive) if hasattr(archive,'read') else tarfile.open(archive)) as bundle:
            matches = 0
            data = None
            for i, entry in enumerate(bundle):
                if i > (30000 if profile.get('name') == 'Red Eclipse' else 10000): raise ValueError('too many archive entries')
                if entry.name != member: continue
                matches += 1
                if matches > 1 or not entry.isfile() or entry.size != profile['bytes']:
                    raise ValueError('missing, duplicate or special engine')
                # Read while iterating. Seeking back through a large bz2 archive
                # after the final entry decompresses the whole package twice.
                with bundle.extractfile(entry) as source:
                    data = source.read(profile['bytes'] + 1)
            if matches != 1 or data is None:
                raise ValueError('missing, duplicate or special engine')
    elif profile['format'] == '7z':
        # Archive bytes have already been pinned. No paths are ever written by 7z.
        exe = '/usr/bin/7z' if os.path.isfile('/usr/bin/7z') else '/usr/bin/7zz'
        listing = subprocess.run([exe, 'l', '-slt', str(archive)], check=True, timeout=30, stdout=subprocess.PIPE).stdout
        if len(listing) > 1024*1024 or listing.decode().splitlines().count('Path = '+member) != 1:
            raise ValueError('duplicate or missing engine')
        child = subprocess.Popen([exe, 'x', '-so', str(archive), member], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
        try:
            data = child.stdout.read(profile['bytes'] + 1)
            if len(data) > profile['bytes']: raise ValueError('oversized engine')
            if child.wait(timeout=30) != 0: raise ValueError('7z failed')
        finally:
            if child.poll() is None: child.kill()
            child.wait(); child.stdout.close()
    else: raise ValueError('unsupported archive')
    if len(data) != profile['bytes'] or hashlib.sha256(data).hexdigest() != profile['sha256']:
        raise ValueError('engine checksum mismatch')
    fd = os.open(destination, os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW, 0o755)
    with os.fdopen(fd, 'wb') as out:
        out.write(data); out.flush(); os.fsync(out.fileno())


if __name__ == '__main__':
    try:
        if len(sys.argv) != 4: raise ValueError('fixed key, archive and output required')
        resource.setrlimit(resource.RLIMIT_AS, (256*1024**2, 256*1024**2))
        cpu_seconds = 360 if sys.argv[1] == 'red-eclipse' else 120
        resource.setrlimit(resource.RLIMIT_CPU, (cpu_seconds, cpu_seconds))
        resource.setrlimit(resource.RLIMIT_FSIZE, (32*1024**2, 32*1024**2))
        profiles = json.loads(Path(__file__).with_name('reviewedComponentProfiles.json').read_text())
        extract(sys.argv[2], sys.argv[3], profiles[sys.argv[1]])
    except Exception:
        print('Reviewed component archive failed bounded validation', file=sys.stderr)
        sys.exit(1)
