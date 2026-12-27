export function address(row) {
  const host=String(row.host||"").trim().replace(/^\[|\]$/g,"").replace(/\.$/,"").toLowerCase();
  return (host.includes(":")?"["+host+"]":host)+":"+Number(row.port);
}

// Some masters multiplex matches over a single lobby. Their native IDs
// distinguish matches sharing an endpoint. Other feeds may reuse IDs.
export function uniqueServers(rows) {
  const seen=new Map();
  for(const row of rows) {
    const network=row.host && Number(row.port)>0 && row.gameType!=="steam-concurrent";
    const match=/^(?:wesnoth|hw):/.test(row.id || "");
    const key=network?JSON.stringify([row.gameSlug, row.editionSlug, address(row), match ? row.id : null]):Symbol();
    const old=seen.get(key);
    if(!old) {seen.set(key,row); continue;}
    const prefer=row.sourceType==="playbound_hosted" || (old.sourceType!=="playbound_hosted" && row.players!=null && old.players==null);
    const [main,other]=prefer?[row,old]:[old,row];
    const merged={...main,protected:Boolean(row.protected||old.protected)};
    for(const field of ["name","players","maxPlayers","map","gameType","location","mod","ping","pingMs"]) {
      if(merged[field]==null || merged[field]==="") merged[field]=other[field];
    }
    seen.set(key,merged);
  }
  return [...seen.values()];
}

export function serverInfo(row) {
  const endpoint=address(row);
  return {endpoint,title:row.name?.trim()||endpoint,
    occupancy:row.players==null?"Unknown":String(row.players)+(row.maxPlayers?"/"+row.maxPlayers:""),
    map:row.map||"", mode:row.gameType||"",locked:!!row.protected};
}

// A fresh in-memory server per demo. No transport, storage or account access.
export function createPanelDemo(id) {
  const base="/api/hosting/servers/"+encodeURIComponent(id);
  const now=()=>new Date().toISOString();
  const server={id,gameSlug:"xonotic",gameTitle:"Xonotic",name:"Friday Night Arena",description:"Friends-only arena rotation",
    editionSlug:null,visibility:"unlisted",slots:8,online:true,host:"arena.example.invalid",port:26000,onlineSince:now()};
  let players=["Rook","Juniper","Sidewinder"].map((name,i)=>({id:String(i+1),name,pingMs:24+i*13,score:8-i}));
  let bans=[],people=[{userId:"owner",username:"You",role:"owner",rights:[]}],serial=10;
  const MOD=["change_map","kick_players","ban_players","view_insights"].map(k=>"server:"+k);
  let history=true;
  const activity=[];
  const record=(action,detail="")=>activity.unshift({action,detail,actor:"You",actorKind:"user",at:now(),id:String(++serial)});
  const maps={current:"stormkeep",mode:"live",rotation:["stormkeep","darkzone","finalrage"],canNext:true,canRotate:true,
    options:["Stormkeep","Darkzone","Finalrage","Oilrig"].map(label=>({label,value:label.toLowerCase()}))};
  const values={fraglimit:30,timelimit:15};
  const control={role:"owner",maps:true,insights:true,files:false,permissions:"start stop restart change_map configure kick_players ban_players create_backup restore_backup console read_logs manage_access".split(" ").map(k=>"server:"+k),
    capabilities:{players:true,console:true,liveApply:true},
    commands:[{id:"status",label:"Server status"},{id:"list",label:"List players"}],
    definitions:Object.keys(values).map(key=>({key,type:"number",label:key==="fraglimit"?"Frag limit":"Minutes per round",min:1,max:100,step:1,apply:"live",default:values[key]})),values};
  const backup=label=>({label,id:String(++serial),summary:"Game settings and map rotation",kind:"manual",at:now(),snapshot:structuredClone({values,maps,bans,people})});
  let backups=[backup("Before map changes")];
  const schedule={timeZone:null,actions:["restart","configuration-backup","message"],canWarn:true,countsPlayers:true,worldBackups:null,
    alerts:{enabled:true,email:true,canEdit:true},tasks:[{id:"1",enabled:true,action:"restart",hour:4,minute:0,days:[1,2,3,4,5],whenBusy:"warn",message:""},
      {id:"2",enabled:true,action:"message",hour:19,minute:45,days:[5],whenBusy:"wait",message:"Friday Night Arena starts in 15 minutes!"}]};
  // Times in the demo are the visitor's own.
  const nextRun=t=>{
    for(let i=0;t.enabled&&i<8;i++){
      const d=new Date();d.setDate(d.getDate()+i);d.setHours(t.hour,t.minute,0,0);
      if(d>new Date()&&t.days.includes(d.getDay()))return d.toISOString();
    }
    return null;
  };
  record("server_started");
  return async (path,method="GET",body={})=>{
    if(path!==base&&!path.startsWith(base+"/"))throw Error("Outside the demo server");
    const route=path.slice(base.length);
    const write=method!=="GET";
    if(write)record(route==="/action"?(body.action==="stop"?"server_stopped":body.action==="restart"?"server_restarted":"server_started"):"server_updated",route.slice(1));
    switch(route){
      case "":
        if(method==="PATCH")for(const key of ["name","visibility","description"])if(typeof body[key]==="string")server[key]=body[key];
        server.players=players.length;
        server.runtimeState=server.online?"running":"stopped";
        control.status={status:server.runtimeState,host:server.host,port:server.port,players:server.players,maxPlayers:8,
          networkAccess:server.online?"open":"closed",resources:server.online?{collectedAt:now(),cpuCores:0.42,rssBytes:394*1048576}:null};
        return structuredClone({server,control});
      case "/action":
        server.online=body.action!=="stop";server.onlineSince=server.online?now():null;players=[];return {ok:true};
      case "/players":
        if(write)players=players.filter(p=>p.id!==body.playerId);
        return {players};
      case "/bans":
        if(method==="POST"){
          const p=players.find(p=>p.id===body.playerId);
          bans.push({id:String(++serial),playerName:p?.name,playerId:body.playerId,createdAt:now()});
          players=players.filter(row=>row.id!==body.playerId);
        }
        if(method==="DELETE")bans=bans.filter(b=>b.id!==body.banId);
        return {bans};
      case "/maps":
        if(body.action==="rotation")maps.rotation=body.maps;
        if(body.action==="change")maps.current=body.map;
        if(body.action==="next")maps.rotation=[body.map,...maps.rotation.filter(m=>m!==body.map)];
        return structuredClone({...maps,running:server.online});
      case "/settings": Object.assign(values,body.settings);return {ok:true,applied:true};
      case "/schedule":
        if(write&&body.tasks)Object.assign(schedule,{timeZone:body.timeZone,tasks:body.tasks.map(t=>({...t,id:t.id||String(++serial)}))});
        if(write&&body.alerts)Object.assign(schedule.alerts,body.alerts);
        return structuredClone({...schedule,tasks:schedule.tasks.map(t=>({...t,nextRun:nextRun(t)}))});
      case "/access":
        if(method==="POST"){const rights=body.role==="moderator"?[...MOD]:control.permissions.filter(k=>k!=="server:manage_access");people.push({userId:String(++serial),username:body.username,role:body.role,custom:false,rights})}
        if(method==="PATCH")people=people.map(p=>p.userId!==body.userId?p:{...p,custom:!!body.rights,rights:body.rights||(p.role==="moderator"?[...MOD]:control.permissions.filter(k=>k!=="server:manage_access"))});
        if(method==="DELETE")people=people.filter(p=>p.userId!==body.userId);
        return {people};
      case "/insights":{
        if(write)history=body.enabled;
        // A made-up month: evenings, busier at the weekend.
        const hours=[];
        for(let d=29;history&&d>=0;d--)for(let h=18;h<23;h++){
          const at=new Date();at.setDate(at.getDate()-d);at.setHours(h,0,0,0);
          const peak=Math.max(0,[6,1,2,1,3,7,8][at.getDay()]-Math.abs(h-20)-(d*7%3));
          if(peak&&at<new Date())hours.push({at:at.toISOString(),peak,minutes:peak*48});
        }
        const ago=d=>new Date(Date.now()-d*86400000).toISOString();
        return {enabled:history,canEdit:true,days:30,startedAt:ago(40),names:true,hours,playerCount:3,newPlayers:1,
          players:history?[["Rook",2460,19,38,0],["Juniper",1890,14,36,0],["Sidewinder",310,4,9,1]].map(([name,minutes,visits,first,last])=>({name,minutes,visits,firstSeen:ago(first),lastSeen:ago(last)})):[]};
      }
      case "/activity":return {activity:[...activity]};
      case "/backups":
        if(body.action==="create")backups=[backup(body.label||"Manual backup"),...backups].slice(0,3);
        if(method==="DELETE")backups=backups.filter(b=>b.id!==body.backupId);
        if(body.action==="restore"){
          const snap=structuredClone(backups.find(b=>b.id===body.backupId).snapshot);
          Object.assign(values,snap.values);Object.assign(maps,snap.maps);bans=snap.bans;people=snap.people;
        }
        return {backups:[...backups],retention:3};
      case "/world-backups":return {supported:false,backups:[]};
      case "/console":return {output:body.presetId==="list"?players.map(p=>p.name).join(", ")||"Empty":server.name+" · "+maps.current+" · "+players.length+"/8"};
      case "/logs":return {available:true,lines:activity.map(a=>a.at+" "+a.action+" "+a.detail).reverse()};
      default:throw Error("Unavailable in this demo");
    }
  };
}
