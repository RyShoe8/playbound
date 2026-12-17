import runpy,os,sys,subprocess,secrets,json,socket,time,tempfile
from pathlib import Path
if os.getuid()==0 or os.environ.get("PB_PRIVATE_JK2_TEST")!="1" or {n for _,n in socket.if_nameindex()}!={"lo"}:
 raise RuntimeError("Requires unprivileged private loopback staging")
os.chdir(Path(__file__).resolve().parent)
slug="star-wars-jedi-knight-ii"
rt=runpy.run_path("customer-runtime.py")
rt["select_game"](slug)
assets=runpy.run_path("customer-xonotic-assets.py")
port=int(sys.argv[1])
cfg=dict(name="PB Private",map="ffa_raven" if port==28070 else "ctf_yavin",maxPlayers=10,g_gametype=0,fraglimit=25,timelimit=15,capturelimit=7,g_friendlyFire=False,rconPassword=secrets.token_urlsafe(18))
for bad in [dict(map='bad;quit'),dict(maxPlayers=100),dict(name='";quit'),dict(rconPassword='bad'),dict(unknown=True)]:
 try:rt['config_bytes'](json.dumps(dict(cfg,**bad)),port)
 except ValueError:continue
 raise Exception('accepted invalid input')
asset=assets["open_assets"](Path(sys.argv[2]).resolve(),slug)
data=Path(tempfile.mkdtemp())
(data/"base").mkdir()
fd=os.memfd_create('room')
os.write(fd,rt["config_bytes"](json.dumps(cfg),port))
os.lseek(fd,0,0)
args=rt["command"](data,fd,port,1024,native_settings=cfg,asset_directory=asset)
assert cfg["rconPassword"] not in str(args)
def query(msg):
 with socket.socket(socket.AF_INET,socket.SOCK_DGRAM) as s:
  s.settimeout(3)
  s.sendto(b'\xff\xff\xff\xff'+msg.encode()+b'\n',('127.0.0.1',port))
  return s.recv(8192)
for i in range(2):
 os.lseek(fd,0,0)
 with tempfile.TemporaryFile() as logs:
  proc=subprocess.Popen(args,pass_fds=(fd,asset),stdout=logs,stderr=logs,stdin=subprocess.PIPE)
  try:
   time.sleep(3)
   if proc.poll()!=None:
    logs.seek(0);print(logs.read()[-440:].replace(cfg['rconPassword'].encode(),b'***'));raise ValueError("failed startup")
   assert cfg["map"].encode() in query("getstatus")
   assert cfg["map"].encode() not in query("rcon "+secrets.token_urlsafe(18)+" status")
   time.sleep(1)
   assert cfg["map"].encode() in query("rcon "+cfg["rconPassword"]+" status")
   assert not (data/"base/private.cfg").read_bytes()
   print("isolated",os.getuid(),port,cfg['map'],i+1,"RCON and occupancy OK")
  finally:
   proc.terminate()
   try:proc.wait(3)
   except subprocess.TimeoutExpired:proc.kill();proc.wait()
