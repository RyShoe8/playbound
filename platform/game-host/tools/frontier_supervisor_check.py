"""Run via systemd-run -p PrivateNetwork=yes in a clean staging directory."""
import os
import subprocess
import shutil
import socket
import tempfile
import time
import json
from pathlib import Path
import frontier_supervisor as sup

if set(os.listdir('/sys/class/net')) != {'lo'}:
    raise RuntimeError("Require PrivateNetwork")
sup.STATE = Path(tempfile.mkdtemp(dir=sup.HERE))
sup.RUN = sup.HERE
room = os.urandom(12).hex()
member = os.urandom(12).hex()
address = str(sup.HERE/"test.sock")
with socket.socket(socket.AF_UNIX) as listener:
    Path(address).unlink(missing_ok=True)
    listener.bind(address)
    os.chown(address,sup.AGENT.pw_uid,sup.AGENT.pw_gid)
    os.chmod(address,0o600)
    listener.listen()
    for port in (28611,28614):
        child = subprocess.Popen(["runuser","-u","playbound","--","python3","-EBs","-c",
            f"from frontier_proxy import launch;launch('{room}',{port},8,'{address}','127.0.0.1')"])
        try:
            with listener.accept()[0] as control:
                pid = os.fork()
                if pid==0:
                    sup.run(control,"192.0.2.1","127.0.0.1")
                    os._exit(0)
                for _ in range(100):
                    if os.waitpid(pid,os.WNOHANG)[0]:
                        raise RuntimeError("Early exit")
                    if (sup.RUN/(room+".sock")).exists():
                        break
                    time.sleep(.5)
                time.sleep(1)
                for n in range(port,port+3):
                    with socket.create_connection(("127.0.0.1",n),timeout=3):
                        for _ in range(12):
                            lines=sup.docker("exec","pb-mhf-db-"+room,"cat","/proc/net/tcp","/proc/net/tcp6")
                            if any(row.split()[3]=="01" and row.split()[1].endswith(f":{n:04X}") for row in lines.splitlines()):
                                break
                            time.sleep(.1)
                        else:
                            raise RuntimeError(f"Bridge did not forward TCP {n}")
                def claim():
                    return json.loads(subprocess.check_output(["runuser","-u","playbound","--","python3","-c",
                        f'import socket;s=socket.socket(socket.AF_UNIX);s.connect("{sup.RUN}/{room}.sock");s.sendall(b"{member}");print(s.recv(512).decode())']))
                first = claim()
                assert first==claim() and len(first)==2
                if port==28614:
                    assert old[0]==first[0] and old[1]!=first[1]
                old = first
                print("Private bridge and member credential verified",port,flush=True)
                child.terminate()
                assert os.waitpid(pid,0)[1]==0
                assert (sup.STATE/room/"latest.dump").stat().st_size > 100
        finally:
            child.terminate()
            child.wait(timeout=10)
    Path(address).unlink()
    shutil.rmtree(sup.STATE)
    print("Cold restart and save snapshots passed")
