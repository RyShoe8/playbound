#!/usr/bin/python3
"""Register one Steam staging build and retire only the verified depot files.

Run as the game-host service user. The source inventory and mapping must be
operator reviewed and read-only. Never use on a production game directory.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import tempfile

STAGING = Path('/opt/playbound-host/staging')
STATE = Path('/var/lib')
APPROVED = Path('/etc/playbound-master-catalog/approved.json')
CATALOG = STATE/'playbound-master-catalog/server-masters.json.gz'
# Only reviewed staging installations. Nested depots have a separate Steam home.
NESTED = {'ark-survival-ascended', 'palworld', 'enshrouded'}
GAMES = NESTED | {'valheim', '7-days-to-die', 'rust', 'project-zomboid',
                  'satisfactory', 'ark-survival-evolved'}
SECTIONS = {'steamDepotFiles':'inventory', 'steamPacks':'small', 'steam':'files'}


def check(condition, msg):
    if not condition:
        raise ValueError(msg)


def read(path):
    check(path.resolve() == path and path.is_file(), 'Unexpected receipt path')
    return json.loads(path.read_bytes())


def validate(name, inv, small, large):
    check(name in GAMES and inv['files'] and inv['depots'] and inv['builds']
          and not inv['divergent'] and not inv['missingDepots'], 'Incomplete depot')
    for record in (inv, small, large):
        check(record['directory'] == name and record['builds'] == inv['builds']
              and record['depotIdentity'] == inv['depotIdentity'], 'Mixed versions')
    paths = set()
    big = {}
    for rel, size, sha, mode in inv['files']:
        path = Path(rel)
        check(path.parts and not path.is_absolute() and str(path)==rel and '..' not in path.parts
              and path.parts[0] != 'steamapps' and rel not in paths and size >= 0
              and 0 <= mode <= 0o777 and re.fullmatch('[0-9a-f]{40}', sha), 'Invalid Steam row')
        paths.add(rel)
        if size >= 8*1024**2:
            big[rel] = (size, sha)
    for row in small['files'] + large['files']:
        digest = row['sha256']
        check(re.fullmatch('[0-9a-f]{64}', digest) and row['bytes'] > 0 and
              row['key'] == f'artifacts/server-masters/v1/steam/{digest[:2]}/{digest}',
              'Invalid object identity')
    cursor = 0
    for row in small['files']:
        check(row['start'] == cursor and row['end'] > cursor, 'Pack gap or overlap')
        cursor = row['end']
    check(cursor == len(paths)-len(big) and small['format']=='tar.gz', 'Incomplete packs')
    for row in large['files']:
        check(big.pop(row['path'], None) == (row['bytes'], row['steamSha1']), 'Wrong large asset')
    check(not big, 'Missing large assets')


def publish(name, records):
    # Immutable receipts first. A missing inventory cannot pass registration.
    for section in ('steamPacks', 'steam', 'steamDepotFiles'):
        dest = STATE/('playbound-steam-master-'+SECTIONS[section])/(name+'.json')
        if dest.exists():
            check(read(dest)==records[section], 'Existing receipt differs')
            continue
        with tempfile.NamedTemporaryFile(dir=dest.parent) as tmp:
            tmp.write(json.dumps(records[section],separators=(',', ':')).encode())
            tmp.flush()
            os.fsync(tmp.fileno())
            os.link(tmp.name, dest)


def retire(name, records):
    import gzip
    registration = read(APPROVED)
    check(registration['games'].get(name)=='steam', 'Unregistered installation')
    blob = CATALOG.read_bytes()
    check(hashlib.sha256(blob).hexdigest()==registration['sha256'], 'Unapproved catalog')
    catalog = json.loads(gzip.decompress(blob))
    for section in SECTIONS:
        check(catalog[section][name] == records[section], 'Catalog mismatch')
    root = STAGING/name
    if name in NESTED:
        root /= 'master'
    check(root.resolve()==root and root.is_dir() and not root.is_mount(), 'Unsafe staging root')
    verified = []
    for rel, size, sha, mode in records['steamDepotFiles']['files']:
        item = root/rel
        check(item.resolve()==item, 'Unexpected link')
        if not item.exists():
            continue
        info = item.lstat()
        check(stat.S_ISREG(info.st_mode) and info.st_nlink==1 and info.st_size==size
              and info.st_dev==root.stat().st_dev and stat.S_IMODE(info.st_mode)==mode,
              'Staging file changed')
        with item.open('rb') as f:
            check(hashlib.file_digest(f,'sha1').hexdigest()==sha, 'Content changed')
        verified.append((item, info))
    for item, info in verified:
        check(item.resolve()==item and item.lstat().st_ino==info.st_ino
              and item.lstat().st_ctime_ns==info.st_ctime_ns, 'File changed during verification')
        item.unlink()
    print(name, 'released', len(verified), sum(info.st_size for _,info in verified), flush=True)


if __name__=='__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=['register','release'])
    parser.add_argument('inventory', type=Path)
    parser.add_argument('name', choices=sorted(GAMES))
    args = parser.parse_args()
    check(os.geteuid()!=0, 'Run as the unprivileged game-host account')
    filename = args.name+'.json'
    records = {'steamDepotFiles':read(args.inventory/filename),
               'steamPacks':read(STATE/'playbound-stage-small'/filename),
               'steam':read(STATE/'playbound-stage-large'/filename)}
    validate(args.name, *records.values())
    if args.action=='register':
        publish(args.name, records)
    else:
        retire(args.name, records)
