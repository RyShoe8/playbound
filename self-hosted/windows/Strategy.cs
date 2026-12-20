using System.Diagnostics;
using System.IO.Compression;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text.Json;

// Only the installer writes under game/. Neither a pipe request nor a remote
// job can specify an executable, download, path, port or command line.
sealed record Strategy(string slug, string mod, int port, string sha256) {
    internal static readonly Strategy[] All = Load();
    static Strategy[] Load() {
        using var input = typeof(Strategy).Assembly.GetManifestResourceStream("windowsStrategy.json")!;
        return JsonSerializer.Deserialize<Strategy[]>(input)!;
    }
    internal string Folder(string root) => Path.Combine(root, "game", "strategy-" + mod);
    internal string Desired(string home) => Path.Combine(home, mod + ".running");
    internal bool Installed(string root) =>
        File.Exists(Path.Combine(Folder(root),"OpenRA.Server.exe")) &&
        File.Exists(Path.Combine(Folder(root),"mods",mod,"mod.yaml")) &&
        File.Exists(Path.Combine(Folder(root),".verified")) &&
        File.ReadAllText(Path.Combine(Folder(root),".verified")) == sha256;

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
        internal void Stage(string root) {
            foreach(var p in All) {
                var dest = p.Folder(root);
                var temp = dest+".staging";
                var previous = dest+".previous";
                if (!Directory.Exists(dest) && Directory.Exists(previous)) Directory.Move(previous,dest);
                Clear(temp);
                using var zip = File.OpenRead(Path.Combine(AppContext.BaseDirectory,"game",p.mod+".zip"));
                if (Convert.ToHexString(SHA256.HashData(zip)) != p.sha256)
                    throw new InvalidDataException("Wrong strategy package: "+p.mod);
                zip.Position=0;
                try {
                    ZipFile.ExtractToDirectory(zip,temp);
                    if (!File.Exists(Path.Combine(temp,"OpenRA.Server.exe")) ||
                        !File.Exists(Path.Combine(temp,"mods",p.mod,"mod.yaml")))
                        throw new InvalidDataException("Server files missing: "+p.mod);
                    File.WriteAllText(Path.Combine(temp,".verified"),p.sha256);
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

sealed class StrategyRoom(Strategy profile,string home,bool test) {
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
        int size=0;
        if(GetExtendedTcpTable(null,ref size,false,2,3,0)!=122 || size<4 || size>16777216)return false;
        var table=new byte[size];
        if(GetExtendedTcpTable(table,ref size,false,2,3,0)!=0)return false;
        for(int row=0;row<BitConverter.ToUInt32(table) && row<(size-4)/24;row++){
            int offset=4+row*24;
            if(BitConverter.ToInt32(table,offset+20)==server.Id &&
                table[offset+8]*256+table[offset+9]==Port)return true;
        }
        return false;
    }
    void Launch() {
        if(server is {HasExited:false})return;
        server?.Dispose();
        server=null;
        var dir=profile.Folder(AppContext.BaseDirectory);
        var state=Path.Combine(home,"strategy",profile.mod);
        Directory.CreateDirectory(state);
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
            server.Kill(true);
            await server.WaitForExitAsync();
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
    internal async Task<object> Apply(string? action){
        switch(action){
            case "start": case "restart":
                if(action=="restart")await Stop();
                attempts.Clear();
                File.WriteAllText(Desired,profile.mod);
                try { Launch(); } catch { File.Delete(Desired); throw; }
                break;
            case "stop":
                File.Delete(Desired);
                await Stop();
                break;
            case "status": Recover();break;
            default:throw new InvalidDataException("Choose maps and teams in the game lobby.");
        }
        var state=Listening()?"online":!File.Exists(Desired)?"stopped":
            server is {HasExited:false} && DateTime.UtcNow-started<TimeSpan.FromMinutes(2)?"starting":"failed";
        return new {native=true,ip="127.0.0.1",port=Port,rooms=new[]{new{port=Port,state}}};
    }
}
