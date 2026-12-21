using System.Diagnostics;
using System.IO.Compression;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text.Json;

// Only the installer writes under game/. Neither a pipe request nor a remote
// job can specify an executable, download, path, port or command line.
sealed record GameContent(string sha256,string folder);
sealed partial record Strategy(string slug, string mod, int port, string sha256, string? exe=null, GameContent? content=null, string[]? maps=null, Wheel[]? wheels=null, Extractor? extractor=null, GameContent? dotnet=null, bool candidate=false, bool lobby=false) {
    internal static readonly Strategy[] OpenRA = Load();
    internal static readonly Strategy[] Native = LoadNative();
    internal static readonly Strategy[] All = [..OpenRA, ..JavaBundle.Profiles, ..Native];
    internal bool Rim => mod=="rimworld-together";
    internal bool Station => dotnet!=null;
    internal bool Veloren => mod=="veloren";
    internal bool Cube => mod=="assaultcube";
    internal bool Racing => mod=="srb2kart";
    internal bool SettingsOnly => Kart || Cube || mod=="bzflag";
    internal string Package => mod+(extractor!=null?".archive":".zip");
    internal bool Spades => wheels!=null;
    internal bool Blocks => mod=="luanti";
    internal bool Park => mod=="openrct2";
    internal bool Kart => mod=="supertuxkart";
    internal bool Configurable => (exe!=null && !lobby) || mod=="mindustry";
    internal bool Morrowind => mod=="morrowind";
    internal bool Eclipse => mod=="red-eclipse";
    internal bool Warzone => mod=="warzone-2100";
    internal bool Unvanquished => mod=="unvanquished";
    internal bool Persistent => Configurable && !SettingsOnly && maps==null;
    internal string Revision => (candidate?typeof(Strategy).Assembly.ManifestModule.ModuleVersionId.ToString():"")+sha256+(dotnet?.sha256??"")+(extractor?.sha256??"")+(content?.sha256??"")+string.Concat((wheels??[]).Select(w=>w.sha256));
    static Strategy[] LoadNative(){
        using var input=typeof(Strategy).Assembly.GetManifestResourceStream("windowsNative.json")!;
        return JsonSerializer.Deserialize<Strategy[]>(input)!;
    }
    internal bool Java => mod is "mindustry" or "ysoccer";
    static Strategy[] Load() {
        using var input = typeof(Strategy).Assembly.GetManifestResourceStream("windowsStrategy.json")!;
        return JsonSerializer.Deserialize<Strategy[]>(input)!;
    }
    internal string Folder(string root) => Path.Combine(root, "game", Java ? "java-servers" : "strategy-" + mod);
    internal string Desired(string home) => Path.Combine(home, mod + ".running");
    internal bool Installed(string root) => Java ? JavaBundle.Installed(Folder(root),this) :
        Present(Folder(root)) &&
        File.Exists(Path.Combine(Folder(root),".verified")) &&
        File.ReadAllText(Path.Combine(Folder(root),".verified")) == Revision;

    internal bool Present(string dir) => exe!=null ?
        File.Exists(Path.Combine(dir,exe)) &&
        (!candidate || CandidatePayload(dir)) &&
        (!Station || HasStation(dir)) &&
        (!Veloren || File.Exists(Path.Combine(dir,"assets","world","features.ron"))) &&
        (!Racing || HasRace(dir)) &&
        (!Cube || HasCube(dir)) &&
        (!Spades || HasSpades(dir)) &&
        (!Eclipse || maps!.All(map=>File.Exists(Path.Combine(EclipseRoot(dir),"data","maps",map+".mpz")))) &&
        (!Morrowind || File.Exists(Path.Combine(dir,"server","scripts","serverCore.lua"))) &&
        (!Unvanquished || HasDaemonData(dir)) &&
        (!Warzone || (File.Exists(Path.Combine(dir,"data","mp.wz")) && File.Exists(Path.Combine(dir,"data","base.wz")))) && (!Park || File.Exists(Path.Combine(dir,"start.park"))) &&
        (!Blocks || File.Exists(Path.Combine(dir,BlocksFolder,"games","minetest_game","game.conf"))) :
        File.Exists(Path.Combine(dir,"OpenRA.Server.exe")) && File.Exists(Path.Combine(dir,"mods",mod,"mod.yaml"));

    internal static bool Active(string home) => All.Any(p => File.Exists(p.Desired(home)));
    static void Clear(string path) {
        if (!Directory.Exists(path)) return;
        if ((File.GetAttributes(path) & FileAttributes.ReparsePoint)!=0)
            throw new IOException("Unexpected strategy directory.");
        Directory.Delete(path,true);
    }
    internal static void Remove(string root) {
        foreach(var profile in All) {
            var dest=profile.Folder(root);
            Clear(dest); Clear(dest+".previous"); Clear(dest+".staging");
        }
    }

    // Keep a rollback directory until service verification. A failed archive
    // check never displaces an installed version.
    internal sealed class Install : IDisposable {
        readonly List<string> changed = new();
        bool committed;
        internal void Stage(string root, bool includeJava=true, bool fixture=false, Strategy? trial=null) {
            if(includeJava && trial==null) JavaBundle.Stage(root,changed,Clear);
            foreach(var p in OpenRA.Concat(Native)) {
                if(trial!=null ? p!=trial : p.candidate && !p.Qualified(AppContext.BaseDirectory))continue;
                if(fixture && p.exe!=null && !File.Exists(Path.Combine(AppContext.BaseDirectory,"game",p.Package)))continue;
                var dest = p.Folder(root);
                var temp = dest+".staging";
                var previous = dest+".previous";
                if (!Directory.Exists(dest) && Directory.Exists(previous)) Directory.Move(previous,dest);
                Clear(temp);
                using var zip = File.OpenRead(Path.Combine(AppContext.BaseDirectory,"game",p.Package));
                if (Convert.ToHexString(SHA256.HashData(zip)) != p.sha256)
                    throw new InvalidDataException("Wrong strategy package: "+p.mod);
                zip.Position=0;
                try {
                    if(p.extractor!=null)p.StageDistribution(zip,temp);
                    else ZipFile.ExtractToDirectory(zip,temp);
                    if(p.Station)p.StageStation(temp);
                    if(p.Veloren)File.Delete(Path.Combine(temp,"veloren-voxygen.exe"));
                    if(p.Spades)p.StageSpades(temp);
                    if(p.Blocks)p.StageBlocks(temp);
                    if(p.Park)StagePark(temp);
                    if(p.Unvanquished)p.StageDaemon(temp);
                    if (!p.Present(temp))
                        throw new InvalidDataException("Server files missing: "+p.mod);
                    File.WriteAllText(Path.Combine(temp,".verified"),p.Revision);
                    Clear(previous);
                    if (Directory.Exists(dest)) Directory.Move(dest,previous);
                    changed.Add(dest);
                    Directory.Move(temp,dest);
                } finally { Clear(temp); }
            }
        }
        internal void Commit() {
            committed=true;
            foreach(var dest in changed) {
                try { Clear(dest+".previous"); } catch (IOException) { /* retry during maintenance */ }
            }
        }
        public void Dispose() {
            if (committed) return;
            foreach(var dest in changed.AsEnumerable().Reverse()) {
                Clear(dest);
                if (Directory.Exists(dest+".previous")) Directory.Move(dest+".previous",dest);
            }
            changed.Clear();
        }
    }
}

sealed partial class StrategyRoom(Strategy profile,string home,bool test,string? trialRoot=null) {
    Process? server;
    DateTime started;
    readonly Queue<long> attempts = new();
    string Desired => profile.Desired(home);
    int Port => profile.port+(test?20000:0);

    [DllImport("iphlpapi.dll")]
    static extern uint GetExtendedTcpTable(byte[]? table,ref int size,bool ordered,int family,int type,uint reserved);
    // TCP_TABLE_OWNER_PID_LISTENER. Check the PID as well as the assigned TCP port.
    bool Listening() {
        if (server is not { HasExited:false }) return false;
        if(profile.mod is "xonotic" or "0ad" or "flightgear")return UdpBound(server.Id,Port);
        if(profile.mod=="bzflag" && !UdpBound(server.Id,Port))return false;
        if(profile.mod=="terraria" && !File.Exists(Current))return false;
        if(profile.Racing)return UdpBound(server.Id,Port) && RaceLoaded();
        if(profile.Station)return File.Exists(Current) && UdpBound(server.Id,Port);
        if(profile.Veloren && !File.Exists(Current))return false;
        if(profile.Spades)return spadesReady==server && UdpBound(server.Id,Port);
        if(profile.Eclipse || profile.Cube)return UdpBound(server.Id,Port) && UdpBound(server.Id,Port+1);
        if(profile.Morrowind)return UdpBound(server.Id,Port) && File.Exists(Current);
        if(profile.Blocks || profile.Kart || profile.Unvanquished)return UdpBound(server.Id,Port);
        return OwnsListener(server.Id,Port,2) || OwnsListener(server.Id,Port,23);
    }
    // A dual-stack server appears only in the IPv6 table, even for IPv4 joins.
    static bool OwnsListener(int pid,int port,int family) {
        int size=0;
        if(GetExtendedTcpTable(null,ref size,false,family,3,0)!=122 || size<4 || size>16777216)return false;
        var table=new byte[size];
        return GetExtendedTcpTable(table,ref size,false,family,3,0)==0 &&
            ContainsListener(table,family,pid,port);
    }
    internal static bool ContainsListener(byte[] table,int family,int pid,int port) {
        if(table.Length<4 || family is not (2 or 23))return false;
        int stride=family==2?24:56;
        int portOffset=family==2?8:20;
        uint count=BitConverter.ToUInt32(table);
        if(count>(table.Length-4)/stride)return false;
        for(int row=0;row<count;row++){
            int offset=4+row*stride;
            if(BitConverter.ToInt32(table,offset+stride-4)==pid &&
                table[offset+portOffset]*256+table[offset+portOffset+1]==port)return true;
        }
        return false;
    }
    void Launch() {
        if(server is {HasExited:false})return;
        server?.Dispose();
        server=null;
        var dir=profile.Folder(trialRoot??AppContext.BaseDirectory);
        var state=Path.Combine(home,"strategy",profile.mod);
        Directory.CreateDirectory(state);
        if(profile.candidate){LaunchCandidate(dir);return;}
        if(profile.Station){LaunchStation(dir);return;}
        if(profile.Veloren){LaunchVeloren(dir);return;}
        if(profile.Racing){LaunchRace(dir);return;}
        if(profile.Cube){LaunchCube(dir);return;}
        if(profile.Spades){LaunchSpades(dir);return;}
        if(profile.Morrowind){LaunchTes(dir);return;}
        if(profile.Eclipse){LaunchEclipse(dir);return;}
        if(profile.Unvanquished){LaunchDaemon(dir);return;}
        if(profile.Warzone){LaunchWarzone(dir);return;}
        if(profile.Kart){LaunchKart(dir);return;}
        if(profile.Blocks || profile.Park){LaunchBuilder(dir);return;}
        if(profile.Rim) { LaunchPlanet(dir); return; }
        if(profile.Java) { LaunchJava(dir,state); return; }
        var info=new ProcessStartInfo(Path.Combine(dir,"OpenRA.Server.exe")){
            WorkingDirectory=dir,UseShellExecute=false,CreateNoWindow=true,
            RedirectStandardOutput=true,RedirectStandardError=true
        };
        foreach(var arg in new[]{"Game.Mod="+profile.mod,"Engine.SupportDir="+state,
            "Server.Name=PlayBound "+Port,"Server.ListenPort="+Port,
            "Server.AdvertiseOnline=False","Server.DiscoverNatDevices=False",
            "Server.EnableSingleplayer=True","Server.OrderLatency=5"}) info.ArgumentList.Add(arg);
        if(test)info.ArgumentList.Add("Server.Password="+Convert.ToHexString(RandomNumberGenerator.GetBytes(18)));
        server=Process.Start(info)??throw new IOException("Could not start strategy server.");
        started=DateTime.UtcNow;
        server.BeginOutputReadLine();
        server.BeginErrorReadLine();
    }
    internal async Task Stop() {
        if(server is {HasExited:false}){
            if(profile.Blocks || profile.Morrowind)await StopBlocks();
            if(profile.Park && Listening())await SavePark();
            if(profile.mod=="terraria" || profile.Rim || profile.Veloren || profile.Station)await StopPlanet();
            if(profile.mod=="mindustry" && Listening()) await SaveWorld();
            if(!server.HasExited)server.Kill(true);
            // A child can inherit a console handle. Wait for the game process
            // with a deadline, independently of EOF on redirected output.
            if(!server.WaitForExit(4500))throw new IOException("Server did not stop in time.");
        }
        server?.Dispose();
        server=null;
    }
    internal void Recover(){
        if(!File.Exists(Desired) || server is {HasExited:false})return;
        long now=Environment.TickCount64;
        while(attempts.TryPeek(out long first) && now-first>=120000)attempts.Dequeue();
        if(attempts.Count>=3 || attempts.Count>0 && now-attempts.Last()<5000)return;
        attempts.Enqueue(now);
        try{Launch();}catch(Exception ex) when(ex is IOException or System.ComponentModel.Win32Exception){}
    }
    internal async Task<object> Apply(string? action, int? limit=null,string? map=null){
        if(map!=null && (profile.maps?.Contains(map)!=true || action is not ("start" or "restart" or "map")))
            throw new InvalidDataException("Unsupported map.");
        if(action=="map"){
            if(map==null || !Listening() || ((profile.Unvanquished || profile.Eclipse) && await MatchInfo()==null))throw new InvalidDataException("Start the room first.");
            action="restart";
        }
        if(action is "configure" or "backup" or "restore") ManageWorld(action,limit);
        switch(action){
            case "start": case "restart":
                if(action=="restart")await Stop();
                if(map!=null && server is not {HasExited:false})SaveMatch(map,Limit);
                attempts.Clear();
                File.WriteAllText(Desired,profile.mod);
                try { Launch(); } catch { File.Delete(Desired); throw; }
                break;
            case "stop":
                await Stop();
                File.Delete(Desired);
                break;
            case "configure": case "backup": case "restore":break;
            case "status": Recover();break;
            default:throw new InvalidDataException("Choose maps and teams in the game lobby.");
        }
        var online=Listening();
        bool query=profile.Unvanquished || profile.Eclipse;
        var population=online && query ? await MatchInfo() : null;
        if(query && population==null) online=false;
        int? players=population?.players;
        if(online && profile.Station){
            players=await StationPlayers();
            online=players.HasValue;
        }
        var state=online?"online":!File.Exists(Desired)?"stopped":
            server is {HasExited:false} && DateTime.UtcNow-started<TimeSpan.FromMinutes(2)?"starting":"failed";
        return new {savedMap=MatchMap,limit=Limit,backup=profile.Configurable && File.Exists(Snapshot),worldReady=profile.Persistent && File.Exists(Current),native=true,ip="127.0.0.1",port=Port,rooms=new[]{new{port=Port,state,map=MatchMap,players,bots=population?.bots}}};
    }
}
