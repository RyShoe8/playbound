#!/usr/bin/python3 -I
"""Root-owned scope placement only. No executable, shell, path or unit property
is accepted from the caller. Never changes the shared hosting service's limits.
These first five engine defaults are used only by older control planes. Explicit
allocations have fixed bounds; neither is a measured baseline or full isolation.
"""
import json
import os
from pathlib import Path
import pwd
import re
import subprocess
import sys
import time

PROFILES = {
    'renegade-x': (2, 8 * 1024 ** 3, 256),
    'firestorm': (2, 6 * 1024 ** 3, 256),
    'unfortunate-spacemen': (1, 3 * 1024 ** 3, 192),
    'alien-swarm-reactive-drop': (1, 1024 ** 3, 128),
    'tf2-classified': (1, 1024 ** 3, 128),
    'rust': (2, 6144 * 1024 ** 2, 256),
    '7-days-to-die': (2, 6144 * 1024 ** 2, 256),
    'project-zomboid': (2, 4096 * 1024 ** 2, 256),
    'satisfactory': (2, 5120 * 1024 ** 2, 256),
    'palworld': (2, 8192 * 1024 ** 2, 256),
    'ark-survival-evolved': (2, 8192 * 1024 ** 2, 256),
    'ark-survival-ascended': (2, 12288 * 1024 ** 2, 256),
    'enshrouded': (2, 8192 * 1024 ** 2, 256),
    'valheim': (2, 4 * 1024 ** 3, 256),
    'sonic-robo-blast-2-kart': (1, 1024 ** 3, 128),
    'openspades': (1, 1024 ** 3, 128),
    'unreal-tournament': (1, 1024 ** 3, 128),
    'ddnet': (1, 1024 ** 3, 128),
    'openrct2': (1, 1024 ** 3, 128),
    'fistful-of-frags': (1, 1024 ** 3, 128),
    'no-more-room-in-hell': (1, 1024 ** 3, 128),
    'pirates-vikings-and-knights-ii': (1, 1024 ** 3, 128),
    'pre-fortress-2': (1, 1024 ** 3, 128),
    'dystopia': (1, 1024 ** 3, 128),
    'soldat': (1, 1024 ** 3, 128),
    'cs2d': (1, 1024 ** 3, 128),
    'cube-2-sauerbraten': (1, 1024 ** 3, 128),
    'srb2': (1, 1024 ** 3, 128),
    'dr-robotniks-ring-racers': (1, 1024 ** 3, 128),
    'nazi-zombies-portable': (1, 1024 ** 3, 128),
    'arma-cold-war-assault-remastered': (1, 1024 ** 3, 128),
    'teeworlds': (1, 1024 ** 3, 128),
    'bzflag': (1, 1024 ** 3, 128),
    'hedgewars': (1, 1024 ** 3, 128),
    'openttd': (1, 1024 ** 3, 128),
    'luanti': (2, 2 * 1024 ** 3, 128),
    'openarena': (1, 1024 ** 3, 128),
    'arma-3': (2, 4 * 1024 ** 3, 128),
    'star-wars-jedi-knight-ii': (1, 1024 ** 3, 128),
    'battle-for-wesnoth': (1, 1024 ** 3, 128),
    'supertuxkart': (1, 1024 ** 3, 128),
    '0-ad': (2, 2 * 1024 ** 3, 128),
    'ysoccer': (1, 1024 ** 3, 128),
    'flightgear': (1, 1024 ** 3, 128),
    'mindustry': (1, 1024 ** 3, 128),
    'hurry-curry': (1, 1024 ** 3, 128),
    'assaultcube': (1, 1024 ** 3, 128),
    'xonotic': (1, 1024 ** 3, 128),
    'red-eclipse': (1, 1024 ** 3, 128),
    'wolfenstein-enemy-territory': (1, 1024 ** 3, 128),
    'medal-of-honor-allied-assault': (1, 1024 ** 3, 128),
    'freedoom': (1, 1024 ** 3, 128),
    'freeciv': (1, 1024 ** 3, 128),
    'warzone-2100': (1, 1024 ** 3, 128),
    'hypersomnia': (1, 1024 ** 3, 128),
    'terraria': (1, 1024 ** 3, 128),
    'factorio': (1, 2 * 1024 ** 3, 128),
    'unvanquished': (1, 1024 ** 3, 128),
    'openra': (1, 4 * 1024 ** 3, 512),
    'openhv': (1, 4 * 1024 ** 3, 512),
    'earth-2140-trilogy': (1, 4 * 1024 ** 3, 512),
    'rimworld-together': (1, 2 * 1024 ** 3, 128),
    'space-station-14': (1, 4 * 1024 ** 3, 512),
    'triplea': (1, 1024 ** 3, 128),
    'necesse': (1, 1024 ** 3, 128),
    'veloren': (1, 1024 ** 3, 128),
    'barotrauma': (1, 2 * 1024 ** 3, 128),
    'morrowind': (1, 1024 ** 3, 128),
    'bombsquad': (1, 1024 ** 3, 128),
    'counter-strike-source': (1, 1024 ** 3, 128),
    'open-fortress': (1, 1024 ** 3, 128),
    # Wine runs about a dozen processes and 60+ tasks before the engine adds its own.
    'goldeneye-source': (1, 1024 ** 3, 256),
    'deus-ex-goty-edition': (1, 1024 ** 3, 256),
    'battlefield-1942-anthology': (1, 1024 ** 3, 128),
    # An empty Germany server already peaks at 1.6 GB.
    'unturned': (1, 3 * 1024 ** 3, 128),
    'trackmania': (1, 1024 ** 3, 128),
    'team-fortress-2': (1, 1024 ** 3, 128),
    'counter-strike-2': (2, 3*1024 ** 3, 128),
    'dont-starve-together': (1, 1024 ** 3, 128),
    'core-keeper': (1, 2 * 1024 ** 3, 128),
    're-volt-rvgl': (1, 1024 ** 3, 128),
}


def request(arguments):
    if len(arguments) not in (5, 7) or arguments[0] != 'attach':
        raise ValueError('Expected a customer resource placement')
    _, server_id, game, raw_pid, identity = arguments[:5]
    if not re.fullmatch(r'[a-f0-9]{24}', server_id, re.I) or game not in PROFILES or not re.fullmatch(r'[1-9][0-9]{0,9}', raw_pid):
        raise ValueError('Invalid customer resource identity')
    if int(raw_pid) <= 1 or not re.fullmatch(r'[a-f0-9-]{36}:[0-9]+', identity):
        raise ValueError('Invalid process identity')
    limits = None
    if len(arguments) == 7:
        if not all(re.fullmatch(r'[1-9][0-9]{0,4}', value) for value in arguments[5:]):
            raise ValueError('Invalid resource allocation')
        limits = tuple(map(int, arguments[5:]))
        allocation(game, limits)
    return server_id.lower(), game, int(raw_pid), identity, limits


def allocation(game, limits=None):
    if limits is None:
        return PROFILES[game]
    cpu_millis, memory_mib = limits
    if not 250 <= cpu_millis <= 6000 or not 256 <= memory_mib <= (12288 if game == 'ark-survival-ascended' else 8192):
        raise ValueError('Resource allocation exceeds rollout bounds')
    # Keep the reviewed thread budget for JVM, Unity, Unreal and Wine.
    return cpu_millis / 1000, memory_mib * 1024 ** 2, PROFILES[game][2] if game in ('renegade-x', 'firestorm', 'rust', '7-days-to-die', 'project-zomboid', 'satisfactory', 'palworld', 'ark-survival-evolved', 'ark-survival-ascended', 'enshrouded', 'goldeneye-source', 'deus-ex-goty-edition') else 128


def verify_process(pid, identity, uid):
    root = Path('/proc') / str(pid)
    info = (root / 'stat').read_text()
    fields = info[info.rfind(')') + 2:].split()
    actual = Path('/proc/sys/kernel/random/boot_id').read_text().strip() + ':' + fields[19]
    if actual != identity or fields[0] in ('Z', 'X'):
        raise ValueError('Process identity no longer matches')
    status = (root / 'status').read_text()
    ids = re.search(r'^Uid:\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)', status, re.M)
    if not ids or any(int(value) != uid for value in ids.groups()):
        raise ValueError('Only unprivileged hosting processes may be placed')


def verify_caller(pid, uid):
    if 'SUDO_UID' not in os.environ:
        return  # A root operator may run isolated acceptance fixtures directly.
    if os.environ['SUDO_UID'] != str(uid):
        raise ValueError('Only the hosting service may request placement')
    parent = os.getppid()
    for _ in range(8):
        if parent == pid:
            return
        if parent <= 1:
            break
        text = (Path('/proc') / str(parent) / 'stat').read_text()
        parent = int(text[text.rfind(')') + 2:].split()[1])
    raise ValueError('Only the requesting runtime may enter a resource scope')


def scope_command(server_id, game, pid, limits=None):
    cores, memory, tasks = allocation(game, limits)
    scope = f'playbound-customer-{server_id}-{pid}.scope'
    properties = [
        ('Description', 's', ['PlayBound customer runtime ' + server_id]),
        ('PIDs', 'au', ['1', str(pid)]),
        ('CPUAccounting', 'b', ['true']), ('MemoryAccounting', 'b', ['true']),
        ('TasksAccounting', 'b', ['true']),
        ('CPUQuotaPerSecUSec', 't', [str(round(cores * 1000000))]),
        ('MemoryMax', 't', [str(memory)]), ('MemorySwapMax', 't', ['0']),
        ('TasksMax', 't', [str(tasks)]),
        ('CollectMode', 's', ['inactive-or-failed']),
    ]
    command = ['/usr/bin/busctl', '--system', '--timeout=5', 'call', 'org.freedesktop.systemd1',
               '/org/freedesktop/systemd1', 'org.freedesktop.systemd1.Manager', 'StartTransientUnit',
               'ssa(sv)a(sa(sv))', scope, 'fail', str(len(properties))]
    for name, kind, values in properties:
        command.extend([name, kind, *values])
    command.append('0')
    return scope, command


def attach(server_id, game, pid, identity, limits=None):
    account = pwd.getpwnam('playbound')
    verify_caller(pid, account.pw_uid)
    verify_process(pid, identity, account.pw_uid)
    # The unit name, profile and properties are fixed here. Existing units fail
    # rather than being replaced or having their limits relaxed.
    scope, command = scope_command(server_id, game, pid, limits)
    subprocess.run(command, check=True, capture_output=True, timeout=6)
    expected = '/system.slice/' + scope
    deadline = time.monotonic() + 1.5
    while True:
        verify_caller(pid, account.pw_uid)
        verify_process(pid, identity, account.pw_uid)
        if (Path('/proc') / str(pid) / 'cgroup').read_text().strip() == '0::' + expected:
            break
        if time.monotonic() >= deadline:
            raise ValueError('Resource scope placement was not confirmed')
        time.sleep(0.02)
    directory = Path('/sys/fs/cgroup') / expected.lstrip('/')
    # systemd 255 does not expose memory.oom.group as a transient scope
    # property. Set this one fixed cgroup control after identity/path checks.
    (directory / 'memory.oom.group').write_text('1')
    cores, memory, tasks = allocation(game, limits)
    cpu = (directory / 'cpu.max').read_text().split()
    if cpu[0] == 'max' or int(cpu[0]) > cores * int(cpu[1]) or (directory / 'memory.max').read_text().strip() != str(memory) or (directory / 'memory.swap.max').read_text().strip() != '0' or (directory / 'pids.max').read_text().strip() != str(tasks) or (directory / 'memory.oom.group').read_text().strip() != '1':
        raise ValueError('Resource scope limits were not confirmed')
    return {'attached': True, 'scope': scope, 'cpuCores': cores, 'ramBytes': memory, 'maxTasks': tasks, 'swapBytes': 0}


if __name__ == '__main__':
    try:
        if os.geteuid() != 0:
            raise ValueError('Customer resource helper requires its scoped sudo rule')
        print(json.dumps(attach(*request(sys.argv[1:]))))
    except Exception:
        # No raw subprocess stderr, argv or filesystem contents cross this API.
        print(json.dumps({'error': 'Customer resource placement was not confirmed'}))
        sys.exit(1)
