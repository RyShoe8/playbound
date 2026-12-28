// Private NMRiH staging only. A room gets its own SourceMod data directory.
// No chat commands, submitted scores, names, console secrets or network calls.
#pragma semicolon 1
#pragma newdecls required
#include <sourcemod>

public Plugin myinfo = {
    name = "PlayBound Emergency Frequency recorder",
    author = "PlayBound",
    description = "Records one bound NMO extraction for offline review",
    version = "1.0.0"
};

enum Phase { Waiting, Playing, Pickup, Closed }
Phase phase = Waiting;
char attempt[33], mission[64], accounts[8][18], output[PLATFORM_MAX_PATH];
int count, started, slots[8], serials[8], rescued, order[8];
bool extracted[8], fromZone[8];

bool readField(File file, char[] dest, int size, bool digits = false) {
    char line[128];
    if (!file.ReadLine(line, sizeof(line))) return false;
    TrimString(line);
    if (!line[0] || strlen(line) >= size) return false;
    for (int i = 0; line[i]; i++) {
        if (IsCharNumeric(line[i])) continue;
        if (digits || !(IsCharAlpha(line[i]) || line[i] == '_')) return false;
    }
    strcopy(dest, size, line);
    return true;
}

bool readOrder(File file) {
    if (!readField(file, attempt, sizeof(attempt)) || strlen(attempt) != 32) return false;
    for (int i = 0; i < 32; i++) {
        if (!IsCharNumeric(attempt[i]) && !(attempt[i] >= 'a' && attempt[i] <= 'f')) return false;
    }
    if (!readField(file, mission, sizeof(mission)) || StrContains(mission, "nmo_") != 0) return false;
    char size[2];
    if (!readField(file, size, sizeof(size), true)) return false;
    count = StringToInt(size);
    if (count < 2 || count > 8) return false;
    for (int i = 0; i < count; i++) {
        if (!readField(file, accounts[i], sizeof(accounts[]), true) || strlen(accounts[i]) != 17) return false;
        for (int j = 0; j < i; j++) if (StrEqual(accounts[i], accounts[j])) return false;
    }
    char extra[4];
    return !file.ReadLine(extra, sizeof(extra));
}

bool supportedBuild() {
    char game[32], line[128];
    GetGameFolderName(game, sizeof(game));
    if (!StrEqual(game, "nmrih")) return false;
    File info = OpenFile("steam.inf", "r", true, "GAME");
    if (info == null) return false;
    bool patch, app;
    while (info.ReadLine(line, sizeof(line))) {
        TrimString(line);
        if (StrEqual(line, "PatchVersion=1.1.5.0")) patch = true;
        if (StrEqual(line, "appID=224260")) app = true;
    }
    delete info;
    return patch && app;
}

public void OnPluginStart() {
    if (!supportedBuild()) SetFailState("Unsupported NMRiH server build");
    char path[PLATFORM_MAX_PATH];
    BuildPath(Path_SM, path, sizeof(path), "data/pb_rescue_order.txt");
    File file = OpenFile(path, "r");
    if (file == null || !readOrder(file)) SetFailState("Missing or invalid private rescue order");
    delete file;
    BuildPath(Path_SM, output, sizeof(output), "data/pb_rescue_%s.json", attempt);
    if (FileExists(output)) SetFailState("Attempt already recorded");
    HookEvent("nmrih_round_begin", Begin);
    HookEvent("extraction_begin", PickupBegins);
    HookEvent("player_extracted", Survivor);
    HookEvent("extraction_complete", Finish);
    HookEvent("extraction_expire", Finish);
}

int seatOf(int client) {
    char account[32];
    if (client < 1 || client > MaxClients || !IsClientInGame(client) || IsFakeClient(client)
        || !GetClientAuthId(client, AuthId_SteamID64, account, sizeof(account), true)) return -1;
    for (int i = 0; i < count; i++) if (StrEqual(account, accounts[i])) return i;
    return -1;
}

bool sameParty(bool bind) {
    char map[PLATFORM_MAX_PATH];
    GetCurrentMap(map, sizeof(map));
    if (!StrEqual(map, mission)) return false;
    int seen;
    for (int client = 1; client <= MaxClients; client++) {
        if (!IsClientConnected(client)) continue;
        int seat = seatOf(client);
        if (seat == -1 || (seen & (1 << seat))) return false;
        seen |= 1 << seat;
        if (bind) {
            if (!IsPlayerAlive(client)) return false;
            serials[seat] = GetClientSerial(client);
            slots[seat] = client;
        } else if (slots[seat] != client || serials[seat] != GetClientSerial(client)) return false;
    }
    return seen == (1 << count) - 1;
}

public void OnMapEnd() {
    if (phase != Waiting) phase = Closed;
}
public void OnClientDisconnect(int client) {
    if (phase != Waiting) phase = Closed;
}
public void OnClientConnected(int client) {
    if (phase != Waiting) phase = Closed;
}
public void Begin(Event event, const char[] name, bool silent) {
    if (phase != Waiting) {
        phase = Closed;
        return;
    }
    if (!sameParty(true)) return;
    started = GetTime();
    phase = Playing;
}
public void PickupBegins(Event event, const char[] name, bool silent) {
    if (phase == Waiting) return;
    phase = (phase == Playing && sameParty(false)) ? Pickup : Closed;
}
public void Survivor(Event event, const char[] name, bool silent) {
    if (phase == Waiting) return;
    int seat = seatOf(event.GetInt("player_id"));
    if (phase != Pickup || seat < 0 || extracted[seat] || !sameParty(false)) {
        phase = Closed;
        return;
    }
    extracted[seat] = true;
    fromZone[seat] = event.GetBool("from_zone");
    order[rescued++] = seat;
}
public void Finish(Event event, const char[] name, bool silent) {
    if (phase == Waiting || phase == Closed) return;
    bool complete = StrEqual(name, "extraction_complete");
    bool valid = phase == Pickup && (complete == (rescued > 0)) && sameParty(false);
    phase = Closed;
    int ended = GetTime();
    if (!valid || ended <= started || FileExists(output)) return;
    char temp[PLATFORM_MAX_PATH];
    Format(temp, sizeof(temp), "%s.tmp", output);
    if (FileExists(temp)) return;
    File file = OpenFile(temp, "w");
    if (file == null) SetFailState("Cannot write private rescue result");
    bool ok = file.WriteLine("{\"source\":\"nmrih\",\"build\":\"1.1.5.0\",\"map\":\"%s\",", mission);
    ok = ok && file.WriteLine("\"attempt\":\"%s\",\"match\":\"%s\",\"started\":%d000,\"ended\":%d000,", attempt, attempt, started, ended);
    ok = ok && file.WriteLine("\"connections\":[");
    for (int i = 0; i < count; i++)
        ok = ok && file.WriteLine("%s{\"player_id\":%d,\"account\":\"%s\"}", i ? "," : "", slots[i], accounts[i]);
    ok = ok && file.WriteLine("],\"events\":[{\"name\":\"nmrih_round_begin\"},{\"name\":\"extraction_begin\"},");
    for (int i = 0; i < rescued; i++) {
        int seat = order[i];
        ok = ok && file.WriteLine("{\"name\":\"player_extracted\",\"player_id\":%d,\"from_zone\":%s},", slots[seat], fromZone[seat] ? "true" : "false");
    }
    ok = ok && file.WriteLine("{\"name\":\"%s\"}]}", complete ? "extraction_complete" : "extraction_expire") && file.Flush();
    delete file;
    if (!ok || FileExists(output) || !RenameFile(output, temp)) SetFailState("Could not finalize rescue result");
}
