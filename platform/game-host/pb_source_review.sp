// Manual installation on an isolated SourceMod test server only.
// Captures anonymous observations. No campaign writer or network requests.
#pragma semicolon 1
#pragma newdecls required
#include <sourcemod>

public Plugin myinfo = {
    name = "PlayBound private event review",
    author = "PlayBound",
    description = "Observe Reactive Drop missions or Fistful of Frags team rounds",
    version = "1.0"
};

bool swarm;
bool active;
int serials[MAXPLAYERS + 1];
int teams[MAXPLAYERS + 1];
int seats;
int began;
int rounds;
char mapName[PLATFORM_MAX_PATH];

public void OnPluginStart() {
    char game[48];
    GetGameFolderName(game, sizeof(game));
    swarm = StrEqual(game, "reactivedrop");
    if (swarm) {
        if (!HookEventEx("mission_success", MissionEnd) ||
            !HookEventEx("mission_failed", MissionEnd) ||
            !HookEventEx("asw_mission_restart", Restart)) {
            SetFailState("Required Reactive Drop events are unavailable");
        }
    } else if (StrEqual(game, "fof")) {
        if (!HookEventEx("round_end", RoundEnd) || !HookEventEx("game_end", GameEnd) ||
            !HookEventEx("player_team", TeamChange)) {
            SetFailState("Required Fistful of Frags events are unavailable");
        }
    } else {
        SetFailState("Use only on reactivedrop or fof");
    }
    RegServerCmd("pb_review_begin", Begin, "Begin a private test after warmup and team selection");
    RegServerCmd("pb_review_cancel", Cancel, "Discard the current observation");
}

void Discard() {
    if (active) PrintToServer("PB_SOURCE_REVIEW discarded");
    active = false;
}

public void OnMapEnd() { Discard(); }
public void OnClientPutInServer(int client) { Discard(); }
public void OnClientDisconnect(int client) { Discard(); }

public Action Cancel(int args) {
    Discard();
    return Plugin_Handled;
}

public Action Begin(int args) {
    if (active || args != 0 || !IsDedicatedServer()) return Plugin_Handled;
    GetCurrentMap(mapName, sizeof(mapName));
    if (swarm && StrContains(mapName, "asi-jac", false) != 0) {
        PrintToServer("Use a Jacob's Rest co-op map");
        return Plugin_Handled;
    }
    seats = 0;
    rounds = 0;
    int teamA = -1, teamB = -1;
    for (int i = 1; i <= MaxClients; i++) {
        serials[i] = 0;
        if (!IsClientConnected(i)) continue;
        if (!IsClientInGame(i) || IsFakeClient(i) || !IsClientAuthorized(i)) return Plugin_Handled;
        if (swarm) {
            // A connected commander may be spectating. Require a controlled
            // marine at the start, but allow the marine to die during play.
            if (!HasEntProp(i, Prop_Send, "m_hInhabiting")) return Plugin_Handled;
            int marine = GetEntPropEnt(i, Prop_Send, "m_hInhabiting");
            char entity[64];
            if (marine <= MaxClients || !IsValidEntity(marine) ||
                !GetEntityClassname(marine, entity, sizeof(entity)) || !StrEqual(entity, "asw_marine"))
                return Plugin_Handled;
        } else {
            int team = GetClientTeam(i);
            if (team < 2) return Plugin_Handled;
            if (teamA == -1) teamA = team;
            else if (team != teamA && teamB == -1) teamB = team;
            else if (team != teamA && team != teamB) return Plugin_Handled;
            teams[i] = team;
        }
        serials[i] = GetClientSerial(i);
        seats++;
    }
    if (seats < 2 || (swarm && seats > 8) || (!swarm && teamB == -1)) return Plugin_Handled;
    active = true;
    began = GetTime();
    PrintToServer("PB_SOURCE_REVIEW begin map=%s connected=%d time=%d", mapName, seats, began);
    return Plugin_Handled;
}

bool CheckRoom() {
    if (!active) return false;
    char current[PLATFORM_MAX_PATH];
    GetCurrentMap(current, sizeof(current));
    if (!StrEqual(current, mapName)) Discard();
    for (int i = 1; i <= MaxClients && active; i++) {
        if (serials[i] == 0) {
            if (IsClientConnected(i)) Discard();
            continue;
        }
        if (!IsClientInGame(i) || !IsClientAuthorized(i) || IsFakeClient(i) ||
            GetClientSerial(i) != serials[i] || (!swarm && GetClientTeam(i) != teams[i])) Discard();
    }
    return active;
}

public void Restart(Event event, const char[] name, bool dontBroadcast) { Discard(); }
public void TeamChange(Event event, const char[] name, bool dontBroadcast) {
    if (event.GetInt("oldteam", -1) != event.GetInt("team", -2)) Discard();
}

public void MissionEnd(Event event, const char[] name, bool dontBroadcast) {
    if (!CheckRoom()) return;
    char mission[PLATFORM_MAX_PATH];
    event.GetString("strMapName", mission, sizeof(mission));
    if (!StrEqual(mission, mapName)) {
        Discard();
        return;
    }
    active = false;
    PrintToServer("PB_SOURCE_REVIEW %s map=%s connected=%d time=%d", name, mapName, seats, GetTime());
}

public void RoundEnd(Event event, const char[] name, bool dontBroadcast) {
    if (!CheckRoom()) return;
    int law = event.GetInt("LScr", -1);
    int outlaw = event.GetInt("OScr", -1);
    int round = event.GetInt("LRnd", -1);
    int winner = event.GetInt("TWinner", -1);
    if (law < 0 || outlaw < 0 || round < 0 || winner < 0) {
        Discard();
        return;
    }
    rounds++;
    PrintToServer("PB_SOURCE_REVIEW round=%d LScr=%d OScr=%d LRnd=%d TWinner=%d time=%d",
        rounds, law, outlaw, round, winner, GetTime());
}

public void GameEnd(Event event, const char[] name, bool dontBroadcast) {
    if (!CheckRoom()) return;
    if (!rounds) {
        Discard();
        return;
    }
    active = false;
    // TWinner belongs to a round. Do not infer the overall winning team.
    PrintToServer("PB_SOURCE_REVIEW game_end map=%s rounds=%d connected=%d time=%d", mapName, rounds, seats, GetTime());
}
