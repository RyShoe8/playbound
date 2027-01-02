-- Private Hedgewars style. Load once before onGameStart, after existing callbacks.
local started, finished = false, false
local start, result = onGameStart, onGameResult

function onGameStart()
    if start then start() end
    started = true
end

function onGameResult(clan)
    if result then result(clan) end
    if not started or finished then
        WriteLnToConsole("PB_CLAN_REVIEW discarded")
        return
    end
    finished = true
    WriteLnToConsole("PB_CLAN_REVIEW clan=" .. tostring(clan))
end
