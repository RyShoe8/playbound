#!/usr/bin/python3 -I
"""Root-owned, ANEURISM-only network supervisor. Never accepts shell commands."""
import fcntl
import hashlib
import json
import os
from pathlib import Path
import pwd
import re
import select
import signal
import socket
import stat
import subprocess
import sys
import time

CONTROL = Path('/var/lib/playbound-aniv-control')
DATA = Path('/var/lib/playbound-host/aneurism-iv-servers')
CREDENTIALS = Path('/var/lib/playbound-host/credentials/aneurism-iv')
BINARY = Path('/opt/playbound-host/games/aneurism-iv/aniv_server.x86_64')
LOG_READ_BYTES = 65536
LOG_RETAIN_BYTES = 8 * 1024 * 1024
SEALED = Path('/usr/local/libexec/playbound-isolated-aniv-data-v1')
MANIFEST = 'aniv_server_Data/StreamingAssets/aneurism-build-manifest.json'
# Game version 21 renamed its maps. Saved PlayBound settings keep the old names.
CURRENT_MAPS = {'aneurismiv': 'nm_nightmare', 'misery': 'nm_misery'}


def private_account(digest):
    """The agent selects a server ID, never a host UID, account or data path."""
    if not re.fullmatch(r'[a-f0-9]{24}', digest):
        raise ValueError('Invalid private runtime identity')
    name = 'pbaniv' + digest
    record = CONTROL / ('account-' + digest + '.json')
    with open(CONTROL / 'account-provision.lock', 'a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        if record.exists():
            info = record.lstat()
            if not stat.S_ISREG(info.st_mode) or info.st_uid != 0 or info.st_nlink != 1 or info.st_mode & 0o077:
                raise ValueError('Unsafe private account record')
            saved = json.loads(record.read_text())
            account = pwd.getpwnam(name)
            if saved != {'name': name, 'uid': account.pw_uid, 'gid': account.pw_gid} or account.pw_uid == 0 or account.pw_shell != '/usr/sbin/nologin':
                raise ValueError('Private account identity changed')
            return account
        try:
            pwd.getpwnam(name)
        except KeyError:
            pass
        else:
            raise ValueError('Unregistered private account already exists')
        call('/usr/sbin/useradd', '--system', '--user-group', '--no-create-home', '--home-dir', '/nonexistent', '--shell', '/usr/sbin/nologin', name)
        account = pwd.getpwnam(name)
        fd = os.open(record, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
        with os.fdopen(fd, 'w') as output:
            json.dump({'name': name, 'uid': account.pw_uid, 'gid': account.pw_gid}, output)
        return account


def private_tree(fd, uid, agent_uid, agent_gid):
    """Keep trusted management access, but never give games the agent group.

    All ownership changes use pinned descriptors. Links, devices and foreign
    files fail closed; root never follows a tenant-supplied path.
    """
    info = os.fstat(fd)
    if not stat.S_ISDIR(info.st_mode) or info.st_uid not in (agent_uid, uid):
        raise ValueError('Unsafe private data directory')
    for name in os.listdir(fd):
        child = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=fd)
        try:
            current = os.fstat(child)
            if stat.S_ISDIR(current.st_mode):
                private_tree(child, uid, agent_uid, agent_gid)
            elif stat.S_ISREG(current.st_mode) and current.st_nlink == 1 and current.st_uid in (agent_uid, uid):
                os.fchown(child, uid, agent_gid)
                os.fchmod(child, 0o660 | (current.st_mode & 0o110))
            else:
                raise ValueError('Private data contains an unsafe file')
        finally:
            os.close(child)
    os.fchown(fd, uid, agent_gid)
    os.fchmod(fd, 0o770)


def sealed_assets():
    for current, directories, files in os.walk(SEALED, followlinks=False):
        for item in [Path(current), *(Path(current) / name for name in directories + files)]:
            info = item.lstat()
            if info.st_uid != 0 or info.st_mode & 0o022 or not (stat.S_ISREG(info.st_mode) or stat.S_ISDIR(info.st_mode)):
                raise ValueError('ANEURISM requires an immutable root-published engine')
    if not (SEALED / 'aniv_server.x86_64').is_file():
        raise ValueError('Private ANEURISM engine is not published')
    return os.open(SEALED, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)


def current_engine(directory):
    """Version 21 and later: renamed maps, new ready output and console commands."""
    build = json.loads((directory / MANIFEST).read_text())
    if build.get('gameId') != 'aneurism-iv' or type(build.get('databaseSchemaVersion')) is not int:
        raise ValueError('ANEURISM build manifest is invalid')
    return build['databaseSchemaVersion'] >= 19


def game_process(pid):
    """Find the game below ip, setpriv and bubblewrap.

    A signal to bubblewrap kills the game at once, so it can never save.
    """
    found, pending = None, [pid]
    while pending:
        current = pending.pop()
        try:
            name = Path(f'/proc/{current}/cmdline').read_bytes().split(b'\0')[0]
            pending += [int(child) for child in Path(f'/proc/{current}/task/{current}/children').read_text().split()]
        except OSError:
            continue
        if name.endswith(b'/aniv_server.x86_64'):
            found = current
    return found


def stop_game(child, log, timeout=120):
    """Let the game save and exit, then remove anything that is left."""
    game = game_process(child.pid)
    try:
        if game:
            os.kill(game, signal.SIGINT)
        else:
            os.killpg(child.pid, signal.SIGINT)
    except ProcessLookupError:
        pass
    deadline = time.monotonic() + timeout
    while child.poll() is None and time.monotonic() < deadline:
        # Keep reading: a full pipe would block the game while it saves.
        if select.select([child.stdout], [], [], 0.25)[0]:
            chunk = os.read(child.stdout.fileno(), 65536)
            if chunk:
                write_bounded_log(log, chunk)
            else:
                time.sleep(0.05)
    if child.poll() is None:
        os.killpg(child.pid, signal.SIGKILL)
        child.wait()


def grant_owner(child, owner):
    """Version 21 dropped the owner setting. Its console gives the highest rank,
    which the world keeps, so repeating this on every start is harmless."""
    try:
        child.stdin.write(f'setrank {owner} community.admin\n'.encode())
        child.stdin.flush()
    except BrokenPipeError:
        pass


def answers_query(slot, server_id):
    # Entering the network namespace is permanent, so a separate process asks.
    try:
        reply = subprocess.run([sys.executable, '-I', __file__, 'query', str(slot), server_id], stdin=subprocess.DEVNULL,
                               stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=8, check=True)
        return json.loads(reply.stdout) is not None
    except (subprocess.SubprocessError, ValueError):
        return False


def private_command(account, home_fd, world_fd, assets_fd, gate_fd, namespace, env, token):
    command = ['/usr/sbin/ip', 'netns', 'exec', namespace, '/usr/bin/setpriv',
               f'--reuid={account.pw_uid}', f'--regid={account.pw_gid}', '--clear-groups', '--no-new-privs',
               '/usr/bin/bwrap', '--block-fd', str(gate_fd), '--unshare-user', '--unshare-pid', '--unshare-ipc',
               '--unshare-uts', '--unshare-cgroup', '--disable-userns', '--cap-drop', 'ALL', '--die-with-parent',
               '--ro-bind', '/usr', '/usr', '--symlink', 'usr/bin', '/bin', '--symlink', 'usr/lib', '/lib',
               '--symlink', 'usr/lib64', '/lib64', '--ro-bind-fd', str(assets_fd), '/game',
               '--dir', '/server', '--bind-fd', str(home_fd), '/server/home',
               '--bind-fd', str(world_fd), '/server/data', '--proc', '/proc', '--dev', '/dev',
               '--size', '67108864', '--tmpfs', '/tmp', '--clearenv']
    for filename in ['/etc/resolv.conf', '/etc/hosts', '/etc/ssl/certs']:
        if Path(filename).exists():
            command += ['--ro-bind', filename, filename]
    environment = {**env, 'HOME': '/server/home', 'USER': account.pw_name,
                   'LD_LIBRARY_PATH': '/game/linux64', 'ANIV_DATA_ROOT': '/server/data'}
    for key, value in environment.items():
        command += ['--setenv', key, value]
    return command + ['--chdir', '/game', '--', '/game/aniv_server.x86_64', '-batchmode', '-nographics', '-logFile', '-', '-gslt', token]


def private_limits(value):
    if not isinstance(value, dict) or set(value) != {'cpuMillis', 'memoryMiB'}:
        raise ValueError('Explicit customer allocation is required')
    cpu, memory = value['cpuMillis'], value['memoryMiB']
    if type(cpu) is not int or not 250 <= cpu <= 6000 or type(memory) is not int or not 256 <= memory <= 8192:
        raise ValueError('Invalid customer allocation')
    return cpu, memory


def place_private_scope(digest, pid, limits):
    cpu_millis, memory_mib = private_limits(limits)
    # Root-built constants, never customer-supplied unit properties. Keep the
    # privileged network supervisor outside the game's bounded resource scope.
    unit = f'playbound-aniv-{digest}-{pid}.scope'
    properties = [('PIDs', 'au', ['1', str(pid)]), ('CPUQuotaPerSecUSec', 't', [str(cpu_millis * 1000)]),
                  ('MemoryMax', 't', [str(memory_mib * 1024 ** 2)]), ('MemorySwapMax', 't', ['0']),
                  ('TasksMax', 't', ['256']), ('CollectMode', 's', ['inactive-or-failed'])]
    command = ['/usr/bin/busctl', '--system', '--timeout=5', 'call', 'org.freedesktop.systemd1',
               '/org/freedesktop/systemd1', 'org.freedesktop.systemd1.Manager', 'StartTransientUnit',
               'ssa(sv)a(sa(sv))', unit, 'fail', str(len(properties))]
    for key, kind, values in properties:
        command += [key, kind, *values]
    call(*command, '0')
    scope = Path('/sys/fs/cgroup/system.slice') / unit
    deadline = time.monotonic() + 2
    while time.monotonic() < deadline:
        quota, period = (scope / 'cpu.max').read_text().split()
        if quota != 'max' and int(quota) * 1000 == cpu_millis * int(period) and (scope / 'memory.max').read_text().strip() == str(memory_mib * 1024 ** 2) and (scope / 'pids.max').read_text().strip() == '256' and (scope / 'memory.swap.max').read_text().strip() == '0' and Path(f'/proc/{pid}/cgroup').read_text().strip() == '0::/system.slice/' + unit:
            return unit
        time.sleep(0.02)
    raise ValueError('Private resource limits were not applied')


def redact_log_line(line):
    line = re.sub(r'\x1b\[[0-?]*[ -/]*[@-~]', '', line)
    line = re.sub(r'[\x00-\x08\x0b-\x1f\x7f]', '', line)
    if re.search(r'password|passwd|passphrase|rcon[_ -]?pass|token|gslt|secret|authorization|api[_ -]?key|private[_ -]?key|BEGIN .*KEY', line, re.I):
        return '[credential-bearing line omitted]'
    line = re.sub(r'\b[a-f0-9]{32,}\b', '[redacted]', line, flags=re.I)
    line = re.sub(r'[A-Za-z0-9+/=_-]{64,}', '[redacted]', line)
    return re.sub(r'(?:https?|wss?)://\S+', '[URL omitted]', line, flags=re.I)


def read_logs(server_id):
    # CONTROL is root-owned and mode 0700; no caller supplies a filename.
    filename = CONTROL / ('startup-' + identity(server_id) + '.log')
    try:
        fd = os.open(filename, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    except FileNotFoundError:
        return {'available': False, 'lines': [], 'truncated': False}
    try:
        info = os.fstat(fd)
        if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1 or info.st_uid != 0 or info.st_mode & 0o077:
            raise ValueError('Unsafe private server log')
        start = max(0, info.st_size - LOG_READ_BYTES)
        os.lseek(fd, start, os.SEEK_SET)
        text = os.read(fd, LOG_READ_BYTES).decode(errors='replace')
        if start:
            text = text.partition('\n')[2]
        text = text.rpartition('\n')[0]
        lines = text.split('\n') if text else []
        return {'available': True, 'lines': [redact_log_line(line) for line in lines[-200:]], 'truncated': bool(start or len(lines) > 200)}
    finally:
        os.close(fd)


def write_bounded_log(log, chunk):
    # This helper owns the only writer. Rollover retains a small tail and resets
    # its own offset; never externally truncate a legacy non-O_APPEND writer.
    size = log.seek(0, os.SEEK_END)
    if size + len(chunk) > LOG_RETAIN_BYTES:
        log.seek(max(0, size - LOG_READ_BYTES))
        tail = log.read(LOG_READ_BYTES)
        tail = tail.partition(b'\n')[2]
        log.seek(0)
        log.truncate(0)
        log.write(tail)
    log.write(chunk)


def retain_stopped_logs():
    # An old live helper writes without O_APPEND. Never change its file offset
    # externally; apply its new bounded writer on the next natural startup.
    active = set()
    for manifest in CONTROL.glob('slot-*.json'):
        saved = json.loads(manifest.read_text())
        if saved.get('identity') and process_identity(saved.get('pid')) == saved['identity']:
            active.add(identity(saved['serverId']))
    trimmed = 0
    for filename in CONTROL.glob('startup-*.log'):
        match = re.fullmatch(r'startup-([a-f0-9]{24})\.log', filename.name)
        if not match or match[1] in active:
            continue
        fd = os.open(filename, os.O_RDWR | os.O_NOFOLLOW | os.O_NONBLOCK)
        try:
            info = os.fstat(fd)
            if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1 or info.st_uid != 0 or info.st_mode & 0o077:
                raise ValueError('Unsafe private server log')
            if info.st_size <= LOG_RETAIN_BYTES:
                continue
            os.lseek(fd, info.st_size - LOG_READ_BYTES, os.SEEK_SET)
            tail = os.read(fd, LOG_READ_BYTES).partition(b'\n')[2]
            os.lseek(fd, 0, os.SEEK_SET)
            os.ftruncate(fd, 0)
            os.write(fd, tail)
            trimmed += 1
        finally:
            os.close(fd)
    return {'trimmed': trimmed}


def identity(value):
    if not re.fullmatch(r'[A-Za-z0-9_-]{6,80}', value):
        raise ValueError('Invalid server identity')
    return hashlib.sha256(value.encode()).hexdigest()[:24]


def placement(slot):
    if not 27700 <= slot <= 27715:
        raise ValueError('Invalid ANEURISM isolation slot')
    offset = (slot - 27700) * 4
    return f'pb-aniv-{slot}', f'avh{slot}', f'avp{slot}', f'172.31.200.{offset+1}', f'172.31.200.{offset+2}'


def settings(raw):
    if not isinstance(raw, dict):
        raise ValueError('Expected server settings')
    name = raw.get('name', 'PlayBound ANEURISM IV')
    slots = raw.get('maxPlayers', 4)
    game_map = raw.get('map', 'aneurismiv')
    if not isinstance(name, str) or not 1 <= len(name) <= 64 or re.search(r'[\x00-\x1f\x7f]', name):
        raise ValueError('Invalid server name')
    # The game's CommunityHostingSettings rejects names resembling a network
    # route, including our usual PlayBound.Club branding. Keep the display
    # words while removing URL/address punctuation from the in-game name.
    name = re.sub(r'\s+', ' ', re.sub(r'[.:/\\]', ' ', name)).strip()
    if not name:
        raise ValueError('Server name must contain display text')
    if type(slots) is not int or not 2 <= slots <= 32:
        raise ValueError('Player limit must be 2–32')
    if game_map not in ('aneurismiv', 'misery'):
        raise ValueError('Unsupported map')
    return {'name': name, 'maxPlayers': slots, 'map': game_map}


def call(*args, check=True):
    return subprocess.run(args, check=check, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)


def process_identity(pid):
    try:
        stat = Path(f'/proc/{pid}/stat').read_text()
        return Path('/proc/sys/kernel/random/boot_id').read_text().strip() + ':' + stat[stat.rfind(')')+2:].split()[19]
    except (OSError, IndexError):
        return None


def emit(payload):
    print(json.dumps(payload), flush=True)


def private_value(file, owner):
    fd = os.open(file, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    try:
        info = os.fstat(fd)
        if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1 or info.st_uid != owner or info.st_mode & 0o077 or info.st_size > 256:
            raise ValueError('Steam credentials require private, service-owned regular files')
        content = os.read(fd, 257)
        after = os.fstat(fd)
        if len(content) > 256 or len(content) != info.st_size or (info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns, info.st_ctime_ns) != (after.st_dev, after.st_ino, after.st_size, after.st_mtime_ns, after.st_ctime_ns):
            raise ValueError('Steam credential file changed while reading')
        try:
            return content.decode('ascii').strip()
        except UnicodeDecodeError:
            raise ValueError('Invalid Steam credential encoding') from None
    finally:
        os.close(fd)


def parse_occupancy(packet):
    if len(packet) < 18 or packet[:5] != b'\xff\xff\xff\xffI':
        return None
    offset = 6
    for _ in range(4):
        end = packet.find(b'\0', offset)
        if end == -1:
            return None
        offset = end + 1
    if offset + 5 > len(packet):
        return None
    total, maximum, bots = packet[offset+2:offset+5]
    if not 2 <= maximum <= 60 or total > maximum or bots > total:
        return None
    return {'players':total-bots, 'maxPlayers':maximum, 'bots':bots}


def query_occupancy(slot, server_id):
    namespace = placement(slot)[0]
    manifest = CONTROL / f'slot-{slot}.json'
    if not manifest.exists():
        return None
    saved = json.loads(manifest.read_text())
    if saved.get('serverId') != server_id or saved.get('namespace') != namespace:
        return None
    if not saved.get('identity') or process_identity(saved.get('pid')) != saved.get('identity'):
        return None
    # Only this fixed server namespace is reachable; callers cannot supply a
    # namespace, query address, port, command or executable.
    fd = os.open('/var/run/netns/' + namespace, os.O_RDONLY | os.O_NOFOLLOW)
    try:
        os.setns(fd, 0)
    finally:
        os.close(fd)
    request = b'\xff\xff\xff\xffTSource Engine Query\0'
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as query:
        query.settimeout(2.5)
        query.connect(('127.0.0.1', 27016))
        try:
            query.send(request)
            packet = query.recv(65536)
            if len(packet) == 9 and packet[:5] == b'\xff\xff\xff\xffA':
                query.send(request + packet[5:9])
                packet = query.recv(65536)
            return parse_occupancy(packet)
        except (TimeoutError, ConnectionError, OSError):
            return None


def customer_credentials(envelope, server_id, key_file=Path('/etc/playbound-network/rental-token.pem')):
    """Authenticate the room ID before parsing the owner's SteamID64 and GSLT."""
    try:
        import base64
        from cryptography.hazmat.primitives import hashes, serialization
        from cryptography.hazmat.primitives.asymmetric import padding
        from cryptography.hazmat.primitives.ciphers.aead import AESGCM
        if not re.fullmatch(r'[a-f0-9]{24}', server_id) or not isinstance(envelope, str) or len(envelope) != 616:
            raise ValueError()
        raw = base64.b64decode(envelope, validate=True)
        label = ('aneurism-iv:' + server_id).encode()
        key = serialization.load_pem_private_key(key_file.read_bytes(), password=None)
        aes = key.decrypt(raw[:384], padding.OAEP(mgf=padding.MGF1(hashes.SHA256()), algorithm=hashes.SHA256(), label=label))
        clear = AESGCM(aes).decrypt(raw[384:396], raw[396:], label).decode('ascii')
        if not re.fullmatch(r'76561[0-9]{12}:[a-fA-F0-9]{32}', clear):
            raise ValueError()
        owner, token = clear.split(':')
        return owner, token.lower()
    except Exception:
        raise ValueError('Invalid private ANEURISM registration. Save the credentials again.') from None


def supervise(slot, server_id, config):
    digest = identity(server_id)
    ns, host, peer, gateway, address = placement(slot)
    customer = config.get('customerOwned', False)
    if type(customer) is not bool:
        raise ValueError('Invalid customer runtime mode')
    limits = config.get('resourceLimits')
    if customer:
        private_limits(limits)
    credentials = customer_credentials(config.get('sealedToken'), server_id) if customer else None
    config = settings(config)
    account = pwd.getpwnam('playbound')
    runtime_account = account
    data = DATA / ('pb-' + digest)
    # Agent preparation owns this path; root never creates files through it.
    if not data.is_dir() or data.resolve() != data or data.stat().st_uid != account.pw_uid:
        raise ValueError('Server data directory must be prepared by the agent')
    if customer:
        owner, token = credentials
    else:
        token_path = data / 'gslt.txt' if (data / 'gslt.txt').exists() else CREDENTIALS / 'gslt.txt'
        owner_path = data / 'owner-steamid64.txt' if (data / 'owner-steamid64.txt').exists() else CREDENTIALS / 'owner-steamid64.txt'
        token = private_value(token_path, account.pw_uid)
        owner = private_value(owner_path, account.pw_uid)
    if not re.fullmatch(r'[a-fA-F0-9]{32}', token) or not re.fullmatch(r'\d{17}', owner):
        raise ValueError('A valid private Steam token and owner SteamID64 are required')
    token_hash = hashlib.sha256(token.lower().encode()).hexdigest()
    lock = open(CONTROL / ('token-' + token_hash + '.lock'), 'a')
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        raise ValueError('This Steam token is already assigned to a running ANEURISM server') from None
    # A dead supervisor must not authorize reuse while its game is still alive.
    for manifest in CONTROL.glob('slot-*.json'):
        saved = json.loads(manifest.read_text())
        if saved.get('serverId') == server_id and call('ip', 'netns', 'pids', saved['namespace'], check=False).stdout.strip():
            raise ValueError('This server identity is already running')
        if saved.get('tokenHash') == token_hash and call('ip', 'netns', 'pids', saved['namespace'], check=False).stdout.strip():
            raise ValueError('This Steam token still belongs to an occupied namespace')
    if ns in [line.split()[0] for line in call('ip', 'netns', 'list').stdout.splitlines() if line.strip()]:
        raise ValueError('ANEURISM isolation slot is already occupied')
    if call('ip', 'route', 'show', gateway + '/30').stdout.strip():
        raise ValueError('ANEURISM isolation address range is occupied')
    if Path('/proc/sys/net/ipv4/ip_forward').read_text().strip() != '1':
        raise ValueError('Host IPv4 forwarding must already be enabled')
    # Invalid credentials or occupied identities must not create host accounts.
    if customer:
        runtime_account = private_account(digest)
    route = call('ip', 'route', 'get', '1.1.1.1').stdout.split()
    external = route[route.index('dev')+1]
    if not re.fullmatch(r'[A-Za-z0-9_.-]+', external):
        raise ValueError('Invalid outbound interface')
    rules = [
        ['-t', 'nat', 'POSTROUTING', '-s', address+'/32', '-o', external, '-j', 'MASQUERADE'],
        ['FORWARD', '-i', host, '-o', external, '-s', address+'/32', '-j', 'ACCEPT'],
        ['FORWARD', '-i', external, '-o', host, '-d', address+'/32', '-m', 'conntrack', '--ctstate', 'ESTABLISHED,RELATED', '-j', 'ACCEPT'],
    ]
    if customer:
        # Inserted after ACCEPT rules with -I, so these restrictions win.
        rules += [['FORWARD', '-i', host, '-d', cidr, '-j', 'DROP'] for cidr in
                  ['0.0.0.0/8', '10.0.0.0/8', '100.64.0.0/10', '127.0.0.0/8', '169.254.0.0/16', '172.16.0.0/12', '192.168.0.0/16', '224.0.0.0/4']]
        rules += [['INPUT', '-i', host, '-j', 'DROP']]
    manifest = CONTROL / f'slot-{slot}.json'
    resolv = Path('/etc/netns') / ns
    current = current_engine(SEALED if customer else BINARY.parent)
    game_map = CURRENT_MAPS[config['map']] if current else config['map']
    added, child, created, linked, log = [], None, False, False, None
    stopping = False

    def request_stop(_signal, _frame):
        nonlocal stopping
        stopping = True

    signal.signal(signal.SIGTERM, request_stop)
    signal.signal(signal.SIGINT, request_stop)
    log_guard = open(CONTROL / 'log-retention.lock', 'a')
    fcntl.flock(log_guard, fcntl.LOCK_SH)
    try:
        manifest.write_text(json.dumps({'pid':os.getpid(), 'identity':process_identity(os.getpid()), 'serverId':server_id, 'namespace':ns, 'tokenHash':token_hash}))
        if stopping:
            return
        call('ip', 'netns', 'add', ns)
        created = True
        if customer:
            call('ip', 'netns', 'exec', ns, '/usr/sbin/sysctl', '-qw', 'net.ipv6.conf.all.disable_ipv6=1', 'net.ipv6.conf.default.disable_ipv6=1')
        call('ip', 'link', 'add', host, 'type', 'veth', 'peer', 'name', peer)
        linked = True
        call('ip', 'link', 'set', peer, 'netns', ns)
        call('ip', 'addr', 'add', gateway+'/30', 'dev', host)
        call('ip', 'link', 'set', host, 'up')
        for args in [('link','set','lo','up'), ('addr','add',address+'/30','dev',peer), ('link','set',peer,'up'), ('route','add','default','via',gateway)]:
            call('ip', '-n', ns, *args)
        resolv.mkdir(parents=True, exist_ok=False)
        (resolv/'resolv.conf').write_text('nameserver 1.1.1.1\nnameserver 8.8.8.8\n')
        for rule in rules:
            prefix, rest = (rule[:2], rule[2:]) if rule[0] == '-t' else ([], rule)
            call('iptables', *prefix, '-I', *rest)
            added.append(rule)
        env = {'PATH':'/usr/bin:/bin', 'HOME':str(data/'home'), 'USER':'playbound', 'LD_LIBRARY_PATH':str(BINARY.parent/'linux64'),
               'ANIV_COMMUNITY_OWNER_STEAM_ID':owner, 'ANIV_SERVER_NAME':config['name'], 'ANIV_MAX_PLAYERS':str(config['maxPlayers']),
               'ANIV_MAP':game_map, 'ANIV_ROTATION':'persistent-world', 'ANIV_SERVER_PASSWORD':'', 'ANIV_DATA_ROOT':str(data/'data')}
        if customer:
            descriptors = []
            try:
                data_fd = os.open(data, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
                descriptors.append(data_fd)
                # bubblewrap resolves pinned descriptors to canonical paths.
                # Grant this identity traversal only, never listing or writes,
                # on the shared parent and its own room. Other rooms stay private.
                parent_fd = os.open(DATA, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
                descriptors.append(parent_fd)
                for traverse_fd in (parent_fd, data_fd):
                    subprocess.run(['/usr/bin/setfacl', '-m', f'u:{runtime_account.pw_uid}:--x',
                                    f'/proc/self/fd/{traverse_fd}'], pass_fds=(traverse_fd,), check=True,
                                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                private_fds = []
                for name in ('home', 'data'):
                    fd = os.open(name, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=data_fd)
                    descriptors.append(fd)
                    private_fds.append(fd)
                    private_tree(fd, runtime_account.pw_uid, account.pw_uid, account.pw_gid)
                assets_fd = sealed_assets()
                gate, release = os.pipe()
                descriptors += [assets_fd, gate, release]
                child = subprocess.Popen(private_command(runtime_account, *private_fds, assets_fd, gate, ns, env, token),
                    cwd=SEALED, env={'PATH': '/usr/bin:/bin'}, pass_fds=(*private_fds, assets_fd, gate), stdin=subprocess.PIPE,
                    stdout=subprocess.PIPE, stderr=subprocess.STDOUT, start_new_session=True)
                place_private_scope(digest, child.pid, limits)
                os.write(release, b'1')
            finally:
                for fd in descriptors:
                    os.close(fd)
        else:
            child = subprocess.Popen(['/usr/sbin/ip','netns','exec',ns,'/usr/bin/setpriv',f'--reuid={account.pw_uid}',f'--regid={account.pw_gid}','--init-groups',str(BINARY),'-batchmode','-nographics','-logFile','-','-gslt',token], cwd=BINARY.parent,
                                     env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, start_new_session=True)
        state = {'ready':False, 'steamServerId':None, 'gamePid':child.pid, 'gameIdentity':process_identity(child.pid), 'namespace':ns, 'maxPlayers':config['maxPlayers'], 'privateRuntime':customer, 'runtimeUid':runtime_account.pw_uid}
        authenticated, loaded, started, pending, last, asked = False, False, False, '', 0, 0
        logfd = os.open(CONTROL / ('startup-'+digest+'.log'), os.O_RDWR|os.O_CREAT|os.O_TRUNC|os.O_NOFOLLOW, 0o600)
        log_guard.close()
        log = os.fdopen(logfd, 'w+b', buffering=0)
        while not stopping and child.poll() is None:
            readable, _, _ = select.select([child.stdout], [], [], 0.25)
            if readable:
                chunk = os.read(child.stdout.fileno(), 65536)
                write_bounded_log(log, chunk)
                pending += chunk.decode(errors='replace')
                lines = pending.split('\n')
                pending = lines.pop()[-65536:]
                for line in lines:
                    match = re.search(r'Steam GameServer authenticated\. Steam ID:\s*(\d{17})', line)
                    if match:
                        state['steamServerId'] = match[1]
                        authenticated = True
                    if re.search(r'Steam server disconnected|Steam GameServer.*authentication failed', line, re.I):
                        authenticated = False
                        state['steamServerId'] = None
                    loaded |= f'Map {game_map} has been loaded successfully.' in line
                    started |= 'Server started.' in line
            if current and authenticated and started and not loaded and time.monotonic()-asked >= 2:
                # Version 21 prints this line before the map accepts players.
                loaded = answers_query(slot, server_id)
                asked = time.monotonic()
                if loaded:
                    grant_owner(child, owner)
            state['ready'] = authenticated and loaded and started
            if time.monotonic()-last >= 2:
                emit(state)
                last = time.monotonic()
        if not stopping:
            emit({'ready':False, 'error':f'ANEURISM process exited (code {child.poll()})'})
    finally:
        log_guard.close()
        if child and child.poll() is None:
            if log:
                stop_game(child, log)
            else:
                os.killpg(child.pid, signal.SIGKILL)
                child.wait()
        if log:
            log.close()
        for rule in reversed(added):
            prefix, rest = (rule[:2], rule[2:]) if rule[0] == '-t' else ([], rule)
            call('iptables', *prefix, '-D', *rest, check=False)
        if linked:
            call('ip', 'link', 'del', host, check=False)
        if created:
            call('ip', 'netns', 'del', ns, check=False)
        if resolv.exists():
            (resolv/'resolv.conf').unlink(missing_ok=True)
            resolv.rmdir()
        manifest.unlink(missing_ok=True)
        lock.close()


def main():
    if os.geteuid() != 0:
        raise ValueError('ANEURISM network helper must run through its scoped sudo rule')
    CONTROL.mkdir(mode=0o700, exist_ok=True)
    if CONTROL.stat().st_uid != 0 or CONTROL.is_symlink():
        raise ValueError('Invalid control directory ownership')
    os.chmod(CONTROL, 0o700)
    if len(sys.argv) != 4 or sys.argv[1] not in ('run', 'run-customer', 'stop', 'query', 'logs', 'retain-logs'):
        raise ValueError('Expected run|run-customer|stop|query|logs|retain-logs, isolation slot, server identity')
    action, slot, server_id = sys.argv[1], int(sys.argv[2]), sys.argv[3]
    identity(server_id)
    placement(slot)
    if action == 'retain-logs':
        # Serialize with starts and other maintenance. Supervisors hold this
        # lock only for setup; do not hold it over the lifetime of a game.
        with open(CONTROL / 'log-retention.lock', 'a') as lock:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            emit(retain_stopped_logs())
        return
    if action == 'logs':
        emit(read_logs(server_id))
        return
    if action == 'query':
        emit(query_occupancy(slot, server_id))
        return
    # Serialize setup/stop for each slot without waiting indefinitely on callers.
    if action == 'stop':
        manifest = CONTROL / f'slot-{slot}.json'
        if manifest.exists():
            saved = json.loads(manifest.read_text())
            if saved['serverId'] != server_id:
                raise ValueError('Isolation slot belongs to another server')
            if process_identity(saved['pid']) == saved['identity']:
                os.kill(saved['pid'], signal.SIGTERM)
        return
    with open(CONTROL / f'slot-{slot}.lock', 'a') as slot_lock, open(CONTROL / ('identity-' + identity(server_id) + '.lock'), 'a') as identity_lock:
        try:
            fcntl.flock(slot_lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            fcntl.flock(identity_lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise ValueError('ANEURISM isolation slot or server identity is already occupied') from None
        line = sys.stdin.readline(4097)
        if len(line) > 4096:
            raise ValueError('Server settings are too large')
        request = json.loads(line)
        if not isinstance(request, dict) or request.get('customerOwned', False) is not (action == 'run-customer'):
            raise ValueError('Mismatched ANEURISM launch mode')
        supervise(slot, server_id, request)


if __name__ == '__main__':
    try:
        main()
    except (ValueError, FileNotFoundError) as error:
        emit({'ready':False, 'error':str(error) if isinstance(error, ValueError) else 'Required ANEURISM host file is missing'})
        sys.exit(1)
    except Exception:
        # Never echo subprocess arguments: the native startup argv contains GSLT.
        emit({'ready':False, 'error':'ANEURISM network supervisor failed; inspect the private host log'})
        sys.exit(1)
