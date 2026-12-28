const ID = '0123456789abcdef01234567';
const BASE = `/api/hosting/servers/${ID}`;
function createHostingFixture(root) {
  const fs = require('node:fs');
  const path = require('node:path');
  const moderator = process.env.PLAYBOUND_SMOKE_HOSTING === 'moderator';
  const permissions = (moderator ? ['view','change_map','kick_players','ban_players'] : ['view','configure','start','stop','restart','change_map','kick_players','ban_players','console','read_logs','create_backup','restore_backup','manage_access','delete','read_files','write_files']).map(p => `server:${p}`);
  const server = { id:ID,name:'Fixture Clubhouse',gameTitle:'Xonotic',description:'A server for friends',visibility:'unlisted',slots:16,players:2,online:true,host:'127.0.0.1',port:26000,runtimeState:'running' };
  const control = { role:moderator ? 'moderator' : 'owner',permissions,insights:true,maps:true,capabilities:{players:true,console:true,liveApply:true},status:{status:'running',host:server.host,port:server.port,resources:{cpuCores:0.1,rssBytes:256*1024**2,collectedAt:new Date().toISOString()}},definitions:[{key:'bots',label:'Bot fill target',feature:'bots',type:'number',min:0,max:16,default:0,apply:'live'}],values:{bots:0},commands:[{id:'status',label:'Server status',description:'Show the current map and connected players.',command:'status'}] };
  if(!moderator){
    control.rulePresets=[{name:"Builder",values:{raids:"none"}}];
    control.definitions.push({key:"raids",label:"Raid frequency",type:"enum",options:[{value:"inherit",label:"Keep saved setting"},{value:"none",label:"None"}],apply:"restart",default:"inherit"});
    control.values.raids="inherit";
  }
  const schedule = {timeZone:'UTC',tasks:[],actions:['restart','world-backup','configuration-backup','message'],canWarn:true,countsPlayers:true,worldBackups:{automatic:true,restarts:true,lastAt:null,result:null},wipe:{canWipe:true,running:false,lastAt:null,result:null},alerts:{enabled:true,email:true,canEdit:true}};
  if (process.env.PLAYBOUND_SMOKE_FILES === '1') { server.online = false; server.runtimeState = 'stopped'; control.status.status = 'stopped'; control.files = !moderator; }
  if (process.env.PLAYBOUND_SMOKE_HOSTING === 'private') {
    Object.assign(server,{gameSlug:'valheim',gameTitle:'Valheim',slots:10,online:false,runtimeState:'stopped'});
    control.status.status='stopped';
  }
  let saved = '{"day":1}', etag = 'original';
  const history = [];
  let rights = null;
  let upload = null, machineGame = null, machineMods = [];
  return (_event,input) => {
    const method = input.method || 'GET', route = input.path;
    if (process.env.PLAYBOUND_SMOKE_MACHINES === '1') {
      if(route==='/api/hosting/software' && input.body.op==='status')return {state:'available'};
      if(route==='/api/hosting/me')return {softwareSandbox:true,machinePilot:true,subscription:{status:'active',slotCapacity:12,allocatedSlots:0,runningServers:0,regionLabel:'Dallas'},servers:[],games:[{profileKey:'a:base',gameSlug:'openarena',gameTitle:'OpenArena',sizes:[2,3,4,5]}]};
      if(route==='/api/hosting/self-hosted'){
        if(input.body.op==='list')return {limit:3,machines:[{id:'test',name:'Workshop',pairedAt:'2026-01-01',cloud:'ubuntu',joinAddress:'192.0.2.1',lastSeen:new Date().toISOString(),capabilities:{system:'ubuntu',availableMB:4096,cores:4,totalMB:16384,idleCores:2.4,free:32212254720,diskTotal:85899345920,games:['openarena','teeworlds','luanti'],rooms:2,settingsV1:true,rosterV1:true,modsV1:true}}]};
        if(input.body.op==='mods')return {found:[{id:'Jeija/mesecons',title:'Mesecons',about:'Digital circuitry, including wires, buttons and lights.'}]};
        if(input.body.op==='enqueue' && input.body.action.action==='add-mod')machineMods=[{id:input.body.action.mod,title:'Mesecons'}];
        if(input.body.op==='enqueue'){machineGame=input.body.action.game;return {state:'queued'};}
        if(input.body.op==='result' && machineGame==='luanti')return {state:'done',output:{online:false,worldReady:true,mods:machineMods,backup:true,port:30000,limit:8,map:null,players:null}};
        if(input.body.op==='result')return {state:'done',output:{online:true,players:3,map:'oa_dm3',port:27960,limit:8,rssMB:245,cpuCores:0.13,roster:[{id:'a'.repeat(32),name:'Fixture Player'}]}};
      }
    }
    if (method !== 'GET') fs.appendFileSync(path.join(root,'hosting-writes.jsonl'),JSON.stringify(input)+'\n');
    if (process.env.PLAYBOUND_SMOKE_HOSTING === 'private') {
      if (route === '/api/hosting/me') return {subscription:{status:'active',slotCapacity:12,regionLabel:'US Central'},servers:[server],shared:[],games:[
        {profileKey:'valheim:base',gameSlug:'valheim',gameTitle:'Valheim',sizes:[10]},
        {profileKey:'xonotic:base',gameSlug:'xonotic',gameTitle:'Xonotic',sizes:[2,3,4]}
      ]};
      if (method === 'POST' && (route === '/api/hosting/servers' || route === BASE+'/token')) return {ok:true};
    }
    if (route === '/api/hosting/me') return {subscription:{status:'active',tierName:'PlayBound Dedicated',slotCapacity:8,regionLabel:'US Central'},servers:[server],shared:[]};
    if (route === BASE) {
      if (method === 'PATCH') Object.assign(server,input.body);
      return {server,control};
    }
    if (route === `${BASE}/files`) {
      const body = input.body;
      if (body.action === 'list') return {entries:saved == null ? [] : [{name:'world.json',directory:false,bytes:Buffer.byteLength(saved)}]};
      if (body.action === 'read' || body.action === 'stat') return {path:'world.json',text:Buffer.byteLength(saved) <= 256*1024 ? saved : null,etag,version:etag,contentBase64:Buffer.byteLength(saved) <= 256*1024 ? Buffer.from(saved).toString('base64') : '',bytes:Buffer.byteLength(saved)};
      if (body.action === 'read-chunk') return {contentBase64:Buffer.from(saved).subarray(body.offset,body.offset+1024**2).toString('base64')};
      if (body.action === 'upload-begin') { upload = {chunks:[],bytes:body.bytes}; return {uploadId:'fixture-upload',chunkBytes:1024**2}; }
      if (body.action === 'upload-chunk') { upload.chunks.push(Buffer.from(body.contentBase64,'base64')); return {received:body.offset+upload.chunks.at(-1).length}; }
      if (body.action === 'upload-commit') { saved = Buffer.concat(upload.chunks).toString(); etag = 'uploaded'; upload = null; return {saved:true,etag}; }
      if (body.action === 'upload-cancel') { upload = null; return {cancelled:true}; }
      if (body.action === 'history') return {history};
      if (body.action === 'write') { history.unshift({id:'revision',path:'world.json',at:new Date().toISOString()}); saved = Buffer.from(body.contentBase64,'base64').toString(); etag = 'updated'; return {etag}; }
      if (body.action === 'delete') { saved = null; return {deleted:true}; }
      return {ok:true};
    }
    if (route === `${BASE}/schedule`) { if (method === 'PUT') Object.assign(schedule,input.body); if (method === 'POST') schedule.wipe.running = true; return schedule; }
    if (route === `${BASE}/settings`) { Object.assign(control.values,input.body.settings); return {outcome:'applied-live',rejected:[]}; }
    if (route === `${BASE}/console`) return input.body.command === 'fail' ? {error:'Fixture command rejected'} : {output:'<script>Never execute output</script>'};
    if (route === `${BASE}/logs`) return {available:true,truncated:true,lines:['<script>Never execute captured output</script>','Ready']};
    if (route === `${BASE}/players`) return {players:[{id:'7',name:'Fixture Player',pingMs:42}]};
    if (route === `${BASE}/bans`) return {bans:[]};
    if (route === `${BASE}/maps`) return {options:[{value:'stormkeep',label:'Stormkeep'}],current:'stormkeep',mode:'live',canNext:true,canRotate:true,rotation:['stormkeep']};
    if (route === `${BASE}/backups`) return {retention:3,backups:[{id:'backup1',kind:'manual',label:'Before game night',at:new Date().toISOString(),summary:'Saved configuration'}]};
    if (route === `${BASE}/world-backups`) return {supported:false,backups:[]};
    if (route === `${BASE}/insights`) return {enabled:true,canEdit:!moderator,days:30,startedAt:new Date().toISOString(),names:true,hours:[{at:new Date().toISOString(),peak:3,minutes:120}],players:[{name:'<b>Rook</b>',firstSeen:new Date().toISOString(),lastSeen:new Date().toISOString(),minutes:60,visits:2}],playerCount:1,newPlayers:1};
    if (route === `${BASE}/access` && method === 'PATCH') { rights = input.body.rights; return {ok:true}; }
    if (route === `${BASE}/access`) return {people:[{userId:'owner',username:'Smoke User',role:'owner',custom:false,rights:[]},{userId:'friend',username:'Friend',role:'moderator',custom:!!rights,rights:rights||['server:kick_players']}]};
    if (route === `${BASE}/activity`) return {activity:[{id:'activity',actor:'Smoke User',action:'server_started',at:new Date().toISOString()}]};
    return {ok:true};
  };
}
module.exports = {createHostingFixture};
