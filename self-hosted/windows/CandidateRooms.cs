using System.Diagnostics;
using System.Buffers.Binary;
using System.Net;
using System.Net.Sockets;
using System.Text;

sealed partial record Strategy {
    internal void StageContent(string temp){
        using var archive=File.OpenRead(Path.Combine(AppContext.BaseDirectory,"game",mod+"-data.zip"));
        if(Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(archive))!=content!.sha256)
            throw new InvalidDataException("Wrong content package for "+mod);
        archive.Position=0;
        var target=mod=="openttd"?Path.Combine(Path.GetDirectoryName(Path.Combine(temp,exe!))!,"baseset"):temp;
        if(mod=="etlegacy")target=Path.Combine(temp,exe!.Split('/')[0],"etmain");
        System.IO.Compression.ZipFile.ExtractToDirectory(archive,target);
    }
    internal string Evidence(string root) => Path.Combine(root,"game",mod+".qualified");
    internal bool Qualified(string root){
        if(!candidate || !File.Exists(Path.Combine(root,"game",Package)))return false;
        var marker=new FileInfo(Evidence(root));
        return marker.Exists && marker.Length==Revision.Length &&
            (marker.Attributes & FileAttributes.ReparsePoint)==0 &&
            File.ReadAllText(marker.FullName)==Revision;
    }
    bool CandidatePayload(string dir) => mod switch {
        _ when OwnerGame => true, // Verified full local archive digest before extraction.
        "battlefield-1943-reborn" => RebornPackage(dir),
        "etlegacy" => new[]{"etmain/pak0.pk3","etmain/pak1.pk3","etmain/pak2.pk3","legacy/qagame_mp_x64.dll"}
            .All(file=>File.Exists(Path.Combine(dir,exe!.Split('/')[0],file))),
        "freedoom" => File.Exists(Path.Combine(dir,"zandronum.pk3")) && File.Exists(Path.Combine(dir,content!.folder,"freedoom2.wad")),
        "bombsquad" => File.Exists(Path.Combine(dir,exe!.Split('/')[0],"bombsquad_server.py")) &&
            File.Exists(Path.Combine(dir,exe.Split('/')[0],"dist","BombSquadHeadless.exe")),
        "freeciv" => File.Exists(Path.Combine(dir,"data/classic/game.ruleset")),
        "openttd" => File.Exists(Path.Combine(Path.GetDirectoryName(Path.Combine(dir,exe!))!,"baseset/opengfx-8.0.tar")),
        "hypersomnia" => maps!.All(m=>File.Exists(Path.Combine(dir,"hypersomnia/content/arenas",m,m+".json"))),
        "hurry-curry" => File.Exists(Path.Combine(dir,"data/recipes/default.yaml")),
        "flightgear" => File.Exists(Path.Combine(dir,"COPYING")),
        "0ad" => File.Exists(Path.Combine(dir,"binaries/data/mods/public/public.zip")),
        "xonotic" => Directory.Exists(Path.Combine(dir,"Xonotic/data")) &&
            Directory.EnumerateFiles(Path.Combine(dir,"Xonotic/data"),"xonotic-*-maps.pk3").Any(),
        "terraria" => XnaFiles().Values.All(file=>File.Exists(Path.Combine(Path.GetDirectoryName(Path.Combine(dir,exe!))!,file))),
        "bzflag" or "hedgewars" or "battle-for-wesnoth" => true,
        _ => false
    };
}

sealed partial class StrategyRoom {
    bool BombSquadListening(){
        var root=profile.Folder(trialRoot??AppContext.BaseDirectory);
        var binary=Path.Combine(Path.GetDirectoryName(Path.Combine(root,profile.exe!))!,"BombSquadHeadless.exe");
        foreach(var process in Process.GetProcessesByName("BombSquadHeadless")){
            using(process){
                try {
                    if(UdpBound(process.Id,Port) && string.Equals(process.MainModule?.FileName,binary,StringComparison.OrdinalIgnoreCase))
                        return true;
                }catch(Exception e)when(e is InvalidOperationException or System.ComponentModel.Win32Exception){ }
            }
        }
        return false;
    }

    internal ProcessStartInfo CandidateStart(string dir){
        if(!profile.candidate)throw new InvalidDataException("Not a Windows candidate.");
        Directory.CreateDirectory(World);
        if(profile.Reborn)return RebornStart(dir);
        var info=new ProcessStartInfo(Path.Combine(dir,profile.exe!)){
            WorkingDirectory=dir,UseShellExecute=false,CreateNoWindow=true,
            RedirectStandardInput=true,RedirectStandardOutput=true,RedirectStandardError=true
        };
        info.WindowStyle=ProcessWindowStyle.Hidden;
        if(profile.OwnerGame)return OwnerStart(dir,info);
        if(profile.mod=="bombsquad"){
            info.WorkingDirectory=Path.Combine(dir,profile.exe!.Split('/')[0]);
            var config=Path.Combine(World,"config.toml");
            File.WriteAllLines(config,["party_name = \"PlayBound\"","party_is_public = false",
                "authenticate_clients = true","port = "+Port,"max_party_size = "+Limit,
                "session_max_players_override = "+Limit]);
            foreach(var arg in new[]{"-OB","bombsquad_server.py","--noninteractive","--no-auto-restart",
                "--config",config,"--root",World})info.ArgumentList.Add(arg);
            return info;
        }
        if(profile.mod=="etlegacy")info.WorkingDirectory=Path.GetDirectoryName(info.FileName)!;
        if(profile.mod=="flightgear")info.WorkingDirectory=World;
        if(profile.mod=="xonotic")info.WorkingDirectory=Path.GetDirectoryName(info.FileName)!;
        string port=Port.ToString(), players=Limit.ToString();
        string[] args=profile.mod switch {
            "hurry-curry" => ["--listen",(trialRoot==null?"0.0.0.0:":"127.0.0.1:")+port,"--data-dir",Path.Combine(dir,"data")],
            "etlegacy" => ["+set","dedicated","1","+set","net_ip",trialRoot==null?"0.0.0.0":"127.0.0.1",
                "+set","net_port",port,"+set","fs_basepath",info.WorkingDirectory,"+set","fs_homepath",World,"+set","fs_game","legacy",
                "+set","sv_hostname","PlayBound","+set","sv_maxclients",players,"+set","g_gametype","2","+map",MatchMap!],
            "freedoom" => ["-host",players,"-port",port,"-iwad",Path.Combine(dir,profile.content!.folder,"freedoom2.wad"),
                "-config",Path.Combine(World,"zandronum.ini"),"+sv_updatemaster","false","+sv_broadcast","false",
                "+sv_hostname","PlayBound","+sv_maxclients",players,"+sv_maxplayers",players,"+map",MatchMap!],
            "hypersomnia" => HypersomniaArgs(info),
            "freeciv" or "openttd" => SimulationArgs(info),
            "flightgear" => ["-p",port,"-a","0","-b","0","-d"],
            "bzflag" => ["-p",port,"-offa","-q","-j","+r","+s","10","-mp",players],
            "hedgewars" => ["--port="+port,"--dedicated=False"],
            "battle-for-wesnoth" => ["-p",port],
            "0ad" when Port==20595 => ["-writableRoot","-autostart=random/"+MatchMap,"-autostart-host",
                "-autostart-host-players="+players,"-autostart-playername=PlayBound Server",
                "-autostart-seed=-1","-autostart-nonvisual","-quickstart","-nosound"],
            "xonotic" => ["-dedicated","-userdir",World,"-port",port,"+hostname","PlayBound "+port,
                "+sv_public","0","+maxplayers",players,"+gametype","dm","+map",MatchMap!],
            "terraria" => ["-config",TerrariaConfig(),"-noupnp"],
            _ => throw new InvalidDataException("Unsupported candidate or port.")
        };
        foreach(var arg in args)info.ArgumentList.Add(arg);
        return info;
    }

    string[] HypersomniaArgs(ProcessStartInfo info){
        info.WorkingDirectory=Path.GetDirectoryName(info.FileName)!;
        var config=Directory.CreateDirectory(Path.Combine(World,"user","conf.d"));
        File.WriteAllText(Path.Combine(config.FullName,"50-playbound.json"),System.Text.Json.JsonSerializer.Serialize(new {
            self_update=new {update_on_launch=false},
            server_start=new {port=Port,slots=Limit},
            server=new {server_name="PlayBound "+Port,daily_autoupdate=false,notified_server_list="",
                allow_webrtc_clients=false,sync_all_external_arenas_on_startup=false,arena=MatchMap},
            num_ranked_servers=0,num_casual_servers=1
        }));
        return ["--no-update-on-launch","--dedicated-server","--server-port",Port.ToString(),"--appdata-dir",World];
    }

    string[] SimulationArgs(ProcessStartInfo info){
        Directory.CreateDirectory(Path.GetDirectoryName(Current)!);
        var config=Path.Combine(World,profile.mod=="freeciv"?"setup.serv":"server.cfg");
        var bind=trialRoot==null?"0.0.0.0":"127.0.0.1";
        if(profile.mod=="freeciv"){
            info.Environment["FREECIV_DATA_PATH"]=Path.Combine(info.WorkingDirectory,"data");
            info.Environment["FREECIV_STORAGE_DIR"]=World;
            File.WriteAllLines(config,["set aifill "+Math.Min(5,Limit),"set maxplayers "+Limit,"set savename playbound"]);
            return ["-b",bind,"-p",Port.ToString(),"-r",config,"-s",World,..(File.Exists(Current)?new[]{"-f",Current}:Array.Empty<string>())];
        }
        info.WorkingDirectory=Path.GetDirectoryName(info.FileName)!;
        File.WriteAllLines(config,["[network]","max_clients = "+Limit,"server_game_type = local","server_name = PlayBound "+Port]);
        return ["-D",bind+":"+Port,"-c",config,"-x",..(File.Exists(Current)?new[]{"-g",Current}:Array.Empty<string>())];
    }

    // OpenTTD's Windows GUI executable allocates its own console for -D.
    // Send the fixed save command only to the private console of our child.
    [System.Runtime.InteropServices.DllImport("kernel32.dll", SetLastError=true)]
    static extern bool AttachConsole(int pid);
    [System.Runtime.InteropServices.DllImport("kernel32.dll")]
    static extern bool FreeConsole();
    [System.Runtime.InteropServices.DllImport("kernel32.dll")]
    static extern uint GetConsoleProcessList([System.Runtime.InteropServices.Out] int[] processes,uint size);
    [System.Runtime.InteropServices.DllImport("kernel32.dll", SetLastError=true)]
    static extern bool WriteConsoleInputW(Microsoft.Win32.SafeHandles.SafeFileHandle handle,byte[] input,int count,out int written);

    void SaveTransport(){
        var child=server!;
        if(child.HasExited)throw new IOException("OpenTTD already stopped.");
        // Only a disposable qualification process can have inherited a console.
        if(trialRoot!=null)FreeConsole();
        if(!AttachConsole(child.Id))throw new IOException("No private OpenTTD console.");
        try {
            var ids=new int[2];
            if(GetConsoleProcessList(ids,2)!=2 || !ids.Contains(child.Id) || !ids.Contains(Environment.ProcessId))
                throw new IOException("Unexpected shared OpenTTD console.");
            using var input=File.OpenHandle("CONIN$",FileMode.Open,FileAccess.Write,FileShare.ReadWrite);
            const string text="save pending\r";
            var events=new byte[text.Length*40];
            for(int i=0;i<text.Length*2;i++){
                var ch=text[i/2];
                var row=events.AsSpan(i*20,20);
                row[0]=1; // KEY_EVENT
                row[4]=(byte)(1-i%2);
                row[8]=1;
                row[10]=(byte)char.ToUpperInvariant(ch);
                row[14]=(byte)ch;
            }
            if(!WriteConsoleInputW(input,events,text.Length*2,out var n)||n!=text.Length*2)
                throw new IOException("OpenTTD did not accept the save command.");
        } finally {FreeConsole();}
    }
    async Task SaveSimulation(){
        var pending=Path.Combine(Path.GetDirectoryName(Current)!,profile.mod=="freeciv"?"pending.sav.zst":"pending.sav");
        File.Delete(pending);
        if(profile.mod=="openttd")SaveTransport();
        else {
            await server!.StandardInput.WriteLineAsync("save pending");
            await server.StandardInput.FlushAsync();
        }
        for(int i=0;i<100;i++){
            await Task.Delay(100);
            if(!File.Exists(pending))continue;
            try{
                using var saved=File.Open(pending,FileMode.Open,FileAccess.Read,FileShare.None);
                if(saved.Length==0)continue;
            }catch(IOException){continue;}
            File.Move(pending,Current,true);
            return;
        }
        throw new IOException("Could not verify the saved world for "+profile.mod);
    }
    string TerrariaConfig(){
        RecoverPlanet();
        Directory.CreateDirectory(Planet);
        string config=Path.Combine(World,"server.cfg");
        File.WriteAllLines(config,["world="+Current,"autocreate=1","worldname=PlayBound"+Port,
            "port="+Port,"maxplayers="+Limit,"secure=1","upnp=0"]);
        return config;
    }

    volatile Process? lobbyReady;
    void LaunchCandidate(string dir){
        if(profile.mod=="asa")File.Delete(ArkLog);
        if(profile.SourceLobby && trialRoot!=null)File.Delete(Path.Combine(dir,profile.SourceFolder,"console.log"));
        if(profile.SourceLobby || profile.mod is "cs2" or "openmerc" or "asa" or "ase" or "bf42" or "rust" or "seven" or "enshrouded" or "pal" or "sat" or "unturned" or "terraria" or "swarm" or "valheim" or "baro"){
            terminal=new ServerTerminal();
            try {
                server=terminal.Start(CandidateStart(dir));
                if(profile.mod=="sat")factorySetup=ConfigureFactory(server,factoryNetwork);
            }
            catch { terminal.Dispose(); terminal=null; throw; }
            started=DateTime.UtcNow;
            return;
        }
        var launch=CandidateStart(dir);
        if(profile.mod=="factorio")PrepareFactorioWorld(launch);
        server=Process.Start(launch)??throw new IOException("Candidate launch failed.");
        if(profile.mod=="factorio"){
            var child=server;
            child.OutputDataReceived+=(_,e)=>{
                if(e.Data?.Contains("Hosting game at",StringComparison.Ordinal)==true)lobbyReady=child;
            };
        }
        started=DateTime.UtcNow;
        if(profile.mod=="quake2")return;
        if(profile.mod=="pz")StartZomboid();
        if(profile.mod=="dst"){
            var child=server;
            child.OutputDataReceived+=(_,e)=>{
                if(e.Data?.TrimEnd().EndsWith("Sim paused",StringComparison.Ordinal)==true)lobbyReady=child;
            };
        }
        if(profile.mod=="spacemen"){
            var child=server;
            child.OutputDataReceived+=(_,e)=>{
                if(e.Data?.Contains("[ SERVER MESSAGE ] DEDICATED SERVER IS NOW WAITING IN LOBBY.")==true)
                    lobbyReady=child;
            };
        }
        server.BeginOutputReadLine();
        server.BeginErrorReadLine();
    }

    // FlightGear protocol 1.1. The relay rewrites radar range, so compare
    // the other pilot's callsign and position rather than the whole header.
    internal static async Task CheckRelay(int port){
        static byte[] Position(string name,double altitude){
            byte[] packet=new byte[232];
            uint[] header=[0x46474653,0x00010001,7,232,100,0];
            for(int i=0;i<header.Length;i++)
                BinaryPrimitives.WriteUInt32BigEndian(packet.AsSpan(i*4),header[i]);
            Encoding.ASCII.GetBytes(name).CopyTo(packet,24);
            "c172p"u8.CopyTo(packet.AsSpan(32));
            double[] values=[10,0.1,4740000,500000,altitude];
            for(int i=0;i<values.Length;i++)
                BinaryPrimitives.WriteDoubleBigEndian(packet.AsSpan(128+8*i),values[i]);
            return packet;
        }
        using var first=new UdpClient(new IPEndPoint(IPAddress.Loopback,0));
        using var second=new UdpClient(new IPEndPoint(IPAddress.Loopback,0));
        first.Connect(IPAddress.Loopback,port);
        second.Connect(IPAddress.Loopback,port);
        var a=Position("PBONE",4200000);
        var b=Position("PBTWO",4200010);
        static async Task<bool> Received(UdpClient pilot,byte[] expected){
            using var deadline=new CancellationTokenSource(200);
            try {
                var data=(await pilot.ReceiveAsync(deadline.Token)).Buffer;
                return data.Length==expected.Length && data.AsSpan(0,16).SequenceEqual(expected.AsSpan(0,16)) &&
                    data.AsSpan(24,8).SequenceEqual(expected.AsSpan(24,8)) &&
                    data.AsSpan(144,24).SequenceEqual(expected.AsSpan(144,24));
            } catch(OperationCanceledException){return false;}
        }
        bool seenA=false,seenB=false;
        for(int attempt=0;attempt<12;attempt++){
            await first.SendAsync(a,a.Length);
            await second.SendAsync(b,b.Length);
            seenA |= await Received(second,a);
            seenB |= await Received(first,b);
            if(seenA && seenB)return;
            await Task.Delay(50);
        }
        throw new IOException("FlightGear did not relay both pilots' positions.");
    }

    // A private Source lobby may ignore Steam queries. Require its own
    // fresh map-start event as well as the listener owned by this process.
    bool WorldLoaded(Process child,string path,string marker){
        if(lobbyReady==child)return true;
        try {
            using var log=new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.ReadWrite|FileShare.Delete);
            using var reader=new StreamReader(log);
            while(reader.ReadLine() is string line){
                if(!line.TrimEnd().EndsWith(marker,StringComparison.Ordinal))continue;
                lobbyReady=child;
                return true;
            }
        } catch(IOException){}
        return false;
    }
    // A bound socket can precede map load. Check the map and slot limit on both starts.
    async Task<bool> ServerQueryReady(int port,string map,bool requirePassword){
        using var deadline=new CancellationTokenSource(1800);
        try{
            // Source filters self-queries. Keep the test client on a separate loopback address.
            using var query=profile.mod is "openfortress" or "cs2"
                ? new UdpClient(new IPEndPoint(IPAddress.Parse("127.0.0.2"),0))
                : new UdpClient();
            query.Connect(IPAddress.Loopback,port);
            byte[] request=[255,255,255,255,84,.."Source Engine Query\0"u8];
            await query.SendAsync(request,deadline.Token);
            var data=(await query.ReceiveAsync(deadline.Token)).Buffer;
            if(data.Length==9 && data[4]==65){
                await query.SendAsync(new ReadOnlyMemory<byte>([..request,..data[5..]]),deadline.Token);
                data=(await query.ReceiveAsync(deadline.Token)).Buffer;
            }
            return AcceptGameQuery(data,map,requirePassword);
        }catch(Exception e) when(e is OperationCanceledException or SocketException){return false;}
    }
    internal bool AcceptGameQuery(byte[] data,string map,bool requirePassword){
            if(data.Length<16 || BinaryPrimitives.ReadInt32LittleEndian(data)!=-1 || data[4]!=73)return false;
            var fields=new string[4];
            int at=6;
            for(int i=0;i<4;i++){
                int end=Array.IndexOf(data,(byte)0,at);
                if(end<0)return false;
                fields[i]=Encoding.UTF8.GetString(data,at,end-at);
                at=end+1;
            }
            if(data.Length<=at+7 || data[at+3]!=Limit || data[at+2]>Limit)return false;
            if(profile.mod=="arma3"){
                if(!fields[2].Equals("arma3",StringComparison.OrdinalIgnoreCase))return false;
                if(!(fields[1]=="" && fields[3]=="Waiting") && !fields[1].Equals("Stratis",StringComparison.OrdinalIgnoreCase))return false;
            }else if(fields[1]!=map)return false;
            if(profile.mod=="cs2" && (fields[2]!="csgo" || BinaryPrimitives.ReadUInt16LittleEndian(data.AsSpan(at))!=730))return false;
            if(requirePassword && data[at+7]!=1)throw new IOException("The server reported an unprotected room. Private import canceled.");
            return true;
    }
    bool SourceLoaded(){
        if(trialRoot==null)return false;
        var path=Path.Combine(profile.Folder(trialRoot),profile.SourceFolder,"console.log");
        try{
            using var stream=new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.ReadWrite);
            using var reader=new StreamReader(stream);
            while(reader.ReadLine() is string line)
                if(line.Contains("Started map \""+profile.SourceMap+"\""))return true;
        }catch(IOException){}
        return false;
    }

    // BF1942 opens the gameplay socket before it has loaded the map.
    // Require a reply from the same process's LAN status endpoint.
    async Task<bool> BattlefieldLoaded(){
        if(server is not { HasExited:false } || !UdpBound(server.Id,22000))return false;
        using var query=new UdpClient();
        query.Connect(IPAddress.Loopback,22000);
        using var deadline=new CancellationTokenSource(1200);
        try {
            await query.SendAsync(Encoding.ASCII.GetBytes("\\status\\"),deadline.Token);
            var response=await query.ReceiveAsync(deadline.Token);
            var info=Encoding.ASCII.GetString(response.Buffer);
            return info.Contains("\\gamename\\bfield1942\\") && info.Contains("\\dedicated\\1\\")
                && info.Contains("\\mapname\\berlin\\",StringComparison.OrdinalIgnoreCase)
                && info.Contains("\\hostport\\"+Port+"\\") && info.Contains("\\maxplayers\\"+Limit+"\\");
        }catch(Exception e) when(e is OperationCanceledException or SocketException){return false;}
    }

    async Task<bool> UnrealMapLoaded(){
        using var query=new UdpClient();
        query.Connect(IPAddress.Loopback,Port+1);
        using var deadline=new CancellationTokenSource(1200);
        try {
            await query.SendAsync(Encoding.ASCII.GetBytes("\\info\\"),deadline.Token);
            var response=await query.ReceiveAsync(deadline.Token);
            var info=Encoding.ASCII.GetString(response.Buffer);
            return info.Contains("\\mapname\\DM-Deck16][\\",StringComparison.OrdinalIgnoreCase)
                && info.Contains("\\maxplayers\\"+Limit+"\\",StringComparison.OrdinalIgnoreCase);
        }catch(Exception e) when(e is OperationCanceledException or SocketException){return false;}
    }

    async Task CheckStart(string action,string? map=null){
        await Apply(action,null,map);
        int consecutive=0;
        while(DateTime.UtcNow-started<StartupTimeout){
            if(server is not { HasExited:false }){
                if(trialRoot!=null && profile.mod=="firestorm"){
                    var log=Path.Combine(profile.Folder(trialRoot),"UDKGame","Logs","Launch.log");
                    if(File.Exists(log))foreach(var line in File.ReadLines(log).Where(l=>l.Contains("Critical:")).TakeLast(4))
                        Console.Error.WriteLine(line);
                }
                if(trialRoot!=null && (profile.SourceLobby || profile.mod=="swarm")){
                    var path=Path.Combine(profile.Folder(trialRoot),profile.SourceLobby?profile.SourceFolder:"reactivedrop","console.log");
                    if(File.Exists(path))foreach(var line in File.ReadLines(path).TakeLast(12))Console.Error.WriteLine(line);
                }
                throw new IOException($"Server exited during {action} ({map ?? MatchMap}).");
            }
            consecutive=Listening()?consecutive+1:0;
            if(consecutive>=(profile.mod is "swarm" or "baro" or "core" ? 20 : 5) && (map==null || MatchMap==map)){
                if(profile.Station && await StationPlayers()==null){consecutive=0;continue;}
                if((profile.mod=="etlegacy" || profile.Unvanquished || profile.Eclipse) && await MatchInfo()==null){consecutive=0;continue;}
                if(profile.mod=="bf42" && !await BattlefieldLoaded()){consecutive=3;await Task.Delay(500);continue;}
                if(profile.mod=="ut99" && !await UnrealMapLoaded()){consecutive=3;await Task.Delay(500);continue;}
                if((profile.mod=="cs2" && !await ServerQueryReady(Port,"de_dust2",true)) ||
                   (profile.mod=="arma3" && !await ServerQueryReady(Port+1,"Stratis",true)) ||
                   (profile.mod=="ase" && !await ServerQueryReady(Port+2,"TheIsland",true)) ||
                   (profile.mod=="openfortress" && !await ServerQueryReady(Port,profile.SourceMap,false))){
                    consecutive=3;
                    await Task.Delay(500);
                    continue;
                }
                if(profile.SourceLobby && !SourceLoaded()){consecutive=3;await Task.Delay(500);continue;}
                if(profile.Reborn && RebornStatus()?.map!=MatchMap)throw new IOException("Unexpected map during "+action);
                if(profile.mod=="flightgear"){
                    await CheckRelay(Port);
                    if(!Listening())throw new IOException("Relay exited during the position check.");
                }
                return;
            }
            await Task.Delay(500);
        }
        throw new IOException("No stable game listener for "+action);
    }

    // This marker selects packages for staging. The installer still verifies
    // every archive independently and never copies the trial's unpacked files.
    internal static async Task Qualify(string id){
        var p=Strategy.All.Single(x=>x.slug==id);
        var evidence=p.Evidence(AppContext.BaseDirectory);
        if(p.candidate)File.Delete(evidence);
        var root=Directory.CreateTempSubdirectory("pb-qualification-");
        var fixture=p.Reborn ? Path.Combine(AppContext.BaseDirectory,"qualification") : root.FullName;
        var room=new StrategyRoom(p,fixture,false,root.FullName);
        bool trialSettings=false;
        try {
            using var install=new Strategy.Install();
            install.Stage(root.FullName,trial:p);
            // This root is disposable. Only the retrying cleanup below owns it.
            install.Commit();
            if(p.Reborn)await p.ImportReborn(root.FullName,fixture,CancellationToken.None);
            if(!p.Available(root.FullName,fixture))throw new IOException("Unverified trial package.");
            try {
                if(p.mod=="sat"){
                    if(File.Exists(room.FactorySettings))throw new IOException("A Satisfactory server is already configured on this port.");
                    trialSettings=true;
                }
                if(p.Reborn)await room.Apply("stop");
                if(p.Configurable)await room.Apply("configure",6);
                await room.CheckStart("start");
                foreach(var map in p.maps??[])await room.CheckStart("map",map);
                if(p.mod=="sat"){
                    if(!File.Exists(room.FactorySettings))throw new IOException("The factory claim was not saved.");
                    room.factoryNetwork=true; // second login must work without another claim, still bound to loopback
                }
                if(p.mod is "ase" or "asa"){
                    await room.Apply("stop");
                    var save=new FileInfo(room.ArkIsland);
                    if(!save.Exists || save.Length==0)throw new IOException("ARK did not save The Island on stop.");
                }
                await room.CheckStart("restart");
                await room.Apply("stop");
                if(p.mod=="asa" && !(new FileInfo(room.ArkIsland) is {Exists:true,Length:>0}))
                    throw new IOException("ARK Ascended failed to preserve The Island on restart.");
                if(p.mod=="factorio")AssertFactorioSave(room.FactorioSave);
                if(p.mod=="rust" && !Directory.EnumerateFiles(Path.Combine(p.Folder(root.FullName),"server","playbound"),"*.sav",SearchOption.AllDirectories).Any(file=>new FileInfo(file).Length>0))
                    throw new IOException("Rust did not save its world.");
                if(p.mod=="seven" && !Directory.EnumerateFiles(Path.Combine(room.World,"data","Saves"),"main.ttw",SearchOption.AllDirectories).Any(file=>new FileInfo(file).Length>0))
                    throw new IOException("7 Days to Die did not save its world.");
                if(p.mod=="pal" && !Directory.EnumerateFiles(Path.Combine(room.World,"Saved","SaveGames"),"Level.sav",SearchOption.AllDirectories).Any(file=>new FileInfo(file).Length>0))
                    throw new IOException("Palworld did not save its world.");
                if(p.mod=="enshrouded" && !Directory.EnumerateFiles(Path.Combine(room.World,"savegame"),"*.ksd").Any(file=>new FileInfo(file).Length>0))
                    throw new IOException("Enshrouded did not save its world.");
                if(p.mod=="pz" && !Directory.Exists(Path.Combine(room.World,"Saves","Multiplayer","PlayBound")))
                    throw new IOException("Project Zomboid did not save its world.");
                if(p.mod=="dst" && !Directory.Exists(Path.Combine(room.World,"Klei","PlayBound","Master","save","session")))
                    throw new IOException("The Master shard did not save a session.");
                if(p.mod=="unturned"){
                    var world=Path.Combine(p.Folder(root.FullName),"Servers","PlayBound","Level","PEI");
                    if(!Directory.Exists(world) || !Directory.EnumerateFiles(world,"*",SearchOption.AllDirectories).Any())
                        throw new IOException("Unturned did not save its PEI world.");
                }
                if(p.Configurable){
                    await room.Apply("backup");
                    await room.Apply("configure",4);
                    await room.Apply("restore");
                    if(room.Limit!=(p.Persistent?4:6) || (p.Persistent && new FileInfo(room.Current).Length==0))
                        throw new IOException("Snapshot recovery failed.");
                    await room.CheckStart("start");
                    await room.Apply("stop");
                }
            } catch(IOException) when(p.Unvanquished){
                var log=Path.Combine(room.World,"daemon.log");
                if(File.Exists(log))foreach(var line in File.ReadLines(log).Where(line=>!line.Contains("[FS]")).TakeLast(36))Console.Error.WriteLine(line);
                throw;
            } finally {
                try { await room.Stop(); }
                catch {
                    // Only disposable qualification worlds may be discarded on timeout.
                    if(room.server is {HasExited:false} child){ child.Kill(true); child.WaitForExit(5000); }
                    room.terminal?.Dispose();
                    throw;
                }
            }
        } finally {
            if(trialSettings && room.server is not { HasExited:false })File.Delete(room.FactorySettings);
            for(int attempt=0; ;attempt++){
                try { root.Delete(true); break; }
                catch(Exception e) when (attempt<40 && e is IOException or UnauthorizedAccessException) {
                    await Task.Delay(250);
                }
            }
        }
        if(p.candidate){
            using var output=new FileStream(evidence,FileMode.CreateNew,FileAccess.Write,FileShare.None);
            output.Write(System.Text.Encoding.ASCII.GetBytes(p.Revision));
        }
        Console.WriteLine("Passed local Windows lifecycle check for "+id);
    }
}
