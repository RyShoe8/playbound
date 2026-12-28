-- Private SRB2Kart 1.6 staging only. Use a fresh -home for each race.
-- Never distribute the order, player identities or resulting file to clients.
-- A server slot is mapped to an account separately by the host.
if not isdedicatedserver or not isserver or VERSION ~= 1 or SUBVERSION ~= 6 then return end

local active, used, slots, size = false, false, {}, 0
local token, track, expected
local function emit(line)
    local file = io.open("pb-kart-result.txt", "a")
    if not file then active = false return end
    file:write(line.."\n")
    file:close()
end

local function drop(reason)
    if active then
        active = false
        emit("CANCEL "..reason)
    end
end

addHook("MapLoad", function()
    if used then drop("restart") return end
    if not netgame or gametype ~= GT_RACE then return end
    local order = io.open("pb-kart-order.txt", "r")
    if not order then return end
    token = order:read("*l")
    track = order:read("*l")
    expected = tonumber(order:read("*l"))
    order:close()
    if not token or not expected or expected < 2 or expected > 16 or track ~= G_BuildMapName(gamemap) then return end
    used = true
    active = true
    emit("KART 1.6 "..token.." "..track.." "..expected)
end)

-- Freeze the grid before any kart moves. Ignore spectators outside the grid.
local function inspect(final)
    local total = 0
    local starting = size == 0
    if starting and final then drop("no-grid") return end
    for p in players.iterate do
        if not p.spectator then
            local slot = #p
            if p.bot ~= 0 then drop("bot") return end
            if starting then
                slots[slot] = true
                emit("GRID "..slot)
            elseif not slots[slot] then drop("changed-grid") return end
            total = total+1
            if final then
                if (p.pflags & PF_TIMEOVER) ~= 0 or p.exiting <= 0 or p.realtime <= 0 then
                    drop("unfinished") return
                end
                emit("TIME "..slot.." "..p.realtime)
            end
        end
    end
    if total ~= expected then drop("count") return end
    size = total
    if final and active then
        active = false
        emit("END")
    end
end

addHook("ThinkFrame", function()
    if active then inspect(false) end
end)
addHook("PlayerQuit", function(p)
    if active and slots[#p] then drop("disconnect") end
end)
addHook("IntermissionThinker", function()
    if active then inspect(true) end
end)
