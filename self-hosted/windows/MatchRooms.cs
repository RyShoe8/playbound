using System.Diagnostics;
using System.Text.Json;

sealed partial class StrategyRoom {
    // A match snapshot contains the selected map and the player limit.
    // Both must pass validation before we change a room or restore a backup.
    string? MatchMap => profile.maps!=null ? Match().map : null;
    (string map,int players) Match(bool backup=false) {
        var file=backup?Snapshot:Path.Combine(World,"match.json");
        if(!backup && !File.Exists(file))return (profile.maps![0],6);
        var saved=JsonSerializer.Deserialize<JsonElement>(File.ReadAllText(file));
        var map=saved.GetProperty("map").GetString();
        int players=saved.GetProperty("players").GetInt32();
        if(map==null || !profile.maps!.Contains(map) || !ValidLimit(players))
            throw new InvalidDataException("Invalid match settings.");
        return (map,players);
    }
    void SaveMatch(string map,int players,bool backup=false) {
        if(!profile.maps!.Contains(map) || !ValidLimit(players))
            throw new InvalidDataException("Invalid match settings.");
        Directory.CreateDirectory(World);
        var file=backup?Snapshot:Path.Combine(World,"match.json");
        File.WriteAllText(file+".tmp",JsonSerializer.Serialize(new {map,players}));
        File.Move(file+".tmp",file,true);
    }
    void LaunchWarzone(string dir) {
        var (map,players)=Match();
        var autohost=Directory.CreateDirectory(Path.Combine(World,"autohost"));
        var challenge=new {map,maxPlayers=players,scavengers=0,alliances=0,powerLevel=1,bases=2,
            name="PlayBound "+Port,techLevel=1,spectatorHost=true,openSpectatorSlots=0,blindMode="none"};
        var locked=new {alliances=true,scavengers=true,bases=true};
        File.WriteAllText(Path.Combine(autohost.FullName,"room.json"),JsonSerializer.Serialize(new {challenge,locked}));
        File.WriteAllText(Path.Combine(World,"config"),"[General]\nportMapping=0\nlobbyserver=127.0.0.1\n");
        var exe=Path.Combine(dir,profile.exe!);
        var info=new ProcessStartInfo(exe){
            WorkingDirectory=Path.GetDirectoryName(exe)!,UseShellExecute=false,CreateNoWindow=true,
            RedirectStandardOutput=true,RedirectStandardError=true
        };
        foreach(var arg in new[]{"--configdir="+World,"--autohost=room.json","--gameport="+Port,
            "--startplayers=1","--headless","--nosound"}) info.ArgumentList.Add(arg);
        server=Process.Start(info)??throw new IOException("Warzone 2100 launch failed.");
        started=DateTime.UtcNow;
        server.BeginOutputReadLine();
        server.BeginErrorReadLine();
    }
}

sealed partial record Strategy {
    string DaemonFolder(string root)=>Path.GetDirectoryName(Path.Combine(root,exe!))!;
    void StageDaemon(string root) {
        var dir=DaemonFolder(root);
        System.IO.Compression.ZipFile.ExtractToDirectory(Path.Combine(dir,"windows-amd64.zip"),dir);
    }
    bool HasDaemonData(string root) {
        var dir=DaemonFolder(root);
        var data=Path.Combine(dir,"pkg");
        return File.Exists(Path.Combine(dir,"nacl_loader.exe")) && Directory.Exists(data) &&
            maps!.All(level=>Directory.EnumerateFiles(data,"map-"+level+"_*.dpk").Any());
    }
}

sealed partial class StrategyRoom {
    void LaunchDaemon(string dir) {
        var exe=Path.Combine(dir,profile.exe!);
        var engine=Path.GetDirectoryName(exe)!;
        // PDCurses needs a private console even under the Windows service account.
        var info=new ProcessStartInfo(exe){
            WorkingDirectory=engine,UseShellExecute=false,CreateNoWindow=false,
            WindowStyle=ProcessWindowStyle.Hidden
        };
        foreach(var arg in new[]{"-nocrashhandler","-homepath",World,"-pakpath",Path.Combine(engine,"pkg"),
            "-set","net_port",Port.ToString(),"-set","sv_hostname","PlayBound "+Port,
            "-set","sv_maxclients",Limit.ToString(),"-set","sv_private","1","-set","g_bot_defaultFill","0"})
            info.ArgumentList.Add(arg);
        for(int i=1;i<=5;i++)
            foreach(var arg in new[]{"-set","sv_master"+i,""})info.ArgumentList.Add(arg);
        info.ArgumentList.Add("+map");
        info.ArgumentList.Add(MatchMap!);
        terminal=new ServerTerminal();
        try { server=terminal.Start(info,daemon:true); }
        catch { terminal.Dispose(); terminal=null; throw; }
        started=DateTime.UtcNow;
    }
    internal static (int players,int bots)? ParseDaemon(byte[] bytes,string nonce,string map,int limit,bool et=false) {
        if(bytes.Length>4096)return null;
        var reply=System.Text.Encoding.Latin1.GetString(bytes);
        const string prefix="\u00ff\u00ff\u00ff\u00ffinfoResponse\n\\";
        if(!reply.StartsWith(prefix,StringComparison.Ordinal))return null;
        var parts=reply[prefix.Length..].TrimEnd().Split('\\');
        if(parts.Length%2!=0)return null;
        var fields=new Dictionary<string,string>();
        for(int i=0;i<parts.Length;i+=2)if(!fields.TryAdd(parts[i],parts[i+1]))return null;
        if(fields.GetValueOrDefault("challenge")!=nonce || fields.GetValueOrDefault("gamename")!=(et?"et":"unv") ||
            fields.GetValueOrDefault("mapname")!=map || fields.GetValueOrDefault("sv_maxclients")!=limit.ToString() ||
            !int.TryParse(fields.GetValueOrDefault("clients"),out int clients) ||
            !int.TryParse(fields.GetValueOrDefault(et?"humans":"bots"),out int subset) ||
            subset<0 || clients<subset || clients>limit)return null;
        return et?(subset,clients-subset):(clients-subset,subset);
    }
    async Task<(int players,int bots)?> MatchInfo() {
        using var socket=new System.Net.Sockets.UdpClient();
        using var deadline=new CancellationTokenSource(500);
        var nonce=Convert.ToHexString(System.Security.Cryptography.RandomNumberGenerator.GetBytes(8));
        try {
            if(profile.Eclipse){
                socket.Connect(System.Net.IPAddress.Loopback,Port+1);
                var challenge=System.Security.Cryptography.RandomNumberGenerator.GetBytes(9);
                challenge[0]=1;
                await socket.SendAsync(challenge,deadline.Token);
                var response=await socket.ReceiveAsync(deadline.Token);
                return ParseEclipse(response.Buffer,challenge,MatchMap!,Limit,Port);
            }
            socket.Connect(System.Net.IPAddress.Loopback,Port);
            await socket.SendAsync(System.Text.Encoding.Latin1.GetBytes("\u00ff\u00ff\u00ff\u00ffgetinfo "+nonce+"\n"),deadline.Token);
            var packet=await socket.ReceiveAsync(deadline.Token);
            return ParseDaemon(packet.Buffer,nonce,MatchMap!,Limit,profile.mod=="etlegacy");
        } catch(Exception error) when(error is OperationCanceledException or System.Net.Sockets.SocketException) {
            return null;
        }
    }
}

sealed partial record Strategy {
    internal string EclipseRoot(string root)=>Path.Combine(root,exe!.Split('/')[0]);
}

sealed partial class StrategyRoom {
    void LaunchEclipse(string dir) {
        var engine=profile.EclipseRoot(dir);
        File.WriteAllText(Path.Combine(World,"servinit.cfg"),
            $"serverport {Port}\nservertype 1\nhttpserver 0\nsv_serverclients {Limit}\nsv_serverspectators 1\nsv_defaultmap {MatchMap}\nsv_serverdesc \"PlayBound {Port}\"\n");
        var info=new ProcessStartInfo(Path.Combine(dir,profile.exe!)){
            WorkingDirectory=engine,UseShellExecute=false,CreateNoWindow=true,
            RedirectStandardOutput=true,RedirectStandardError=true
        };
        info.ArgumentList.Add("-h"+World);
        info.ArgumentList.Add("-sp"+Port);
        server=Process.Start(info)??throw new IOException("Red Eclipse launch failed.");
        started=DateTime.UtcNow;
        server.BeginOutputReadLine();
        server.BeginErrorReadLine();
    }
    // Red Eclipse echoes the query then sends Cube integers and NUL-terminated strings.
    internal static (int players,int bots)? ParseEclipse(byte[] packet,byte[] challenge,string map,int limit,int port){
        if(packet.Length>4096 || !packet.AsSpan().StartsWith(challenge))return null;
        using var reader=new BinaryReader(new MemoryStream(packet,challenge.Length,packet.Length-challenge.Length));
        int Number()=>reader.ReadSByte() switch { -128=>reader.ReadInt16(),-127=>reader.ReadInt32(),var n=>n };
        bool Matches(string expected)=>expected.All(c=>Number()==c) && Number()==0;
        try {
            int players=Number();
            if(players<0 || players>limit+1 || Number()!=15)return null;
            for(int index=1;index<=15;index++){
                int value=Number();
                if(index==5 && value!=limit+1)return null; // one spectator
            }
            return Matches(map) && Matches("PlayBound "+port) ? (players,0) : null;
        } catch(EndOfStreamException){return null;}
    }
}
