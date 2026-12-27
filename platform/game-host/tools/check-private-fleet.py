"""Staging only. Run under check-private-fleet.sh inside its disposable private network."""
if not __debug__: raise RuntimeError("Checks require assertions")
import os,time,json,urllib.request,urllib.error,secrets,subprocess
rows=json.load(open('/srv/fleet'))
token=secrets.token_hex(32)
env=dict(os.environ, GAME_HOST_SECRET=token, GAME_HOST_PORT='18742', PLAYBOUND_PRIVATE_FLEET_FILE='/srv/fleet')
def call(path='/managed',body=None,method=None,expect=200):
 req=urllib.request.Request('http://127.0.0.1:18742'+path,method=method,headers={'Authorization':'Bearer '+token,'Content-Type':'application/json'},data=json.dumps(body).encode() if body else None)
 try:
  with urllib.request.urlopen(req,timeout=60) as res:
   assert res.status==expect
   return json.load(res)
 except urllib.error.HTTPError as e:
  if e.code!=expect: raise RuntimeError(str(e.code)+' '+str(e.read()[:160]))
def start():
 agent=subprocess.Popen(['node','/srv/pb-agent/index.js'],env=env)
 for _ in range(60):
  if agent.poll()!=None: raise RuntimeError('fleet failed')
  try: call();return agent
  except urllib.error.URLError:time.sleep(.3)
 raise TimeoutError()
bridges=[subprocess.Popen(['systemd-socket-activate','--listen=127.0.0.1:'+str(r['port']),'/usr/lib/systemd/systemd-socket-proxyd','/run/playbound-private/'+r['id']+'/game.sock']) for r in rows]
agent=start()
try:
 capacity=call('/managed/capacity')['workers']
 assert len(capacity)==2 and all(set(w)=={'game','region','maxSlots'} for w in capacity)
 for r in rows:
  claim=dict(gameSlug=r['game'],regionKey='staging',slots=4)
  call('/managed/enroll',dict(claim,slots=6),expect=409)
  assert call('/managed/enroll',claim,expect=201)=={'id':r['id'],'maxSlots':r['maxSlots']}
  req=dict(communityServerId=r['id'],gameSlug=r['game'],editionSlug='java',customerOwned=True,name='Staging',settings=dict(maxPlayers=r['port']-34997))
  call(body=dict(req,editionSlug='bedrock'),expect=403)
  call(body=dict(req,customerOwned=False),expect=403)
  call(body=dict(req,settings=dict(maxPlayers=r['maxSlots']+1)),expect=403)
  call(body=req,expect=202)
 for _ in range(120):
  inv=call()
  if len(inv['rooms'])==2 and all(inv['jobs'][r['id']]['status']=='running' for r in rows):break
  if any(j.get('status')=='failed' for j in inv['jobs'].values()):raise RuntimeError('worker failed')
  time.sleep(1)
 else:raise RuntimeError('worker timeout')
 print('Two managed rooms running')
 agent.terminate();agent.wait(20);agent=start()
 inv=call()
 call('/managed/enroll',claim,expect=409)
 assert call('/managed/capacity')['workers']==[]
 print('Pool stayed exhausted after fleet restart')
 for r in rows:
  room,=[x for x in inv['rooms'] if x['communityServerId']==r['id']]
  assert room['host']==r['host'] and room['port']==r['port']
  path='/managed/'+r['id']
  for _ in range(20):
   data=call(path+'/players')
   if data['players']==0 and data['maxPlayers']==r['port']-34997:break
   time.sleep(1)
  else:raise RuntimeError('player check')
  subprocess.run(['node','--input-type=module','-e',f"import {{queryMinecraftJava}} from '/srv/pb-agent/minecraftJavaQuery.js'; const s=await queryMinecraftJava({room['port']}); if(s?.maxPlayers!=={r['port']-34997})throw Error('wrong server'); console.log('Verified external status',s)"],check=True)
  call(path+'/logs')
  call(path+'/world-backups',dict(action='list',gameSlug='rust'),expect=403)
  print('Passed restart, address, occupancy, logs, foreign backup denial',r['port'])
 time.sleep(10)
 for r in rows:
  path='/managed/'+r['id']
  assert call(path,method='DELETE')['ok']
  b=call(path+'/world-backups',dict(action='create',gameSlug=r['game']))['backup']
  assert b['files']>0
  call(path+'/world-backups',dict(action='restore',gameSlug=r['game'],backupId=b['id']))
  print('Stopped, backed up and restored',r['port'])
 assert not call()['rooms']
finally:
 agent.terminate();agent.wait(20)
