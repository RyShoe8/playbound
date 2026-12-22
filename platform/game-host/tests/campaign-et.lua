-- Run after etScriptHeader(order) and the real campaign-et.lua in the same chunk.
-- No real network or game files. Model the server's numeric client API.
local clients, events, buffer = {}, {}, ""
local phase = 1
local wrote = 0
et = {
  TEAM_AXIS=1, TEAM_ALLIES=2, GS_WARMUP=1, GS_PLAYING=0, GS_INTERMISSION=3,
  CS_MULTI_MAPWINNER=5, FS_WRITE=1, EXEC_APPEND=2,
  RegisterModname=function() end,
  trap_Cvar_Set=function(name,value) events[name]=value end,
  trap_Cvar_Get=function(key) return key=="gamestate" and tostring(phase) or testMap end,
  trap_SendConsoleCommand=function(_,cmd)
    local n,side=cmd:match("forceteam (%d) ([rb])")
    if n then clients[tonumber(n)].team=side=="b" and 2 or 1 end
    events[cmd]=(events[cmd] or 0)+1
  end,
  trap_GetConfigstring=function() return {w="1"} end,
  trap_GetUserinfo=function(n) return clients[n] end,
  trap_SetUserinfo=function(n,info) clients[n]=info end,
  Info_ValueForKey=function(info,key)return info[key] or "" end,
  Info_SetValueForKey=function(info,key,v)info[key]=v return info end,
  ClientUserinfoChanged=function()end,
  gentity_get=function(n,key)
    local fields={["pers.connected"]=2, ["sess.sessionTeam"]=clients[n].team,
      ["sess.kills"]=3,["sess.deaths"]=1,["sess.kill_assists"]=2,["sess.skillpoints"]=2.5}
    return assert(fields[key],key)
  end,
  trap_FS_FOpenFile=function(file,mode)assert(file=="pb-final.txt" and mode==et.FS_WRITE) return 11,0 end,
  trap_FS_Write=function(data,len,file)assert(#data==len and file==11) buffer=data end,
  trap_FS_FCloseFile=function(file)assert(file==11) wrote=wrote+1 end
}
et_InitGame()
assert(events.g_doWarmup=="1" and events.match_minplayers=="7")
clients[7]={name="Intruder"}
assert(et_ClientConnect(7,1,0))
et_ClientDisconnect(7)
local keys={}
for key,seat in pairs(tickets) do keys[seat]=key end
for n=0,5 do
  clients[n]={name="Player",pbseat=keys[n],team=3}
  assert(not et_ClientConnect(n,1,keys[n] and 0 or 1))
  et_ClientBegin(n)
end
et_RunFrame(0)
et_RunFrame(500)
et_RunFrame(3500)
assert(events["start_match\n"]==1 and events.g_doWarmup=="0" and events.match_minplayers=="6")
for n=0,5 do
  assert(clients[n].team==(n%2==attacking and 2 or 1))
  if not keys[n] then assert(clients[n].name==callsigns[n+1]) end
end
phase=et.GS_PLAYING
et_RunFrame(5000)
phase=et.GS_INTERMISSION
et_RunFrame(65000)
et_RunFrame(66000)
assert(wrote==1)
return buffer
