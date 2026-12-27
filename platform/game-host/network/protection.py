"""Bounded room network observer. No packet capture or remote dependencies."""
import sys, time, sqlite3, subprocess, json
from contextlib import closing
from pathlib import Path
from collections import defaultdict
sys.path.insert(0, str(Path(__file__).resolve().parent))
from leases import ROOT, PROFILES, RATES, MARK, TTL, load, write, limit_groups, BOOT, policy_lock
from dispatch import read_roster

NFT = '/usr/sbin/nft'
GATE = Path(__file__).with_name('allow-adaptive')
PORTS = Path(__file__).with_name('room-ports.json')
SAFE = {'source', 'quake', 'mohaa', 'connect'}
PERIODS = {5:3600, 60:86400, 300:604800, 3600:2592000}
VERSION = 1


def nft(*args, data=None):
    return subprocess.run([NFT, *args], input=data, text=True, capture_output=True,
                          timeout=3, check=True).stdout


def stamp():
    info = PORTS.stat()
    return info.st_mtime_ns, info.st_ino, info.st_size


def reload_profiles():
    """Pick up added games without a restart. An unusable file changes nothing."""
    old = dict(PROFILES)
    try:
        new = json.loads(PORTS.read_text())
        if not isinstance(new, dict) or not new:
            raise ValueError('No games listed')
        # leases.py validates this same dict, so it is updated in place.
        PROFILES.clear()
        PROFILES.update(new)
        limit_groups()
    except Exception:
        PROFILES.clear()
        PROFILES.update(old)
        raise


def layout(rows):
    groups = defaultdict(dict)
    for i, row in enumerate(rows):
        for offset, kind in PROFILES[row['game']]['limits'].items():
            proto, _, delta = offset.partition('+')
            port = row['port'] + int(delta or 0)
            if f'{port}/{proto}' in row['ports']:
                groups[proto, kind][port] = i
    return groups


def counter(proto, direction, items, prefix):
    values = ', '.join(f'{p} : "{prefix}{i}"' for p, i in items.items())
    return f'{proto} {direction}port map {{ {values} }}'


def rules(rows, enabled=False):
    lines = ['add table inet pb_watch', 'delete table inet pb_watch', 'table inet pb_watch {']
    for i in range(len(rows)):
        for prefix in 'ioaqdm':
            lines.append(f' counter {prefix}{i} {{ }}')
    before, after, outbound = [], [], []
    allports = defaultdict(dict)
    for (proto, kind), items in layout(rows).items():
        allports[proto].update(items)
        if kind not in SAFE and kind != 'query':
            continue
        rate, burst, selector = RATES[kind]
        match = f'{proto} dport {{ '+', '.join(map(str, items))+' } '+selector
        before.append(f'{match} counter name '+counter(proto,'d',items,'q'))
        if not enabled or kind not in SAFE:
            continue
        lines.append(f' set armed_{kind} {{ type inet_service; flags timeout; timeout 20s; }}')
        for family, addr in [('ip','ipv4_addr'), ('ip6','ipv6_addr')]:
            name = f'guard_{kind}_{family}'
            lines.append(f' set {name} {{ type {addr} . inet_service; flags dynamic,timeout; size 4096; timeout 30s; }}')
            after.append(f'meta nfproto {addr[:4]} {proto} dport @armed_{kind} {match} '
                         f'update @{name} {{ {family} saddr . {proto} dport limit rate over {rate//2}/second burst {burst} packets }} '
                         'counter name '+counter(proto,'d',items,'d')+' drop')
    for proto, items in allports.items():
        before.append('counter name '+counter(proto,'d',items,'i'))
        before.append('ct state invalid counter name '+counter(proto,'d',items,'m'))
        after.append('counter name '+counter(proto,'d',items,'a'))
        outbound.append('counter name '+counter(proto,'s',items,'o'))
    for name, hook, priority, entries in [('incoming','input',-6,before),('passed','input',-4,after),('outgoing','output',0,outbound)]:
        lines.append(f' chain {name} {{ type filter hook {hook} priority {priority}; policy accept;')
        lines.extend([' oifname "lo" return'] if hook=='output' else [' iifname "lo" return',' ct direction reply return'])
        if name=='passed':
            lines.append(f' meta mark != {MARK} return')
        lines.extend(' '+entry for entry in entries)
        lines.append(' }')
    return '\n'.join(lines+['}', ''])


def arm(rows, active):
    commands = []
    for (_, kind), items in layout(rows).items():
        if kind not in SAFE:
            continue
        ports = [str(p) for p,i in items.items() if i in active]
        commands.append('flush set inet pb_watch armed_'+kind)
        if ports:
            commands.append('add element inet pb_watch armed_'+kind+' { '+', '.join(ports)+' }')
    return '\n'.join(commands)+'\n'


def read_counts():
    result = {}
    # Listing one table skips every rental guard table. 'list counters' loads
    # them all, even with a table filter, and can outlast the time limit.
    for item in json.loads(nft('-j','-t','list','table','inet','pb_watch'))['nftables']:
        c = item.get('counter',{})
        if c.get('table')=='pb_watch' and c.get('family')=='inet':
            result[c['name']] = c['packets'], c['bytes']
    return result


def rates(i, prev, cur, elapsed):
    def diff(k, idx=0):
        name=k+str(i)
        return round(max(0,cur[name][idx]-prev[name][idx])/elapsed,2)
    return dict(pps=diff('i'),out=diff('o'),rx=diff('i',1),tx=diff('o',1),
                attempts=diff('q'),invalid=diff('m'),filtered=diff('d'),
                rejected=max(0,round(diff('i')-diff('a'),2)))


def node_stats():
    net = [0]*4
    for line in Path('/proc/net/dev').read_text().splitlines()[2:]:
        iface, _, data = line.strip().partition(':')
        if not Path('/sys/class/net',iface,'device').exists():
            continue
        fields = data.split()
        for i,j in enumerate([0,2,8,10]):
            net[i]+=int(fields[j])
    mem = {s.split(':')[0]:int(s.split()[1]) for s in Path('/proc/meminfo').read_text().splitlines() if ':' in s}
    cpu = list(map(int,Path('/proc/stat').read_text().splitlines()[0].split()[1:9]))
    try:
        ct = Path('/proc/sys/net/netfilter')
        pressure = round(100*int((ct/'nf_conntrack_count').read_text())/int((ct/'nf_conntrack_max').read_text()),1)
    except (OSError,ValueError,ZeroDivisionError):
        pressure = None
    return net, sum(cpu), cpu[3]+cpu[4], round(100*(1-mem['MemAvailable']/mem['MemTotal']),1), pressure


def database(path):
    db = sqlite3.connect(path,timeout=1)
    db.executescript("""
    PRAGMA journal_mode=WAL;
    PRAGMA max_page_count=51200;
    PRAGMA cache_size=-4096;
    CREATE TABLE IF NOT EXISTS samples(period INTEGER,t INTEGER,k TEXT,profile TEXT,n INTEGER,
      pps REAL,rx REAL,tx REAL,rejected REAL,attempts REAL,filtered REAL,clean INTEGER,
      PRIMARY KEY(period,t,k)) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS profiles ON samples(period,profile,t);
    """)
    return db


def record(db, now, key, profile, m, clean):
    for step in PERIODS:
        db.execute("""INSERT INTO samples VALUES(?,?,?,?,1,?,?,?,?,?,?,?)
        ON CONFLICT(period,t,k) DO UPDATE SET n=n+1,
        pps=pps+excluded.pps,rx=rx+excluded.rx,tx=tx+excluded.tx,
        rejected=rejected+excluded.rejected,attempts=attempts+excluded.attempts,
        filtered=filtered+excluded.filtered,clean=min(clean,excluded.clean,profile=excluded.profile)""",
        (step,now-now%step,key,profile,m['pps'],m['rx'],m['tx'],m['rejected'],m['attempts'],m['filtered'],int(clean)))


def baseline(db, now, profile):
    # Each hour counts once even when many rooms share a profile.
    rows=db.execute("""SELECT t,max(pps/n),max(attempts/n),max(n) FROM samples
        WHERE period=3600 AND profile=? AND t>=? AND t<? AND n>=360 AND clean=1
        GROUP BY t ORDER BY t""",(profile,now-30*86400,now-now%3600)).fetchall()
    # Never multiply wall time by the number of concurrent rooms.
    hours=sum(min(r[3],720) for r in rows)//720
    ready=hours>=168 and rows[-1][0]-rows[0][0]>=167*3600
    def upper(i):
        return sorted(r[i] for r in rows)[int(.95*len(rows))] if rows else 0
    return hours,ready,max(300,upper(1)*4),max(40,upper(2)*4)


def decide(m, base, state, pressure):
    hours, ready, peak, attempts = base
    signals=[]
    if m['pps']>peak: signals.append('Packet surge')
    if m['attempts']>attempts: signals.append('Connection or query surge')
    if m['rejected']>=20 and m['rejected']>=m['pps']*.15: signals.append('High rejection rate')
    if m['invalid']>=20: signals.append('Invalid traffic')
    if pressure: signals.append('Node pressure')
    strong=m['attempts']>attempts and m['rejected']>=20 and m['rejected']>=m['pps']*.15
    state['hits']=state.get('hits',0)+1 if strong else 0
    stressed=m['pps']>peak and (m['invalid']>=20 or m['rejected']>=max(20,m['pps']*.15))
    state['stress']=state.get('stress',0)+1 if stressed else 0
    previous=state.get('level','normal')
    state['quiet']=0 if len(signals)>=2 else state.get('quiet',0)+1
    if max(state['hits'],state['stress'])>=6 and pressure: level='emergency'
    elif max(state['hits'],state['stress'])>=3: level='defensive'
    elif len(signals)>=2: level='elevated'
    elif previous!='normal' and state['quiet']<12: level='recovery'
    else: level='normal'
    state['level']=level
    return level, signals


def permitted(mode,ready,level,enabled,supported):
    return enabled and supported and ready and (mode=='elevate' or
        (mode=='auto' and level in ('defensive','emergency')))

def run():
    # Stamped before validating, so an edit made in between is seen on the next pass.
    loaded=stamp()
    reload_profiles()
    with closing(database(ROOT/'samples.db')) as db:
        monitor_rooms(db, loaded)


def snapshot(size):
    counts=read_counts() if size else {}
    if len(counts)!=size*6:
        raise RuntimeError('Counter set incomplete')
    return counts


def monitor_rooms(db, loaded):
    warned=None
    events=[e for e in load('events',[]) if time.time()-e['at']<90*86400]
    seq=None
    states={}
    cache={}
    previous={}
    old_node=node_stats()
    last=time.monotonic()
    bucket=None
    while True:
        roster=read_roster(load)
        tick=time.monotonic()
        elapsed=tick-last
        now=int(time.time())
        valid=roster.get('boot')==BOOT and 0<=now-roster.get('at',0)<TTL-25
        rows=sorted([r for r in roster.get('rooms',[]) if valid and r['state']=='open'],key=lambda r:r['key'])
        warning=None
        try:
            found=stamp()
            if found!=loaded:
                reload_profiles()
                loaded=found
                seq=None
        except (OSError,ValueError,KeyError,TypeError,AttributeError) as e:
            # The file may be half written. Keep the working list and try again next pass.
            warning=f'room-ports.json not reloaded: {e!r}'
        # One unlisted game must not end monitoring for every other room.
        unknown=sorted({r['game'] for r in rows if r['game'] not in PROFILES})
        if unknown:
            rows=[r for r in rows if r['game'] in PROFILES]
            warning='; '.join(filter(None,[warning,'Not monitoring unlisted games: '+', '.join(unknown)]))
        if warning and warning!=warned:
            print(warning,file=sys.stderr,flush=True)
        warned=warning
        enabled=GATE.is_file() and valid
        modes=load('modes',{})
        topology=(enabled,[(r['key'],r['game'],tuple(r['ports']),r.get('instance'),r.get('edition')) for r in rows])
        changed=topology!=seq
        # Finish the previous interval before replacing its counters. Even if
        # rooms change every tick, unaffected rooms still get real samples.
        old_indices={identity:i for i,identity in enumerate(seq[1])} if seq else {}
        current_counts=snapshot(len(old_indices))
        if changed:
            with policy_lock():
                nft('-f','-',data=rules(rows,enabled))
                write('armed',[])
            states={identity[0]:states[identity[0]] for identity in topology[1]
                    if identity in old_indices and identity[0] in states}
        next_baseline=snapshot(len(rows)) if changed else current_counts
        current=node_stats()
        net,total,idle,memory,ct=current
        cpu=round(100*(1-(idle-old_node[2])/max(1,total-old_node[1])),1)
        node=dict(memory=memory,conntrack=ct,cpu=cpu)
        if elapsed>=1:
            for j,label in enumerate(('rx','rxDrops','tx','txDrops')):
                node[label]=round(max(0,net[j]-old_node[0][j])/elapsed,1)
        pressure=(ct or 0)>=85 or (cpu>=95 and node.get('rxDrops',0)>0)
        node['pressure']=pressure
        new=[]
        if bucket!=now//60:
            for step,age in PERIODS.items():
                db.execute('DELETE FROM samples WHERE period=? AND t<?',(step,now-age))
            cache.clear()
            bucket=now//60
        if seq is not None and 3<=elapsed<=10:
            active=set()
            metrics={}
            for i,r in enumerate(rows):
                prior=old_indices.get(topology[1][i])
                if prior is None:
                    continue
                k=r['key']
                s=states.setdefault(k,dict(instance=r.get('instance'),start=now))
                m=rates(prior,previous,current_counts,elapsed)
                players=r.get('players')
                population='unknown' if players is None else 'empty' if not players else 'small' if players<=8 else 'busy'
                phase='startup' if now-s['start']<180 else population
                profile=f"{VERSION}/{r['game']}/{r.get('edition','')}/{phase}"
                if profile not in cache:
                    cache[profile]=baseline(db,now,profile)
                base=cache[profile]
                opt=modes.get(k,{})
                mode=opt.get('mode','observe') if opt.get('until',0)>now and opt.get('game')==r['game'] else 'observe'
                # One unambiguous traffic selector per room for adaptive enforcement.
                selectors=(SAFE|{'query'}).intersection(r['limits'])
                supported=len(selectors)==1 and selectors<=SAFE
                previous_level=s.get('level','normal')
                if profile!=s.get('profile'):
                    s.update(hits=0,stress=0,profile=profile)
                level,reasons=decide(m,base,s,pressure)
                ready=base[1] and phase not in ('startup','unknown')
                on=not changed and permitted(mode,ready,level,enabled,supported) and (mode=='elevate' or s['hits']>=3)
                if on: active.add(i)
                if level!=previous_level or on!=s.get('active',False):
                    new.append(dict(at=now,key=k,game=r['game'],kind=r['kind'],level=level,
                                    reasons=reasons,active=on,version=VERSION,pps=m['pps'],filtered=m['filtered']))
                s['active']=on
                record(db,now,k,profile,m,level=='normal' and not reasons and not on)
                metrics[k]=dict(**m,level=level,reasons=reasons,mode=mode,active=on,
                                supported=supported,hours=base[0],ready=ready,phase=phase,players=players)
            if enabled and not changed:
                with policy_lock():
                    if roster!=load('roster',{}) or not GATE.is_file() or modes!=load('modes',{}):
                        active.clear()
                        for m in metrics.values():m['active']=False
                        for e in new:e['active']=False
                    if active:
                        write('armed',sorted({kind for _,kind in layout(rows) if kind in SAFE}))
                    nft('-f','-',data=arm(rows,active))
                    if not active:write('armed',[])
            if pressure!=getattr(run,'pressure',False):
                new.append(dict(at=now,key='',game='',kind='node',level='emergency' if pressure else 'normal',
                                reasons=['Node pressure'] if pressure else [],active=False,version=VERSION))
            run.pressure=pressure
            if new or (events and now-events[0]['at']>=90*86400):
                events=[x for x in (events+new)[-1000:] if now-x['at']<90*86400]
                write('events',events)
            db.commit()
            write('protection',dict(at=now,valid=valid,enabled=enabled,version=VERSION,node=node,
                                    rooms=metrics,events=events[-60:]))
        else:
            db.commit()
            if not changed:
                states.clear()
        seq=topology
        previous,last,old_node=next_baseline,tick,current
        time.sleep(max(.1,5-(time.monotonic()-tick)))


if __name__=='__main__':
    try:
        run()
    except Exception:
        write('protection',dict(at=int(time.time()),valid=False,error='MONITOR_FAILED',
                                enabled=False,rooms={},events=[]))
        raise
