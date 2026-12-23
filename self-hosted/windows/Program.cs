using System.Diagnostics;
using System.IO.Pipes;
using System.Net;
using System.Net.Sockets;
using System.Security.AccessControl;
using System.Security.Cryptography;
using System.Security.Principal;
using System.ServiceProcess;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

if (args is ["--describe-forge"]) {
    Console.WriteLine(JsonSerializer.Serialize(new {
        upgradeForge=true,
        ownerProfiles=Strategy.Owned.Select(p=>p.slug).ToArray(),
        manifests=new[]{"windowsStrategy.json","windowsJava.json","windowsNative.json"}.ToDictionary(name=>name,name=>{
            using var reader=new StreamReader(typeof(Strategy).Assembly.GetManifestResourceStream(name)!);
            var content=reader.ReadToEnd().Replace("\r\n","\n");
            return Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(content)));
        }),
        profiles=new[]{"openarena","teeworlds","teeworlds:ddnet"}.Concat(Strategy.All.Where(p=>!p.Reborn && (!p.candidate || p.bundled)).Select(p=>p.slug))
    }));
    return 0;
}
if (args is ["--prepare-game",var ownerId,var sourcePath,..] && args.Length<=5) {
    if (!Environment.UserInteractive || new WindowsPrincipal(WindowsIdentity.GetCurrent()).IsInRole(WindowsBuiltInRole.Administrator)) return 5;
    try { OwnerPackages.Prepare(ownerId,sourcePath,args.ElementAtOrDefault(3),args.ElementAtOrDefault(4)); return 0; }
    catch(Exception e) { Console.Error.WriteLine(e.Message);return 1; }
}
if (args is ["--qualify-game", var gameId]) {
    if (!Environment.UserInteractive || new WindowsPrincipal(WindowsIdentity.GetCurrent()).IsInRole(WindowsBuiltInRole.Administrator)) return 5;
    RoomJob.Bind();
    try { await StrategyRoom.Qualify(gameId); }
    catch(StrategyRoom.LowCommitException ex){
        Console.Error.WriteLine(ex.Message);
        return 12;
    }
    return 0;
}
#if DEBUG
if (args is ["--check-windows-trials"]) {
    StrategyRoom.CheckWindowsTrials();
    return 0;
}
if (args is ["--stage-strategy-fixture"]) {
    if (!Environment.UserInteractive || new WindowsPrincipal(WindowsIdentity.GetCurrent()).IsInRole(WindowsBuiltInRole.Administrator)) return 5;
    using var install=new Strategy.Install();
    try { install.Stage(AppContext.BaseDirectory,includeJava:File.Exists(Path.Combine(AppContext.BaseDirectory,"game","jre.zip")),fixture:true); }
    catch (InvalidDataException e) { Console.Error.WriteLine(e.Message); return 12; }
    install.Commit();
    return 0;
}
#endif
if (args is ["--install-cloud", var deployment] && Guid.TryParseExact(deployment,"D",out var cloudId)) {
    if (!WindowsIdentity.GetCurrent().IsSystem) return 5;
    try { await Strategy.FetchCloudWheels(); }
    catch (Exception e) { Console.Error.WriteLine(e.Message); return 12; }
    return Setup.Execute("--install","S-1-5-18",cloudId);
}
if (args is ["--install" or "--install-forge" or "--remove" or "--repair" or "--upgrade-forge", var sid]) {
    try { return Setup.Execute(args[0],sid); }
    catch (Exception e) { Console.Error.WriteLine(e.Message); return 12; }
}
if (args is ["--session" or "--recovery-test"]) {
    await new Pilot(WindowsIdentity.GetCurrent().User!, false, args[0]=="--recovery-test").Run(CancellationToken.None);
} else if (args is ["--service", var owner] && !Environment.UserInteractive) {
    ServiceBase.Run(new WindowsHost(new SecurityIdentifier(owner)) { CanShutdown = true, ServiceName = "PlayBoundNativePilot" });
} else return 2;
return 0;

sealed class WindowsHost(SecurityIdentifier owner) : ServiceBase {
    readonly CancellationTokenSource cancel = new();
    Task? loop;
    protected override void OnStart(string[] args) {
        
        var cloud = owner.IsWellKnown(WellKnownSidType.LocalSystemSid)
            && Guid.TryParseExact(Environment.GetEnvironmentVariable("PLAYBOUND_CLOUD_ID"),"D",out _);
        loop = Task.Run(() => new Pilot(owner, true, cloud:cloud).Run(cancel.Token));
        _ = loop.ContinueWith(_ => Environment.Exit(1), TaskContinuationOptions.OnlyOnFaulted);
    }
    protected override void OnStop() { cancel.Cancel(); loop?.Wait(TimeSpan.FromSeconds(27)); }
    protected override void OnShutdown() => OnStop();
}

sealed class Pilot(SecurityIdentifier owner, bool service, bool test = false, bool cloud = false, bool tee = false, bool ddnet = false) {
    readonly bool forge=service && !cloud && Environment.GetEnvironmentVariable("PLAYBOUND_FORGE")=="1";
    bool NetworkGame => forge || cloud;
    Guid? linked;
    CancellationTokenSource? connector;
    void Link(Guid id,CancellationToken token) {
        connector?.Cancel();
        connector?.Dispose();
        linked=id;
        connector=CancellationTokenSource.CreateLinkedTokenSource(token);
        _=CloudConnector.RunForge(home,owner.Value,id,connector.Token);
    }
    readonly int Port = ddnet ? (test ? 18460 : 28460) : tee ? (test ? 18303 : 8303) : cloud ? 27960 : test ? 27968 : 27969;
    readonly string[] Maps = ddnet ? ["Tutorial","LearnToPlay","Gold Mine","Sunny Side Up","Tsunami","coverage"] : tee ? ["dm1","dm2","dm3","dm6","dm7","dm8","dm9"] : Enumerable.Range(1, 7).Select(i => "oa_dm" + i).ToArray();
    static readonly string Game = Path.Combine(AppContext.BaseDirectory, "game");
    readonly string home = test ? Path.Combine(AppContext.BaseDirectory,"recovery-state") : service ? Path.Combine(AppContext.BaseDirectory, "state")
        : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "PlayBoundNativePilot");
    string Settings => Path.Combine(home,ddnet?"ddnet.settings":tee?"tee.settings":"room.settings");
    string Backup => Path.Combine(home,ddnet?"ddnet.backup":tee?"tee.backup":"room.backup");
    (string map,int limit) ReadSettings(string path) {
        if(path==Settings&&!File.Exists(path)) return (Maps[0],16);
        var fields=File.ReadAllLines(path);
        if(fields.Length!=2||!Maps.Contains(fields[0])||!int.TryParse(fields[1],out var limit)||limit<1||limit>16)
            throw new InvalidDataException("Invalid saved settings.");
        return (fields[0],limit);
    }
    void SetSettings(string path,string map,int limit) {
        if(!Maps.Contains(map)||limit<1||limit>16) throw new InvalidDataException("Invalid room settings.");
        File.WriteAllLines(path+".tmp",new[]{map,limit.ToString()});
        File.Move(path+".tmp",path,true);
    }
    string Desired => Path.Combine(home,ddnet?"ddnet.running.map":tee?"tee.running.map":"running.map");
    readonly Queue<string> history = new();
    Process? server;
    string password = "";
    bool exit;

    NamedPipeServerStream Listen() {
        var acl = new PipeSecurity();
        acl.AddAccessRule(new PipeAccessRule(new SecurityIdentifier(WellKnownSidType.NetworkSid, null), PipeAccessRights.FullControl, AccessControlType.Deny));
        acl.AddAccessRule(new PipeAccessRule(WindowsIdentity.GetCurrent().User!, PipeAccessRights.FullControl, AccessControlType.Allow));
        acl.AddAccessRule(new PipeAccessRule(owner, PipeAccessRights.ReadWrite | PipeAccessRights.CreateNewInstance, AccessControlType.Allow));
        return NamedPipeServerStreamAcl.Create((test ? "PlayBound.RecoveryTest." : "PlayBound.NativePilot.") + owner.Value, PipeDirection.InOut,
            1, PipeTransmissionMode.Byte, PipeOptions.Asynchronous | PipeOptions.FirstPipeInstance, 4096, 4096, acl);
    }

    public async Task Run(CancellationToken token) {
        RoomJob.Bind();
        Directory.CreateDirectory(Path.Combine(home, "baseoa"));
        var secondary = (NetworkGame || test) && File.Exists(Path.Combine(Game,"teeworlds_srv.exe"))
            ? new Pilot(owner,service,test,cloud,true) : null;
        var race = (NetworkGame || test) && File.Exists(Path.Combine(Game,"ddnet","DDNet-Server.exe"))
            ? new Pilot(owner,service,test,cloud,true,true) : null;
        var strategies = Strategy.All.Where(p => (NetworkGame || test) && p.Available(AppContext.BaseDirectory,home))
            .ToDictionary(p=>p.slug,p=>new StrategyRoom(p,home,test));
        var reborn=NetworkGame ? Strategy.Native.SingleOrDefault(p=>p.Reborn) : null;
        var importing=reborn==null ? null : Task.Run(()=>reborn.ImportReborn(AppContext.BaseDirectory,home,token),token);
        using var pipe = Listen();
        if (cloud) _ = CloudConnector.Run(home, owner.Value, token);
        var link=Path.Combine(home,"paired.id");
        if(forge && File.Exists(link) && Guid.TryParse(File.ReadAllText(link),out var previous))Link(previous,token);
        try {
            if (File.Exists(Desired)) {
                var map = File.ReadAllText(Desired);
                if (Maps.Contains(map)) {
                    try { await Start(map); }
                    catch (Exception ex) { Note(ex.Message); }
                }
            }
            void FinishImport(){
                if(importing is not {IsCompleted:true} || reborn==null)return;
                try {
                    importing.GetAwaiter().GetResult();
                    if(!strategies.ContainsKey(reborn.slug) && reborn.Available(AppContext.BaseDirectory,home))
                        strategies.Add(reborn.slug,new StrategyRoom(reborn,home,test));
                }catch(Exception error){Note("Reborn import failed: "+error.Message);}
                importing=null;
            }
            while (!exit && !token.IsCancellationRequested) {
                FinishImport();
                var connection = pipe.WaitForConnectionAsync(token);
                while (!connection.IsCompleted) {
                    if (await Task.WhenAny(connection, Task.Delay(750, token)) == connection) break;
                    token.ThrowIfCancellationRequested();
                    await Recover();
                    if(secondary!=null) await secondary.Recover();
                    if(race!=null) await race.Recover();
                    foreach(var s in strategies.Values)s.Recover();
                }
                await connection;
                FinishImport();
                try {
                    using var timeout = new CancellationTokenSource(3000);
                    var bytes = new byte[1024];
                    int len = 0;
                    while (len < bytes.Length && (len == 0 || bytes[len-1] != 10)) {
                        var read = await pipe.ReadAsync(bytes.AsMemory(len), timeout.Token);
                        if (read == 0) break;
                        len += read;
                    }
                    object result;
                    try {
                        using var json = JsonDocument.Parse(bytes.AsMemory(0, len));
                        var root = json.RootElement;
                        var operation=root.GetProperty("action").GetString();
                        if(root.TryGetProperty("game",out var key) && strategies.TryGetValue(key.GetString()??"",out var strategy)){
                            result=await strategy.Apply(operation,root.TryGetProperty("limit",out var n) && n.ValueKind==JsonValueKind.Number ? n.GetInt32() : null,
                                root.TryGetProperty("map",out var level)?level.GetString():null);
                        }else if(forge && (operation is "valheimPassword" or "joinPassword" or "adminPassword") && linked!=null){
                            var game=operation=="valheimPassword"?"valheim":root.GetProperty("profileId").GetString();
                            var target=Strategy.Owned.Single(p=>p.slug==game);
                            if(!target.Installed(AppContext.BaseDirectory))throw new InvalidDataException("Import this game first.");
                            var admin=operation=="adminPassword";
                            if(admin && target.mod is not ("pz" or "sat"))throw new InvalidDataException("No administrator password.");
                            var password=admin && target.mod=="pz"
                                ?File.ReadAllText(Path.Combine(home,"strategy","pz","admin-password"))
                                :StrategyRoom.JoinPassword(home,target.mod,admin);
                            result=new { native=true,port=Port,ip="127.0.0.1",password };
                        }else if(forge && operation=="pair"){
                            var id=await CloudConnector.Pair(home,root.GetProperty("ticket").GetString()??"",token);
                            Link(id,token);
                            result=new { native=true,port=Port,ip="127.0.0.1",paired=id };
                        }else if(forge && operation=="unlink"){
                            connector?.Cancel();
                            File.Delete(link);
                            File.Delete(Path.Combine(home,"machine.key"));
                            linked=null;
                            result=new { native=true,port=Port,ip="127.0.0.1" };
                        }else result = await (root.TryGetProperty("game",out var gameName) ? gameName.GetString() switch {
                            "teeworlds" when secondary!=null => secondary,
                            "teeworlds:ddnet" when race!=null => race,
                            "openarena" => this,
                            _ => throw new InvalidDataException("Game unavailable.")
                        } : this).Apply(operation,
                            root.TryGetProperty("map", out var m) ? m.GetString() : null,
                            root.TryGetProperty("limit", out var cap) && cap.ValueKind==JsonValueKind.Number ? cap.GetInt32() : null);
                    } catch (Exception e) { result = new { error = e.Message }; }
                    using var send = new CancellationTokenSource(2000);
                    await pipe.WriteAsync(Encoding.UTF8.GetBytes(JsonSerializer.Serialize(result) + "\n"), send.Token);
                    // Let the client consume the response before closing the pipe.
                    _ = await pipe.ReadAsync(bytes.AsMemory(0, 1), send.Token);
                } catch (Exception e) when (e is IOException or OperationCanceledException) { }
                // A client closing early leaves the pipe broken and IsConnected false.
                // Disconnect resets both connected and broken instances for the next request.
                finally { pipe.Disconnect(); }
            }
        } catch (OperationCanceledException) when (token.IsCancellationRequested) { }
        finally {
            // Give every world a chance to flush inside the service shutdown window.
            // One slow engine must not prevent a different room from saving.
            var stops=strategies.Values.Select(room=>Task.Run(room.Stop)).ToList();
            if(race!=null)stops.Add(race.Stop());
            if(secondary!=null)stops.Add(secondary.Stop());
            stops.Add(Stop());
            await Task.WhenAll(stops);
        }
    }

    readonly Queue<long> attempts = new();
    bool paused;
    async Task Recover() {
        if (server is { HasExited:false } || paused || !File.Exists(Desired)) return;
        var map = File.ReadAllText(Desired);
        if (!Maps.Contains(map)) { paused = true; Note("Unknown saved map. Choose Start to reset."); return; }
        long now = Environment.TickCount64;
        while (attempts.TryPeek(out long first) && now-first >= 120000) attempts.Dequeue();
        if (attempts.Count >= 3) {
            paused = true;
            Note("Automatic recovery paused after three attempts. Check files and choose Start to retry.");
            return;
        }
        if (attempts.Count > 0 && now-attempts.Last() < 1000 * (1 << attempts.Count)) return;
        attempts.Enqueue(now);
        Note($"Recovering {map} after an unexpected exit (attempt {attempts.Count}/3).");
        try { await Start(map); }
        catch (Exception e) { Note(e.Message); }
    }

    void Note(string line) {
        if (history.Count >= 40) history.Dequeue();
        history.Enqueue(DateTime.UtcNow.ToString("u") + " " + line);
    }
    async Task<string?> Query(string command) {
        using var udp = new UdpClient(AddressFamily.InterNetwork);
        udp.Connect(IPAddress.Loopback, Port);
        using var timeout = new CancellationTokenSource(350);
        try {
            await udp.SendAsync(Encoding.Latin1.GetBytes("\u00ff\u00ff\u00ff\u00ff" + command + "\n"));
            return Encoding.Latin1.GetString((await udp.ReceiveAsync(timeout.Token)).Buffer);
        } catch (Exception e) when (e is OperationCanceledException or SocketException) { return null; }
    }
    [System.Runtime.InteropServices.DllImport("iphlpapi.dll")]
    static extern uint GetExtendedUdpTable(byte[]? table,ref int size,bool ordered,int family,int type,uint reserved);
    static bool TeeListening(int pid,int port){
        // IPv4 UDP_TABLE_OWNER_PID rows are three DWORDs after a DWORD count.
        int size=0;
        if(GetExtendedUdpTable(null,ref size,false,2,1,0)!=122 || size<4 || size>16777216) return false;
        var table=new byte[size];
        if(GetExtendedUdpTable(table,ref size,false,2,1,0)!=0) return false;
        var count=BitConverter.ToUInt32(table);
        for(int row=0;row<count && row<(size-4)/12;row++){
            int offset=4+row*12;
            if(BitConverter.ToInt32(table,offset+8)==pid && (table[offset+4]*256+table[offset+5])==port)return true;
        }
        return false;
    }
    // DDNet uses the Teeworlds 0.6 connectionless query, with a decimal challenge.
    async Task<(string? map,int players)> RaceInfo() {
        using var udp = new UdpClient(AddressFamily.InterNetwork);
        udp.Connect(IPAddress.Loopback,Port);
        using var timeout = new CancellationTokenSource(500);
        try {
            var query = Convert.FromHexString("FFFFFFFFFFFFFFFFFFFF6769653300");
            query[14] = (byte)RandomNumberGenerator.GetInt32(256);
            await udp.SendAsync(query);
            var response = (await udp.ReceiveAsync(timeout.Token)).Buffer;
            if (response.Length < 15 || !response.AsSpan(0,14).SequenceEqual(Convert.FromHexString("FFFFFFFFFFFFFFFFFFFF696E6633"))) return default;
            var fields = System.Text.Encoding.UTF8.GetString(response,14,response.Length-14).Split('\0');
            if (fields.Length < 10 || fields[0]!=query[14].ToString() || !Maps.Contains(fields[3]) ||
                !int.TryParse(fields[6],out var count) || count<0 || count>16 ||
                !int.TryParse(fields[9],out var max) || max!=ReadSettings(Settings).limit) return default;
            return (fields[3],count);
        } catch (OperationCanceledException) { return default; }
          catch (SocketException) { return default; }
    }

    // Match the Arena agent's Teeworlds 0.7 gie3 handshake on the local socket.
    async Task<(string? map,int players)> TeeInfo(){
        using var udp=new UdpClient(AddressFamily.InterNetwork);
        udp.Connect(IPAddress.Loopback,Port);
        using var timeout=new CancellationTokenSource(400);
        try{
            byte[] hello=new byte[519];
            Convert.FromHexString("040000FFFFFFFF05").CopyTo(hello,0);
            RandomNumberGenerator.Fill(hello.AsSpan(8,4));
            await udp.SendAsync(hello);
            var reply=(await udp.ReceiveAsync(timeout.Token)).Buffer;
            if(reply.Length<12 || reply[7]!=5 || !reply.AsSpan(3,4).SequenceEqual(hello.AsSpan(8,4)))return default;
            byte[] query=Convert.FromHexString("210000000000000000FFFFFFFF6769653301");
            reply.AsSpan(8,4).CopyTo(query.AsSpan(1));
            hello.AsSpan(8,4).CopyTo(query.AsSpan(5));
            await udp.SendAsync(query);
            var info=(await udp.ReceiveAsync(timeout.Token)).Buffer;
            if(info.Length<18 || !info.AsSpan(1,4).SequenceEqual(hello.AsSpan(8,4)) ||
                !info.AsSpan(13,5).SequenceEqual("inf3\u0001"u8)) return default;
            int pos=18;
            string? map=null;
            for(int field=0;field<5;field++){
                var end=Array.IndexOf(info,(byte)0,pos);
                if(end<0)return default;
                if(field==3)map=Encoding.UTF8.GetString(info,pos,end-pos);
                pos=end+1;
            }
            if(pos+6>info.Length || info[pos]>=64 || info[pos+1]>=64 || info[pos+2]>info[pos+3] ||
                info[pos+3]>16 || map==null || !Maps.Contains(map))return default;
            return (map,info[pos+2]);
        }catch(Exception e) when(e is OperationCanceledException or SocketException){return default;}
    }
    string marker = "";
    (string? map,int players) last;
    long checkedAt;
    async Task<(string? map,int players)> Probe() {
        if (server is not { HasExited:false }) return default;
        if (last.map != null && Environment.TickCount64 - checkedAt < 1800) return last;
        for (int attempt=0;attempt<5;attempt++) {
            last = await ReadStatus();
            if (last.map != null) { checkedAt = Environment.TickCount64; return last; }
            if (server.HasExited) break;
            await Task.Delay(100);
        }
        return default;
    }
    async Task<(string? map,int players)> ReadStatus() {
        if (server is not { HasExited:false }) return default;
        if(tee) return TeeListening(server.Id,Port) ? (ddnet ? await RaceInfo() : await TeeInfo()) : default;
        var lines = (await Query("getstatus"))?.Split('\n');
        if (lines == null || lines.Length < 2 || !lines[0].EndsWith("statusResponse") ||
            !lines[1].Contains(@"\sv_hostname\" + marker + @"\")) return default;
        var map = Regex.Match(lines[1], @"\\mapname\\(oa_dm[1-7])(?:\\|$)").Groups[1].Value;
        return (map.Length == 0 ? null : map, lines.Skip(2).Count(l => l.Trim().Length > 0));
    }
    async Task Verify(string map) {
        last = default;
        for (int i=0; i<4 && server is { HasExited:false }; i++) {
            if ((await Probe()).map == map) {
                SetSettings(Settings,map,ReadSettings(Settings).limit);
                File.WriteAllText(Desired + ".tmp", map);
                File.Move(Desired + ".tmp", Desired, true);
                Note("Game responding on " + map);
                return;
            }
            last = default;
            await Task.Delay(200);
        }
        throw new Exception("Game did not confirm " + map + " on local UDP " + Port + ".");
    }
    async Task Start(string map) {
        if (server is { HasExited:false }) throw new Exception("Stop the existing room first.");
        using (var check = new UdpClient(AddressFamily.InterNetwork)) {
            check.ExclusiveAddressUse = true;
            check.Client.Bind(new IPEndPoint(IPAddress.Loopback, Port));
        }
        password = Convert.ToHexString(RandomNumberGenerator.GetBytes(16));
        if(tee){
            var profile=Path.Combine(home,ddnet?"ddnet":"tee");
            Directory.CreateDirectory(profile);
            if(ddnet) {
                var dataDir=Path.Combine(Game,"ddnet","data").Replace('\\','/');
                File.WriteAllText(Path.Combine(profile,"storage.cfg"),"add_path $CURRENTDIR\nadd_path "+dataDir+"\n");
            }
            var info = new ProcessStartInfo(ddnet ? Path.Combine(Game,"ddnet","DDNet-Server.exe") : Path.Combine(Game,"teeworlds_srv.exe")) {
                WorkingDirectory=ddnet?profile:Path.Combine(Game,"data"),UseShellExecute=false,CreateNoWindow=true,
                RedirectStandardOutput=true,RedirectStandardError=true
            };
            info.Environment["APPDATA"]=profile;
            info.Environment["LOCALAPPDATA"]=info.Environment["APPDATA"];
            foreach(var arg in new[]{"bindaddr "+(test?"127.0.0.1":"0.0.0.0"),"sv_register 0","sv_port "+Port,
                "sv_name PlayBound "+Port,"sv_map "+(ddnet?"\""+map+"\"":map),ddnet?"sv_sixup 0":"sv_gametype dm","sv_max_clients "+ReadSettings(Settings).limit,
                "sv_vote_map 0","sv_maprotation "}) info.ArgumentList.Add(arg);
            server?.Dispose();
            server=Process.Start(info) ?? throw new IOException("Teeworlds launch failed.");
            try {
                // Drain the process output without storing credentials printed on startup.
                server.BeginOutputReadLine();
                server.BeginErrorReadLine();
                await Verify(map);
            } catch {await Stop();throw;}
            return;
        }
        marker = "PB-" + Convert.ToHexString(RandomNumberGenerator.GetBytes(8));
        var config = Path.Combine(home,"baseoa","pb-local.cfg");
        if (!NetworkGame) File.WriteAllText(config, "set rconPassword " + password + "\n");
        try {
            var start = new ProcessStartInfo(Path.Combine(Game,"omega.exe")) {
                WorkingDirectory = Game, UseShellExecute = false, CreateNoWindow = true, WindowStyle = ProcessWindowStyle.Hidden
            };
            foreach (var arg in new [] { "+set","dedicated","1","+set","net_enabled","1","+set","net_ip",NetworkGame ? "0.0.0.0" : "127.0.0.1",
                "+set","net_port",Port.ToString(),"+set","fs_homepath",home,"+set","sv_hostname",marker,
                "+set","sv_maxclients",ReadSettings(Settings).limit.ToString(),"+set","sv_allowDownload","0","+set","logfile","0",
                }) start.ArgumentList.Add(arg);
            if (!NetworkGame) { start.ArgumentList.Add("+exec"); start.ArgumentList.Add("pb-local.cfg"); }
            start.ArgumentList.Add("+map");
            start.ArgumentList.Add(map);
            server?.Dispose();
            server = Process.Start(start) ?? throw new Exception("Could not start OpenArena.");
            await Verify(map);
        } catch { await Stop(); throw; }
        finally { File.Delete(config); }
    }
    async Task Stop() {
        if (server is not { HasExited:false }) return;
        if (!tee && !NetworkGame && (await Probe()).map != null) await Query("rcon " + password + " quit");
        if (tee || NetworkGame || !server.WaitForExit(2400)) { server.Kill(true); await server.WaitForExitAsync(); }
        server.Dispose();
        server = null;
        password = "";
        Note("Room stopped.");
    }
    async Task<object> Apply(string? action, string? map,int? limit) {
        var prefs=ReadSettings(Settings);
        if (map != null && !Maps.Contains(map)) throw new Exception("Invalid map.");
        if (action is "start" or "stop" or "restart") { paused=false; attempts.Clear(); }
        switch (action) {
            case "backup": SetSettings(Backup,prefs.map,prefs.limit); break;
            case "restore":
            case "configure":
                if(server is {HasExited:false}||File.Exists(Desired))throw new Exception("Stop the game first.");
                if(action=="restore")prefs=ReadSettings(Backup);
                SetSettings(Settings,prefs.map,action=="restore"?prefs.limit:limit??0);
                break;
            case "stop": File.Delete(Desired); await Stop(); break;
            case "restart": await Stop(); await Start(map ?? prefs.map); break;
            case "start":
                if (server is not {HasExited:false}) {
                    var saved = File.Exists(Desired) ? File.ReadAllText(Desired) : null;
                    await Start(map ?? (Maps.Contains(saved) ? saved! : prefs.map));
                }
                break;
            case "map":
                if (map == null || (await Probe()).map == null) throw new Exception("Start the room first.");
                if (tee || NetworkGame) { await Stop(); await Start(map); break; }
                await Query("rcon " + password + " map " + map);
                await Verify(map);
                break;
            case "exit" when !service && server is not {HasExited:false}: exit = true; break;
            case "test-crash" when test && server is { HasExited:false }:
                server.Kill();
                await server.WaitForExitAsync();
                break;
            case "status": await Recover(); break;
            default: throw new Exception("Unsupported operation.");
        }
        var result = await Probe();
        var state = result.map != null ? "online" : File.Exists(Desired) ? "failed" : "stopped";
        prefs=ReadSettings(Settings);
        return new { strategyActive=Strategy.Active(home),ddnetActive=File.Exists(Path.Combine(home,"ddnet.running.map")),teeActive=File.Exists(Path.Combine(home,"tee.running.map")),limit=prefs.limit,savedMap=prefs.map,backup=File.Exists(Backup),ip="127.0.0.1", port=Port, testPid = test && server is { HasExited:false } ? server.Id : 0, paused, native=true, service, forge, paired=linked, maps=Maps,
            rooms=new[]{new {port=Port,state,result.map,players=tee && result.map==null?(int?)null:result.players,log=string.Join("\n",history)}} };
    }
}
