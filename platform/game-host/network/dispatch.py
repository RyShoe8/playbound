"""Deliver bounded traffic transitions separately from gameplay and reconciliation."""
import http.client
import json
import os
import time
from pathlib import Path

ROOT = Path('/var/lib/playbound-network')
STATE = Path('/var/lib/playbound-network-alerts')
FIELDS = ('at','key','kind','game','level','reasons','active','version','pps','filtered')
FAULTS = {'PROFILE_DENIED','PORT_DENIED','ORPHANED_ACCESS','PORT_CONFLICT','SOCKET_MISSING',
          'NETWORK_SYNC_FAILED','FIREWALL_DRIFT','LEASE_EXPIRED','MONITOR_FAILED'}


def read(name, default):
    path = ROOT / name
    return json.loads(path.read_text()) if path.exists() else default


def read_roster(reader):
    # leases.py writes {} while disarming and replacing the port map.
    # Only retry that marker. A missing file or a stale lease is still a fault.
    roster = reader('roster', None)
    for _ in range(10):
        if roster != {}:
            break
        time.sleep(.1)
        roster = reader('roster', None)
    return roster or {}


def queue(now):
    data = read('protection', {})
    history = read('history', [])
    for event in read('events', []):
        if now-86400 <= event['at'] <= now+5:
            yield {field:event[field] for field in FIELDS if field in event}
    for row in history:
        if row.get('code') in FAULTS and now-86400 <= row['at'] <= now+5:
            yield {'at':row['at'], 'code':row['code']}
    if not data.get('valid') or now-data.get('at',0)>30:
        yield {'at':now-now%1800,'code':'MONITOR_FAILED'}
    if now-read_roster(read).get('at',0)>125:
        yield {'at':now-now%1800,'code':'NETWORK_OFFLINE'}
    if (data.get('node') or {}).get('pressure'):
        yield {'at':now-now%1800,'code':'NODE_PRESSURE'}


def receiver_ready():
    # Wait for the web rollout without submitting credentials to a missing route.
    conn=http.client.HTTPSConnection('playbound.club',timeout=8)
    try:
        conn.request('HEAD','/api/cron/network-incidents')
        response=conn.getresponse()
        return response.status==204 and response.getheader('X-PlayBound-Receiver')=='network-v1'
    finally:
        conn.close()


def send(batch):
    # Fixed HTTPS destination. Never follow a redirect with the agent credential.
    conn = http.client.HTTPSConnection('playbound.club', timeout=12)
    try:
        conn.request('POST','/api/cron/network-incidents',json.dumps(batch),
                     {'Authorization':'Bearer '+os.environ['GAME_HOST_SECRET'],'Content-Type':'application/json'})
        response=conn.getresponse()
        if response.status!=200 or json.loads(response.read(512)).get('received')!=len(batch):
            raise RuntimeError('Delivery unconfirmed')
    finally:
        conn.close()


def drain(now):
    enrolled=STATE/'enrolled'
    if not enrolled.exists():
        enrolled.write_text(str(now-900))
    since=int(enrolled.read_text())
    receipt=STATE/'dispatched'
    seen=set(json.loads(receipt.read_text())) if receipt.exists() else set()
    pending={json.dumps(e,sort_keys=True):e for e in queue(now) if e["at"]>=since or e.get("code") in {"MONITOR_FAILED","NETWORK_OFFLINE","NODE_PRESSURE"}}
    batch=[k for k in pending if k not in seen][:32]
    if not batch:
        return
    send([pending[k] for k in batch])
    keys=seen.union(batch).intersection(pending)
    tmp=STATE/'dispatched.tmp'
    tmp.write_text(json.dumps(sorted(keys)))
    tmp.replace(receipt)


if __name__=='__main__':
    delay=10
    ready=False
    while True:
        try:
            if not ready:
                ready=receiver_ready()
                if not ready:
                    time.sleep(900)
                    continue
                print('Network incident receiver available',flush=True)
            drain(int(time.time()))
            delay=10
        except Exception as exc:
            delay=min(300,delay*2)
            print('Network incident delivery pending',type(exc).__name__,flush=True)
        time.sleep(delay)
