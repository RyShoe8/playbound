using System.Diagnostics;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Text.Json;
using System.Runtime.InteropServices;

// The installer stages one private JRE shared by two independently managed rooms.
// Commands never supply a path, Java option or console command.
sealed record JavaBundle(JavaBundle.Runtime runtime, JavaBundle.Game[] games) {
    internal sealed record Runtime(string folder,string sha256);
    internal sealed record Game(string slug,int port,string sha256);
    static JavaBundle Load(){
        using var input=typeof(JavaBundle).Assembly.GetManifestResourceStream("windowsJava.json")!;
        return JsonSerializer.Deserialize<JavaBundle>(input)!;
    }
    static readonly JavaBundle Bundle=Load();
    internal static IEnumerable<Strategy> Profiles => Bundle.games.Select(g=>new Strategy(g.slug,g.slug,g.port,g.sha256));
    internal static string Java(string folder) => Path.Combine(folder,Bundle.runtime.folder,"bin","java.exe");
    internal static bool Installed(string dir,Strategy game) =>
        File.Exists(Java(dir)) && File.Exists(Path.Combine(dir,game.slug+".jar")) &&
        File.Exists(Path.Combine(dir,game.slug+".verified")) &&
        File.ReadAllText(Path.Combine(dir,game.slug+".verified"))==Bundle.runtime.sha256+game.sha256;
    static FileStream Checked(string name,string digest){
        var stream=File.OpenRead(Path.Combine(AppContext.BaseDirectory,"game",name));
        try {
            if(!Convert.ToHexString(SHA256.HashData(stream)).Equals(digest,StringComparison.OrdinalIgnoreCase))
                throw new InvalidDataException("Package verification failed for "+name);
            stream.Position=0;
            return stream;
        } catch { stream.Dispose();throw; }
    }
    internal static void Stage(string root,List<string> changed,Action<string> clear){
        var dest=Profiles.First().Folder(root);
        var temp=dest+".staging";
        var previous=dest+".previous";
        if(!Directory.Exists(dest) && Directory.Exists(previous))Directory.Move(previous,dest);
        clear(temp);
        try {
            using var zip=Checked("jre.zip",Bundle.runtime.sha256);
            ZipFile.ExtractToDirectory(zip,temp);
            if(!File.Exists(Java(temp)))throw new InvalidDataException("Missing private Java runtime.");
            foreach(var g in Bundle.games){
                using var jar=Checked(g.slug+".jar",g.sha256);
                using var output=File.Create(Path.Combine(temp,g.slug+".jar"));
                jar.CopyTo(output);
                File.WriteAllText(Path.Combine(temp,g.slug+".verified"),Bundle.runtime.sha256+g.sha256);
            }
            clear(previous);
            if(Directory.Exists(dest))Directory.Move(dest,previous);
            changed.Add(dest);
            Directory.Move(temp,dest);
        } finally { clear(temp); }
    }
}

sealed partial class StrategyRoom {
    [DllImport("iphlpapi.dll")]
    static extern uint GetExtendedUdpTable(byte[]? table,ref int size,bool ordered,int family,int type,uint reserved);
    static bool UdpBound(int pid,int port){
        int size=0;
        if(GetExtendedUdpTable(null,ref size,false,2,1,0)!=122 || size<4 || size>16777216)return false;
        var table=new byte[size];
        if(GetExtendedUdpTable(table,ref size,false,2,1,0)!=0)return false;
        for(int i=0;i<BitConverter.ToUInt32(table) && i<(size-4)/12;i++){
            int offset=4+12*i;
            if(BitConverter.ToInt32(table,offset+8)==pid && table[offset+4]*256+table[offset+5]==port)return true;
        }
        return false;
    }
    string World => Path.Combine(home,"strategy",profile.mod);
    string Current => profile.mod=="freeciv" ? Path.Combine(World,"current.sav.zst") :
        profile.mod=="openttd" ? Path.Combine(World,"save","current.sav") :
        profile.mod=="terraria" ? Path.Combine(Planet,"current.wld") : profile.Station ? Path.Combine(Planet,"preferences.db") : profile.Veloren ? Path.Combine(Planet,"server","saves","db.sqlite") : profile.Morrowind ? Path.Combine(Planet,"data","world","world.json") : profile.Blocks ? Path.Combine(Planet,"map.sqlite") :
        profile.Park ? Path.Combine(World,"save","current.park") :
        profile.Rim ? Path.Combine(Planet,"Assets","Market.json") : Path.Combine(World,"config","saves","current.msav");
    string Snapshot => profile.mod is "freeciv" or "openttd" ? Path.Combine(World,"backup.sav") : profile.maps!=null ? Path.Combine(World,"match.backup") : profile.SettingsOnly ? Path.Combine(World,"players.backup") : profile.mod=="terraria" || profile.Rim || profile.Blocks || profile.Morrowind || profile.Veloren || profile.Station ? Path.Combine(World,"planet.zip") :
        Path.Combine(World,profile.Park ? "backup.park" : "backup.msav");
    string Settings => Path.Combine(World,"players");
    bool ValidLimit(int? n) => profile.Reborn ? n is >=2 and <=24 : profile.mod is "0ad" or "bombsquad" || profile.Kart || profile.Warzone ? n is >=2 and <=8 : profile.mod is "freeciv" or "hypersomnia" or "bzflag" or "xonotic" || profile.Unvanquished || profile.Eclipse || profile.Spades || profile.Cube || profile.Racing ? n is >=2 and <=16 : n is >=1 and <=16;
    int Limit => profile.OwnerGame ? profile.mod switch { "rx" or "firestorm" or "ase" or "asa" or "hx" or "seven" or "swarm" or "core" or "necesse" or "nmrih" or "pz" or "enshrouded" or "sat" or "pal" => 8, "rust"=>12, "dst"=>6, "valheim" or "arma3" => 10, _=>16 } : profile.maps!=null ? Match().players : profile.Configurable && File.Exists(Settings) && int.TryParse(File.ReadAllText(Settings),out int n) && ValidLimit(n) ? n : 6;
    void ManageWorld(string action,int? limit){
        if(!profile.Configurable || (!(profile.Kart && action=="backup") && (File.Exists(Desired) || server is { HasExited:false })))
            throw new InvalidDataException("Stop the server before editing the world.");
        Directory.CreateDirectory(World);
        if(profile.maps!=null){
            if(action=="configure") SaveMatch(MatchMap!,limit??0);
            else if(action=="backup") SaveMatch(MatchMap!,Limit,true);
            else {
                var saved=Match(true);
                SaveMatch(saved.map,saved.players);
            }
            return;
        }
        if(action=="configure"){
            if(!ValidLimit(limit))throw new InvalidDataException("Invalid player count.");
            File.WriteAllText(Settings+".tmp",limit!.Value.ToString());
            File.Move(Settings+".tmp",Settings,true);
            return;
        }
        if(profile.SettingsOnly){
            var path=action=="backup"?Snapshot:Settings;
            int clients=action=="backup"?Limit:int.Parse(File.ReadAllText(Snapshot));
            if(!ValidLimit(clients))throw new InvalidDataException("Invalid settings snapshot.");
            File.WriteAllText(path+".tmp",clients.ToString());
            File.Move(path+".tmp",path,true);
            return;
        }
        if(profile.mod=="terraria" || profile.Rim || profile.Blocks || profile.Morrowind || profile.Veloren || profile.Station){ PlanetSnapshot(action); return; }
        var (source,target)=action=="backup"?(Current,Snapshot):(Snapshot,Current);
        if(!File.Exists(source) || new FileInfo(source).Length==0)throw new IOException("No saved world.");
        Directory.CreateDirectory(Path.GetDirectoryName(target)!);
        File.Copy(source,target+".tmp",true);
        if(action=="restore" && File.Exists(target))File.Replace(target+".tmp",target,target+".previous");
        else File.Move(target+".tmp",target,true);
    }
    TaskCompletionSource? saving;
    async Task SaveWorld(){
        var pending=Path.Combine(World,"config","saves","pending.msav");
        Directory.CreateDirectory(Path.GetDirectoryName(pending)!);
        File.Delete(pending);
        var signal=new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        Volatile.Write(ref saving,signal);
        try {
            File.WriteAllText(Path.Combine(World,"config","saves","shutdown.flag"),"save");
            if(await Task.WhenAny(signal.Task,Task.Delay(12000))!=signal.Task ||
               !File.Exists(pending) || new FileInfo(pending).Length==0)
                throw new IOException("World save incomplete. Previous save preserved.");
            File.Move(pending,Current,true);
        } finally { Volatile.Write(ref saving,null); }
    }
    void InstallSaveHook(){
        var saves=Directory.CreateDirectory(Path.Combine(World,"config","saves"));
        File.Delete(Path.Combine(saves.FullName,"shutdown.flag"));
        var mod=Path.Combine(World,"config","mods","playbound");
        Directory.CreateDirectory(Path.Combine(mod,"scripts"));
        File.WriteAllText(Path.Combine(mod,"mod.json"),"""{"name":"playbound","version":"1.0","minGameVersion":"160","hidden":true}""");
        // A service may have no console. Keep the save request local to the world.
        File.WriteAllText(Path.Combine(mod,"scripts","main.js"),"""
            Timer.schedule(run(function(){
              var signal = Vars.saveDirectory.child("shutdown.flag");
              if(signal.exists() && Vars.state.isGame()){
                signal.delete();
                SaveIO.save(Vars.saveDirectory.child("pending.msav"));
                print("PlayBound saved pending.msav");
              }
            }), 1, 1);
            """);
    }
    void LaunchJava(string dir,string state){
        var mind=profile.mod=="mindustry";
        var info=new ProcessStartInfo(JavaBundle.Java(dir)){
            WorkingDirectory=state,UseShellExecute=false,CreateNoWindow=true,
            RedirectStandardInput=true,RedirectStandardOutput=true,RedirectStandardError=true
        };
        foreach(var key in new[]{"JAVA_TOOL_OPTIONS","_JAVA_OPTIONS","JDK_JAVA_OPTIONS","CLASSPATH"})info.Environment.Remove(key);
        foreach(var arg in new[]{"-Djava.net.preferIPv4Stack=true", "-Djava.awt.headless=true",
            mind?"-Xmx1g":"-Xmx256m","-jar",Path.Combine(dir,profile.mod+".jar")})info.ArgumentList.Add(arg);
        if(mind){
            InstallSaveHook();
            var command=File.Exists(Current)?"load current":"host";
            info.ArgumentList.Add($"config port {Port},playerlimit {Limit},config name PlayBound-{Port},{command}");
        } else {
            info.ArgumentList.Add(Port.ToString());
            info.ArgumentList.Add(Port.ToString());
        }
        server=Process.Start(info)??throw new IOException("Java server startup failed.");
        started=DateTime.UtcNow;
        if(mind)server.OutputDataReceived+=(_,e)=>{
            if(e.Data?.Contains("PlayBound saved pending.msav")==true)
                Volatile.Read(ref saving)?.TrySetResult();
        };
        server.BeginOutputReadLine();
        server.BeginErrorReadLine();
    }
}
