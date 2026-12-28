// One private, stock GoldenEye: Source Team Deathmatch map per attempt.
// The order is in the private server's SourceMod data directory, never in chat.
#pragma semicolon 1
#pragma newdecls required
#include <sourcemod>

public Plugin myinfo = {
    name = "PlayBound GoldenEye team map recorder",
    author = "PlayBound",
    description = "Records complete, consecutive team rounds for private review",
    version = "1.0.0"
};

enum Phase { Waiting, Playing, Between, Closed }
Phase phase = Waiting;
char attempt[33], arena[64], output[PLATFORM_MAX_PATH], accounts[32][18];
int count, started, serials[32], sides[32], roundCount, victors[64], scores[64], lengths[64];

bool field(File file, char[] value, int size, bool numeric=false) {
    char line[128];
    if (!file.ReadLine(line, sizeof(line))) return false;
    TrimString(line);
    if (!line[0] || strlen(line)>=size) return false;
    for (int i=0;line[i];i++) {
        if (IsCharNumeric(line[i])) continue;
        if (numeric || (!IsCharAlpha(line[i]) && line[i]!='_')) return false;
    }
    strcopy(value,size,line);
    return true;
}

bool validOrder(File file) {
    if (!field(file,attempt,sizeof(attempt)) || strlen(attempt)!=32) return false;
    for (int i=0;i<32;i++)
        if (!IsCharNumeric(attempt[i]) && !(attempt[i]>='a' && attempt[i]<='f')) return false;
    if (!field(file,arena,sizeof(arena)) || StrContains(arena,"ge_")!=0) return false;
    char number[3];
    if (!field(file,number,sizeof(number),true)) return false;
    count=StringToInt(number);
    if (count<2 || count>32) return false;
    int balance;
    for (int i=0;i<count;i++) {
        if (!field(file,accounts[i],sizeof(accounts[]),true) || strlen(accounts[i])!=17
            || StrContains(accounts[i],"7656")!=0 || !field(file,number,sizeof(number),true)) return false;
        for (int j=0;j<i;j++) if (StrEqual(accounts[i],accounts[j])) return false;
        sides[i]=StringToInt(number);
        if (sides[i]!=2 && sides[i]!=3) return false;
        balance+=sides[i]==2 ? 1 : -1;
    }
    return balance==0;
}

bool stockBuild() {
    char name[64];
    GetGameFolderName(name,sizeof(name));
    if (!StrEqual(name,"gesource")) return false;
    KeyValues info=new KeyValues("ges_version");
    bool valid=info.ImportFromFile("version.txt");
    info.GetString("text",name,sizeof(name));
    valid=valid && StrEqual(name,"5.0.6") && info.GetNum("server")==6;
    delete info;
    return valid;
}
public void OnPluginStart() {
    if (!stockBuild()) SetFailState("Expected GE:S 5.0.6");
    char path[PLATFORM_MAX_PATH];
    BuildPath(Path_SM,path,sizeof(path),"data/pb_ge_order.txt");
    File file=OpenFile(path,"r");
    if (file==null || !validOrder(file)) SetFailState("Invalid private GE:S order");
    delete file;
    BuildPath(Path_SM,output,sizeof(output),"data/pb_ge_%s.json",attempt);
    if (FileExists(output)) SetFailState("Attempt already recorded");
    HookEvent("round_start",Start);
    HookEvent("round_end",Finish);
    HookEvent("player_team",TeamChange);
}

bool sameSeats(bool bind) {
    char map[PLATFORM_MAX_PATH], steam[32];
    GetCurrentMap(map,sizeof(map));
    if (!StrEqual(map,arena)) return false;
    bool present[32];
    int total;
    for (int client=1;client<=MaxClients;client++) {
        if (!IsClientConnected(client)) continue;
        if (!IsClientInGame(client) || IsFakeClient(client)
            || !GetClientAuthId(client,AuthId_SteamID64,steam,sizeof(steam),true)) return false;
        int seat=-1;
        for (int i=0;i<count;i++) if (StrEqual(accounts[i],steam)) seat=i;
        if (seat<0 || present[seat] || GetClientTeam(client)!=sides[seat]) return false;
        if (bind) serials[seat]=GetClientSerial(client);
        if (serials[seat]!=GetClientSerial(client)) return false;
        present[seat]=true;
        total++;
    }
    return total==count;
}

void invalidate() {
    if (phase!=Waiting) phase=Closed;
}
public void OnMapEnd() { invalidate(); }
public void OnClientConnected(int client) { invalidate(); }
public void OnClientDisconnect(int client) { invalidate(); }
public void TeamChange(Event event,const char[] name,bool silent) {
    if (event.GetInt("oldteam")!=event.GetInt("team")) invalidate();
}

public void Start(Event event,const char[] name,bool silent) {
    if (phase==Closed) return;
    char mode[64];
    event.GetString("gameplay",mode,sizeof(mode));
    if (phase==Playing || roundCount>=64 || !event.GetBool("teamplay") || !StrEqual(mode,"DeathMatch",false)
        || event.GetInt("roundcount")!=roundCount+1 || !sameSeats(phase==Waiting)) {
        invalidate();
        return;
    }
    if (phase==Waiting) started=GetTime();
    phase=Playing;
}

public void Finish(Event event,const char[] name,bool silent) {
    if (phase==Waiting || phase==Closed) return;
    int team=event.GetInt("teamid"), duration=event.GetInt("roundlength");
    if (phase!=Playing || event.GetInt("roundcount")!=roundCount+1 || !event.GetBool("showreport")
        || (team!=2 && team!=3) || duration<1 || !sameSeats(false)) {
        phase=Closed;
        return;
    }
    victors[roundCount]=team;
    lengths[roundCount]=duration;
    scores[roundCount++]=event.GetInt("winnerscore");
    if (!event.GetBool("isfinal")) {
        phase=Between;
        return;
    }
    phase=Closed;
    int ended=GetTime();
    if (ended<=started || FileExists(output)) return;
    char temp[PLATFORM_MAX_PATH];
    Format(temp,sizeof(temp),"%s.tmp",output);
    if (FileExists(temp)) return;
    File out=OpenFile(temp,"w");
    if (out==null) SetFailState("Cannot write GE:S result");
    bool ok=out.WriteLine("{\"source\":\"ges-team\",\"build\":\"5.0.6\",\"map\":\"%s\",\"attempt\":\"%s\",",arena,attempt);
    ok=ok && out.WriteLine("\"started\":%d000,\"ended\":%d000,\"seats\":[",started,ended);
    for (int i=0;i<count;i++)
        ok=ok && out.WriteLine("%s{\"account\":\"%s\",\"side\":\"%d\"}",i ? "," : "",accounts[i],sides[i]);
    ok=ok && out.WriteLine("],\"rounds\":[");
    for (int i=0;i<roundCount;i++)
        ok=ok && out.WriteLine("%s{\"number\":%d,\"team\":\"%d\",\"score\":%d,\"seconds\":%d,\"final\":%s}",
            i ? "," : "",i+1,victors[i],scores[i],lengths[i],i==roundCount-1 ? "true" : "false");
    ok=ok && out.WriteLine("]}") && out.Flush();
    delete out;
    if (!ok || FileExists(output) || !RenameFile(output,temp)) SetFailState("Could not finalize GE:S report");
}
