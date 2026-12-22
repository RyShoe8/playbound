-- ET: Legacy 2.86.2. The agent prepends one private, numeric seat table.
-- The server never trusts a nickname, a client score, or a requested side.
local seats, bots, arrived, assigned = {}, {}, {}, {}
local lastFill=-5000
local begun, complete, readyAt, last = nil, false, nil, -1000
local function side(seat)
  if seat % 2 == attacking then return et.TEAM_ALLIES end
  return et.TEAM_AXIS
end
local function issue(cmd) et.trap_SendConsoleCommand(et.EXEC_APPEND,cmd.."\n") end
local function seatOf(n)
  local key=et.Info_ValueForKey(et.trap_GetUserinfo(n),"pbseat")
  return tickets[key]
end
function et_ClientConnect(n,first,isBot)
  bots[n]=isBot==1
  assigned[n]=seatOf(n)
  if not bots[n] and not assigned[n] then return "Use Join mission in PlayBound." end
end
function et_ClientBegin(n) arrived[n]=true end
function et_ClientDisconnect(n) arrived[n]=nil bots[n]=nil assigned[n]=nil end
function et_ClientCommand(n,cmd)
  if cmd=="team" or cmd=="callvote" or cmd=="ready" or cmd=="readyteam" then return 1 end
  return 0
end
-- A callsign follows the campaign seat, even if Omni-bot reuses a client slot.
local function nameBot(n,seat)
  local info=et.trap_GetUserinfo(n)
  local target=callsigns[seat+1]
  if et.Info_ValueForKey(info,"name")~=target then
    et.trap_SetUserinfo(n,et.Info_SetValueForKey(info,"name",target))
    et.ClientUserinfoChanged(n)
  end
end
local function roster()
  local live,ai,humans = {},{},{}
  for n=0,7 do
    if arrived[n] and et.gentity_get(n,"pers.connected")==2 then
      if bots[n] then table.insert(ai,n)
      else
        local seat=seatOf(n)
        if not seat or assigned[n]~=seat or live[seat] then issue("clientkick "..n) return false end
        live[seat]=n
        humans[side(seat)]=true
      end
    end
  end
  if not humans[et.TEAM_AXIS] or not humans[et.TEAM_ALLIES] then return false end
  if #ai>4 then return false end
  local balanced=true
  -- Preserve each bot's slot until replaced instead of shuffling it every tick.
  for seat=0,5 do
    if not live[seat] and seats[seat] then
      for j,n in ipairs(ai) do
        if n==seats[seat] then live[seat]=table.remove(ai,j) break end
      end
    end
  end
  for seat=0,5 do
    if not live[seat] then live[seat]=table.remove(ai,1) end
    local n=live[seat]
    if not n then return false end
    if bots[n] then nameBot(n,seat) end
    if et.gentity_get(n,"sess.sessionTeam")~=side(seat) then
      issue("forceteam "..n..(side(seat)==et.TEAM_ALLIES and " b" or " r"))
      balanced=false
    end
  end
  seats=live
  return balanced
end
local function report(seconds)
  local result=et.Info_ValueForKey(et.trap_GetConfigstring(et.CS_MULTI_MAPWINNER),"w")
  if result~="0" and result~="1" then return end
  local output=string.format("%s %s %s %d\n",mission,et.trap_Cvar_Get("mapname"),result,seconds)
  for seat=0,5 do
    local n=seats[seat]
    if not n or not arrived[n] or (not bots[n] and assigned[n]~=seat) or et.gentity_get(n,"sess.sessionTeam")~=side(seat) then return end
    local xp=0
    for skill=0,6 do xp=xp+et.gentity_get(n,"sess.skillpoints",skill) end
    output=output..string.format("%d %d %d %d %d %d %d\n",seat,side(seat),bots[n] and 1 or 0,
      et.gentity_get(n,"sess.kills"),et.gentity_get(n,"sess.deaths"),et.gentity_get(n,"sess.kill_assists"),math.max(0,math.floor(xp)))
  end
  local f=et.trap_FS_FOpenFile("pb-final.txt",et.FS_WRITE)
  if f and f>0 then
    et.trap_FS_Write(output,#output,f)
    et.trap_FS_FCloseFile(f)
    complete=true
  end
end
function et_InitGame()
  et.RegisterModname("PlayBound missions")
  -- Server defaults can override command-line cvars on initial map load.
  -- Hold the countdown even if all six Omni-bots report ready immediately.
  et.trap_Cvar_Set("g_doWarmup","1")
  et.trap_Cvar_Set("g_warmup","10")
  et.trap_Cvar_Set("match_minplayers","7")
  issue("bot maxbots 6")
end
function et_RunFrame(t)
  if complete or t-last<500 then return end
  last=t
  local phase=tonumber(et.trap_Cvar_Get("gamestate"))
  if phase==et.GS_INTERMISSION then
    if begun then report(math.floor((t-begun)/1000)) end
    return
  end
  if phase==et.GS_WARMUP and t-lastFill>=5000 then
    issue("bot maxbots 6")
    lastFill=t
  end
  if not roster() then readyAt=nil return end
  if phase==et.GS_PLAYING then begun=begun or t return end
  if phase~=et.GS_WARMUP then return end
  local missing=false
  for _,seat in pairs(tickets) do if bots[seats[seat]] then missing=true end end
  readyAt=readyAt or t
  if t-readyAt>=(missing and 60000 or 2500) then
    et.trap_Cvar_Set("match_minplayers","6")
    et.trap_Cvar_Set("g_doWarmup","0")
    issue("start_match")
    readyAt=t+30000
  end
end
