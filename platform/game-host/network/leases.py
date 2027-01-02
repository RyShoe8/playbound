#!/usr/bin/python3 -I
"""Only the local host agent can submit a complete, typed room snapshot."""
import json, os, re, socket, struct, subprocess, time, sys, hashlib
from pathlib import Path

ROOT = Path('/var/lib/playbound-network')
SOCK = '/run/playbound-network/control.sock'
PROFILES = json.loads(Path(__file__).with_name('room-ports.json').read_text())
TTL = 300
MARK = '0x50424c31'
TABLE = 'pb_room_leases'
BOOT = Path('/proc/sys/kernel/random/boot_id').read_text().strip() if sys.platform=='linux' else ''
ID = re.compile(r'[A-Za-z0-9_-]{1,96}')

def ports(game, port):
    if not isinstance(game,str) or game not in PROFILES or type(port)!=int:
        raise ValueError('PROFILE_DENIED')
    spec=PROFILES[game]
    if not spec['first']<=port<=spec['last'] or (port-spec['first'])%spec['stride']:
        raise ValueError('PORT_DENIED')
    result=set()
    for value in spec['public']:
        proto,_,delta=value.partition('+')
        number=port+int(delta or 0)
        if proto not in ('udp','tcp') or number>spec['last'] or number<1024 or number in (3478,8741,10000,33073):
            raise ValueError('PORT_DENIED')
        result.add((proto,number))
    return result

def process(pid):
    try:
        fields=Path(f'/proc/{pid}/stat').read_bytes().rsplit(b') ',1)[1].split()
        return int(fields[1]),BOOT+':'+fields[19].decode()
    except (OSError,ValueError,IndexError):
        return None,None

def socket_owners():
    # Resolve only non-loopback, non-connected UDP sockets and TCP listeners.
    sockets={}
    for proto in ('udp','tcp'):
        for suffix in ('','6'):
            file=Path('/proc/net/'+proto+suffix)
            if not file.exists():continue
            for line in file.read_text().splitlines()[1:]:
                f=line.split()
                if f[3]!=('0A' if proto=='tcp' else '07'):continue
                ip,port=f[1].split(':')
                # Java can bind 127.0.0.1 as ::ffff:127.0.0.1 in tcp6.
                # A staging listener must never qualify for a public lease.
                if ip=='00000000000000000000000001000000':continue
                if ip.endswith('7F') and (not suffix or ip.startswith('0000000000000000FFFF0000')):continue
                sockets.setdefault((proto,int(port,16)),set()).add(f[9])
    return sockets

def owns(pid,identity,sockets,expected):
    if type(pid)!=int or pid<2 or not identity or process(pid)[1]!=identity:return set()
    wanted=set().union(*(sockets.get(addr,set()) for addr in expected))
    if not wanted:return set()
    pending=[pid]
    seen=set()
    inodes=set()
    while pending and len(seen)<512:
        child=pending.pop()
        if child in seen:continue
        seen.add(child)
        proc=Path('/proc')/str(child)
        try:
            for fd in (proc/'fd').iterdir():
                try:link=os.readlink(fd)
                except OSError:continue
                if link.startswith('socket:['):inodes.add(link[8:-1])
            if wanted<=inodes:break
            for task in (proc/'task').iterdir():
                try:pending.extend(map(int,(task/'children').read_text().split()))
                except OSError:pass
        except OSError:continue
    if process(pid)[1]!=identity:return set()
    matches={addr for addr in expected if sockets.get(addr) and sockets[addr]<=inodes}
    # Wine owns the SoF query socket in a separately reparented process.
    # Require the game socket itself and the same UID's wineserver for its pair.
    for proto,p in tuple(matches):
        aux=('udp',p+1)
        if proto!='udp' or not 28910<=p<=28948 or aux not in expected or not sockets.get(aux):continue
        for peer in Path('/proc').glob('[0-9]*'):
            try:
                if (peer/'comm').read_text().strip() not in ('wineserver64','wineserver'):continue
                if peer.stat().st_uid!=Path('/proc',str(pid)).stat().st_uid:continue
                if sockets[aux]<={os.readlink(fd)[8:-1] for fd in (peer/'fd').iterdir()}:
                    matches.add(aux)
                    break
            except OSError:pass
    return matches

def plan(rows,blocked,owner):
    if not isinstance(rows,list) or len(rows)>512:raise ValueError('PROFILE_DENIED')
    leases={}
    report=[]
    ids=set()
    for r in rows:
        key=r.get('key') if isinstance(r,dict) else None
        if not isinstance(key,str) or not ID.fullmatch(key) or key in ids:raise ValueError('PROFILE_DENIED')
        ids.add(key)
        game,port=r.get('game'),r.get('port')
        expected=ports(game,port)
        actual=set() if key in blocked else owner(r,expected)
        if not actual<=expected:raise ValueError('PORT_DENIED')
        if leases.keys() & actual:raise ValueError('PORT_CONFLICT')
        # Spacemen uses Steam networking. Only its server query socket binds locally.
        # Require ownership of that exact socket before opening the single-port lease.
        primary = port+1 if game == 'unfortunate-spacemen' else port
        # Bedrock requires TCP signaling. Its UDP client transport alone
        # cannot demonstrate a working server on this edition.
        bound = ('tcp',primary) in actual if game=='minecraft-bedrock' else any(p==primary for _,p in actual)
        state='quarantined' if key in blocked else 'relay' if not expected else (
            'open' if bound else 'unbound')
        if state!='open':actual=set()
        for addr in actual:leases[addr]=key
        report.append(dict(key=key,game=game,limits=sorted(set(PROFILES[game]['limits'].values())),kind=r.get('kind'),port=port,state=state,
                           ports=[f'{p}/{proto}' for proto,p in sorted(actual)],reserved=len(expected)))
    return leases,report

def renew(leases):
    # Keep the input chain intact across renewals, including NetBird's
    # managed interface rule. All set updates commit atomically.
    lines=[]
    for proto in ('tcp','udp'):
        name=proto+'_leases'
        lines.append(f'flush set inet {TABLE} {name}')
        ports=sorted(p for t,p in leases if t==proto)
        if ports:lines.append(f'add element inet {TABLE} {name} {{ '+', '.join(map(str,ports))+' }')
    return '\n'.join(lines)+'\n'

# Packets per second and burst, per (source address, leased destination port).
# The traffic selector is part of the profile. Never classify by port alone.
RATES = {
    'connect': (20, 80, 'ct state new tcp flags & (syn | ack | rst | fin) == syn'),
    'source': (12, 48, '@th,64,32 0xffffffff @th,96,8 { 0x54, 0x55, 0x56 }'),
    'quake': (12, 48, '@th,64,32 0xffffffff @th,96,32 { 0x67657473, 0x67657469 }'),
    'mohaa': (12, 48, '@th,64,32 0xffffffff @th,96,8 0x02 @th,104,32 { 0x67657473, 0x67657469 }'),
    'query': (30, 120, ''),
    'initial': (600, 1800, 'ct state new'),
    'busy': (2000, 5000, 'ct state new'),
}

def limit_groups():
    groups={key:set() for key in RATES}
    assigned={}
    for game,spec in PROFILES.items():
        if set(spec['limits'])!=set(spec['public']):raise ValueError('Incomplete limits for '+game)
        for offset,kind in spec['limits'].items():
            proto,_,delta=offset.partition('+')
            if kind not in RATES or (kind=='connect')!=(proto=='tcp'):
                raise ValueError('Incorrect traffic class for '+game)
            for base in range(spec['first'],spec['last']+1,spec['stride']):
                try:valid=ports(game,base)
                except ValueError:
                    # The final incomplete port bundle is not allocatable.
                    if base+max(int(v.partition('+')[2] or 0) for v in spec['public'])>spec['last']:continue
                    raise
                number=base+int(delta or 0)
                if (proto,number) not in valid or assigned.setdefault((proto,number),kind)!=kind:
                    raise ValueError('Conflicting port policies for '+game)
                groups[kind].add(number)
                if kind in ('source','quake','mohaa'):groups['busy'].add(number)
    return groups

def rate_rules(lines):
    rules=[]
    for kind,numbers in limit_groups().items():
        if not numbers:continue
        proto='tcp' if kind=='connect' else 'udp'
        rate,burst,selector=RATES[kind]
        values=', '.join(map(str,sorted(numbers)))
        lines.append(f' set ports_{kind} {{ type inet_service; flags constant; elements = {{ {values} }}; }}')
        lines.append(f' counter dropped_{kind} {{ }}')
        for family,addr in [('ip','ipv4_addr'),('ip6','ipv6_addr')]:
            name=f'meter_{kind}_{family}'
            lines.append(f' set {name} {{ type {addr} . inet_service; flags dynamic,timeout; size 8192; timeout 30s; }}')
            rules.append(f' meta nfproto {addr[:4]} {proto} dport @{proto}_leases {proto} dport @ports_{kind} {selector} '
                         f'update @{name} {{ {family} saddr . {proto} dport limit rate over {rate}/second burst {burst} packets }} '
                         f'counter name dropped_{kind} drop')
    return rules

def rules_snapshot():
    # Never dump player address sets for status or drift checks.
    data=json.loads(run(['/usr/sbin/nft','-jt','list','table','inet',TABLE]))
    for proto in ('tcp','udp'):
        details=json.loads(run(['/usr/sbin/nft','-j','list','set','inet',TABLE,proto+'_leases']))
        data['nftables'].extend(item for item in details['nftables'] if 'set' in item)
    return data

def rate_counts(data):
    return {item['counter']['name'][8:]:item['counter']['packets'] for item in data['nftables']
            if 'counter' in item and item['counter']['name'].startswith('dropped_')}

def batch(leases):
    # Replace only our table in a single netlink transaction. UFW retains policy.
    lines=[f'add table inet {TABLE}',f'delete table inet {TABLE}',f'table inet {TABLE} {{']
    rules=[]
    for proto in ('tcp','udp'):
        ns=sorted(p for t,p in leases if t==proto)
        elements='elements = { '+', '.join(map(str,ns))+' };' if ns else ''
        lines.append(f' set {proto}_leases {{ type inet_service; flags timeout; timeout {TTL}s; {elements} }}')
        rules.append(f' {proto} dport @{proto}_leases meta mark set {MARK} accept')
    limits=rate_rules(lines)
    lines.extend([' chain games { type filter hook input priority -5; policy accept;',
                  ' iifname "lo" return',' ct direction reply return',' ct state invalid return',*limits,*rules])
    # Also close existing flows when their lease is removed. Never mask the
    # NetBird TURN relay range, which has an independent infrastructure rule.
    for proto in ('tcp','udp'):
        managed=set()
        for game,spec in PROFILES.items():
            for port in range(spec['first'],spec['last']+1,spec['stride']):
                try:managed.update(p for t,p in ports(game,port) if t==proto and (t!='udp' or p<49152))
                except ValueError:continue
        lines.append(' '+proto+' dport { '+', '.join(map(str,sorted(managed)))+' } drop')
    return '\n'.join(lines+[' }','}',''])

def run(argv,data=None):
    return subprocess.run(argv,input=data,text=True,capture_output=True,timeout=5,check=True).stdout

def bridge():
    # Runtime-only, exact packet mark from the earlier nft input hook.
    changed=False
    for tool,chain in [('/usr/sbin/iptables','ufw-user-input'),('/usr/sbin/ip6tables','ufw6-user-input')]:
        rule=[chain,'-m','mark','--mark',MARK,'-m','conntrack','--ctstate','NEW','-j','ACCEPT']
        try:run([tool,'-w','2','-C',*rule])
        except subprocess.CalledProcessError:
            run([tool,'-w','2','-A',*rule])
            changed=True
    return changed

def write(name,obj):
    tmp=ROOT/(name+'.tmp')
    tmp.write_text(json.dumps(obj))
    tmp.replace(ROOT/name)

def load(name,default):
    path=ROOT/name
    return json.loads(path.read_text()) if path.exists() else default

def audit(code,key='',detail=''):
    history=load('history',[])
    now=int(time.time())
    if any(x['code']==code and x['key']==key and x['detail']==detail and now-x['at']<30 for x in history[-12:]):return
    history.append(dict(at=now,code=code,key=key,detail=detail))
    write('history',history[-250:])
    print(code,key,detail,flush=True)

def observed_ports(data):
    pairs=set()
    for item in data['nftables']:
        spec=item.get('set',{})
        if spec.get('name') not in ('tcp_leases','udp_leases'):continue
        for x in spec.get('elem',[]):
            pairs.add((spec['name'][:3],x['elem']['val'] if isinstance(x,dict) else x))
    return pairs

def fingerprint():
    data=rules_snapshot()
    for item in data['nftables']:
        if 'counter' in item:
            item['counter'].pop('packets',None)
            item['counter'].pop('bytes',None)
    # NetBird inserts a counter/accept rule for its own tunnel after the
    # input hook appears. Only normalize that exact managed interface rule.
    def tunnel(item):
        expr=item.get('rule',{}).get('expr',[])
        return (len(expr)==3 and expr[0]=={'match':{'op':'==','left':{'meta':{'key':'iifname'}},'right':'wt0'}}
                and set(expr[1])=={'counter'} and expr[2]=={'accept':None})
    data['nftables']=[item for item in data['nftables'] if not tunnel(item)]
    for item in data['nftables']:
        # nft may render a freshly timed entry as an integer, then as
        # {"elem":{"val":port,"expires":...}} when the first second elapses.
        spec=item.get('set')
        if spec and 'elem' in spec:
            spec['elem']=sorted(x['elem']['val'] if isinstance(x,dict) else x for x in spec['elem'])
    def stable(obj):
        if isinstance(obj,dict):return {k:stable(v) for k,v in obj.items() if k not in ('expires','handle','metainfo')}
        if isinstance(obj,list):return list(map(stable,obj))
        return obj
    return hashlib.sha256(json.dumps(stable(data),sort_keys=True).encode()).hexdigest()

from contextlib import contextmanager

@contextmanager
def policy_lock():
    with (ROOT/'policy.lock').open('a') as lock:
        if sys.platform=='linux':
            import fcntl
            fcntl.flock(lock,fcntl.LOCK_EX)
        yield


def disarm():
    # The observer records its own set names before arming. A failed flush
    # must not let a new tenant inherit another room's temporary rules.
    armed=load('armed',[])
    if armed:
        commands=''.join(f'flush set inet pb_watch armed_{name}\n' for name in armed if name in RATES)
        try:
            subprocess.run(['/usr/sbin/nft','-f','-'],input=commands,text=True,check=True,timeout=2)
        except subprocess.CalledProcessError:
            if subprocess.run(['/usr/sbin/nft','list','table','inet','pb_watch'],capture_output=True).returncode==0:
                raise
        write('armed',[])


def save_roster(report, rows, now):
    rooms=[]
    for room, raw in zip(report, rows):
        edition=raw.get('edition')
        players=raw.get('players')
        rooms.append(dict(room,instance=raw.get('pid'),
                          edition=edition if isinstance(edition,str) and ID.fullmatch(edition) else '',
                          players=players if type(players)==int and 0<=players<=10000 else None))
    write('roster',dict(rooms=rooms,boot=BOOT,at=now))


def observation(key=None,period=60):
    try:
        data=load('protection',None)
        if not data:return None
        if not data.get('valid') or not 0<=time.time()-data['at']<=25:
            data.update(valid=False,rooms={},node=None)
        if key:
            import sqlite3
            if not ID.fullmatch(key) or period not in (5,60,300,3600):raise ValueError('PROFILE_DENIED')
            db=sqlite3.connect((ROOT/'samples.db').as_uri()+'?mode=ro',uri=True,timeout=.1)
            try:
                data['series']=list(reversed(db.execute(
                    'SELECT t,round(pps/n,1),round(rejected/n,1),round(filtered/n,1),round(rx/n),round(tx/n) '
                    'FROM samples WHERE period=? AND k=? ORDER BY t DESC LIMIT 2016',(period,key)).fetchall()))
                data['events']=[e for e in load('events',[]) if e['key']==key][-120:]
                data['rooms']={key:data['rooms'][key]} if key in data['rooms'] else {}
            finally:db.close()
        return data
    except (ValueError,KeyError,OSError,TypeError):
        return None


def configure(rows,action,key,actor):
    room=next((r for r in rows if r['key']==key and r['state']=='open'),None)
    if not room or not actor:raise ValueError('PROFILE_DENIED')
    now=int(time.time())
    modes={k:v for k,v in load('modes',{}).items() if v['until']>now}
    if action in ('elevate','auto'):
        snapshot=observation() or {}
        m=snapshot.get('rooms',{}).get(key,{})
        if not (snapshot.get('enabled') and m.get('ready') and m.get('supported')):
            raise ValueError('MODE_UNAVAILABLE')
    modes[key]=dict(mode=action,game=room['game'],until=now+(900 if action=='elevate' else 30*86400))
    write('modes',modes)
    audit(action,key,actor)


class Manager:
    def __init__(self):
        self.blocked=set(load('blocked',[]))
        self.digest=None
        self.last=0
        self.rows=[]
        self.leases={}
        self.failures=set()
    def dispatch(self,req):
        action=req.get('action')
        key=req.get('key')
        actor=req.get('actor')
        actor=actor if isinstance(actor,str) and ID.fullmatch(actor) else ''
        if action in ('observe','elevate','auto','baseline'):
            configure(self.rows,action,key,actor)
        if action=='detail' and (not isinstance(key,str) or not ID.fullmatch(key)):
            raise ValueError('PROFILE_DENIED')
        if action in ('block','release'):
            if not isinstance(key,str) or not ID.fullmatch(key):raise ValueError('PROFILE_DENIED')
            if action=='block' and not any(row['key']==key for row in self.rows):raise ValueError('UNKNOWN_ROOM')
            (self.blocked.add if action=='block' else self.blocked.discard)(key)
            write('blocked',sorted(self.blocked))
            audit(action,key,actor)
        if action in ('sync','block','release'):
            sockets=socket_owners()
            leases,report=plan(req.get('rooms'),self.blocked,lambda r,e:owns(r.get('pid'),r.get('identity'),sockets,e))
            if self.last and time.time()-self.last>TTL:audit('LEASE_EXPIRED')
            drift=False
            if self.digest:
                try:drift=fingerprint()!=self.digest
                except subprocess.CalledProcessError:drift=True
                if drift:audit('FIREWALL_DRIFT')
            with policy_lock():
                if self.leases!=leases:
                    disarm()
                    write('roster',{})
                run(['/usr/sbin/nft','-f','-'],batch(leases) if drift or not self.digest else renew(leases))
            if bridge() and self.last:audit('FIREWALL_DRIFT','','bridge repaired')
            self.digest=fingerprint()
            for addr in leases.keys() | self.leases.keys():
                if self.leases.get(addr)==leases.get(addr):continue
                label=f'{addr[1]}/{addr[0]}'
                if addr in self.leases:audit('closed',self.leases[addr],label)
                if addr in leases:audit('opened',leases[addr],label)
            for row in report:
                if row['state']=='unbound' and row['key'] not in self.failures:audit('SOCKET_MISSING',row['key'],row['game'])
            self.failures={r['key'] for r in report if r['state']=='unbound'}
            self.rows,self.leases,self.last=report,leases,int(time.time())
            try:save_roster(report,req['rooms'],self.last)
            except OSError:audit('MONITOR_FAILED')
        elif action not in ('status','detail','observe','auto','baseline','elevate'):raise ValueError('UNKNOWN_ACTION')
        orphans=0
        counts={}
        if action=='status':
            snapshot=rules_snapshot()
            counts=rate_counts(snapshot)
            # After a restart, ports of running rooms stay open until the first sync names them.
            # The kernel still expires any port that no sync renews.
            if self.last:
                active=observed_ports(snapshot)
                orphans=len(active-self.leases.keys())
                if orphans:audit('ORPHANED_ACCESS','',str(orphans))
                if active!=self.leases.keys():audit('FIREWALL_DRIFT')
        return dict(ok=True,protection=observation(key,req.get('period',60)) if action=='detail' else
                    observation() if action=='status' else None,updated=self.last,expires=self.last+TTL,rooms=self.rows,orphans=orphans,rateDrops=counts,
                    blocked=sorted(self.blocked),history=load('history',[])[-60:])

def main():
    os.umask(0o077)
    manager=Manager()
    sock=socket.socket(socket.AF_UNIX)
    Path(SOCK).unlink(missing_ok=True)
    sock.bind(SOCK)
    os.chmod(SOCK,0o660)
    sock.listen(8)
    while True:
        conn,_=sock.accept()
        with conn:
            conn.settimeout(3)
            try:
                pid,uid,_=struct.unpack('3i',conn.getsockopt(socket.SOL_SOCKET,socket.SO_PEERCRED,12))
                if pid!=int(run(['/usr/bin/systemctl','show','-p','MainPID','--value','playbound-game-host'])):continue
                line=conn.makefile('rb').readline(262145)
                if len(line)>262144:raise ValueError('PROFILE_DENIED')
                reply=manager.dispatch(json.loads(line))
            except Exception as exc:
                code=str(exc) if isinstance(exc,ValueError) and re.fullmatch('[A-Z_]{3,32}',str(exc)) else 'NETWORK_SYNC_FAILED'
                audit(code)
                reply=dict(ok=False,error=code)
            try:conn.sendall(json.dumps(reply).encode())
            except OSError:pass

if __name__=='__main__':main()
