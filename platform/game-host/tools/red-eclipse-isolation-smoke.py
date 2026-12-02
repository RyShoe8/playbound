#!/usr/bin/python3 -I
"""Operator-only, bounded Red Eclipse namespace smoke test on port 28837."""
import importlib.machinery
import importlib.util
import os
from pathlib import Path
import pwd
import shutil
import signal
import subprocess
import sys
import tempfile
import time

PORT = 28837
HERE = Path(__file__).resolve().parent


def load(name, filename):
    loader = importlib.machinery.SourceFileLoader(name, str(HERE / filename))
    spec = importlib.util.spec_from_loader(name, loader)
    module = importlib.util.module_from_spec(spec)
    loader.exec_module(module)
    return module


def main():
    if os.getuid() != 0 or os.geteuid() != 0 or len(sys.argv) != 1:
        raise ValueError('Direct root operator required; no arguments accepted')
    runtime = load('pb_runtime', 'customer-runtime.py')
    assets = load('pb_assets', 'customer-xonotic-assets.py')
    runtime.select_game('red-eclipse')
    # A distinct unprivileged UID proves the runtime does not depend on the
    # shared PlayBound service account's filesystem permissions.
    account = pwd.getpwnam('nobody')
    room = Path(tempfile.mkdtemp(prefix='pb-red-isolation-'))
    process = None
    asset_fd = None
    config_fd = None
    try:
        os.chown(room, account.pw_uid, account.pw_gid)
        os.chmod(room, 0o700)
        asset_fd = assets.open_assets(game='red-eclipse')
        config_fd = os.memfd_create('pb-red-config', os.MFD_ALLOW_SEALING)
        os.write(config_fd, runtime.config_bytes('{"name":"PlayBound Isolation Test","maxPlayers":4,"map":"rift"}', PORT))
        os.lseek(config_fd, 0, os.SEEK_SET)
        args = runtime.command(room, config_fd, PORT, 1024, asset_directory=asset_fd)

        def drop():
            os.setgroups([])
            os.setgid(account.pw_gid)
            os.setuid(account.pw_uid)

        with (room / 'output.log').open('wb') as output:
            process = subprocess.Popen(args, stdout=output, stderr=subprocess.STDOUT,
                                       pass_fds=(config_fd, asset_fd), start_new_session=True,
                                       preexec_fn=drop)
            deadline = time.monotonic() + 18
            bound = False
            while time.monotonic() < deadline:
                if process.poll() is not None:
                    raise ValueError(f'Red Eclipse exited {process.returncode}: {(room / "output.log").read_text(errors="replace")[-1500:]}')
                # The matching native port appears in the host UDP table.
                state = subprocess.check_output(['/usr/bin/ss', '-H', '-lun'], text=True)
                if f':{PORT} ' in state and f':{PORT + 1} ' in state:
                    bound = True
                    break
                time.sleep(0.5)
            if not bound:
                raise ValueError(f'Red Eclipse did not bind both UDP ports: {(room / "output.log").read_text(errors="replace")[-1500:]}')
            query = subprocess.check_output([
                '/usr/bin/node', '--input-type=module', '-e',
                'import {queryRedEclipse} from "../playerQueries.js"; '
                'const r=await queryRedEclipse(28837); '
                'if (!r || r.players!==0 || r.maxPlayers!==5) process.exit(2); '
                'console.log(JSON.stringify(r));',
            ], cwd=HERE, text=True, timeout=8).strip()
            print(f'Red Eclipse private-UID namespace and native query passed: {query}')
    finally:
        if process is not None and process.poll() is None:
            os.killpg(process.pid, signal.SIGTERM)
            try:
                process.wait(timeout=4)
            except subprocess.TimeoutExpired:
                os.killpg(process.pid, signal.SIGKILL)
                process.wait(timeout=4)
        if config_fd is not None:
            os.close(config_fd)
        if asset_fd is not None:
            os.close(asset_fd)
        shutil.rmtree(room)


if __name__ == '__main__':
    main()
