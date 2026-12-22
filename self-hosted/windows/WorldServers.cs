using System.Diagnostics;
using System.Security.Cryptography;
using System.Text.Json;

sealed partial class StrategyRoom {
    string? rustKey;
    async Task QuitRust(Process child){
        if(rustKey==null || !OwnsListener(child.Id,Port+2,2)){
            terminal!.Interrupt();
            return;
        }
        using var timeout=new CancellationTokenSource(TimeSpan.FromSeconds(5));
        using var socket=new System.Net.WebSockets.ClientWebSocket();
        socket.Options.Proxy=null;
        try {
            await socket.ConnectAsync(new Uri($"ws://127.0.0.1:{Port+2}/{rustKey}"),timeout.Token);
            var message=JsonSerializer.SerializeToUtf8Bytes(new {Identifier=1,Message="quit",Name="PlayBound"});
            await socket.SendAsync(new ArraySegment<byte>(message),System.Net.WebSockets.WebSocketMessageType.Text,true,timeout.Token);
            child.WaitForExit(5000);
        } catch(Exception ex) when(ex is System.Net.WebSockets.WebSocketException or OperationCanceledException){
            if(!child.HasExited)throw new IOException("Rust could not confirm shutdown. Try stopping it again.");
        }
    }

    int sevenConsole;
    async Task StopSeven(Process child){
        if(!OwnsListener(child.Id,sevenConsole,2))
            throw new IOException("The local 7 Days console is still starting. Try stopping again shortly.");
        using var timeout=new CancellationTokenSource(TimeSpan.FromSeconds(5));
        using var socket=new System.Net.Sockets.TcpClient();
        try {
            await socket.ConnectAsync(System.Net.IPAddress.Loopback,sevenConsole,timeout.Token);
            if(!OwnsListener(child.Id,sevenConsole,2))throw new IOException("Server console changed.");
            var stream=socket.GetStream();
            await stream.WriteAsync("shutdown\r\n"u8.ToArray(),timeout.Token);
            child.WaitForExit(5000);
        }catch(Exception ex) when(ex is System.Net.Sockets.SocketException or OperationCanceledException){
            if(!child.HasExited)throw new IOException("The local 7 Days console did not respond.");
        }
    }

    string[] SurvivalArguments(string dir,string ip){
        string log=Path.Combine(World,"server.log");
        File.Delete(log);
        if(profile.mod=="rust"){
            rustKey=Convert.ToHexString(RandomNumberGenerator.GetBytes(24));
            return ["-batchmode","-nographics","+server.ip",ip,"+server.port",Port.ToString(),
                "+server.queryport",(Port+1).ToString(),"+rcon.ip","127.0.0.1","+rcon.port",(Port+2).ToString(),
                "+rcon.web","1","+rcon.password",rustKey,"+app.port","1-","+server.identity","playbound","+server.hostname","PlayBound",
                "+server.maxplayers",Limit.ToString(),"+server.worldsize","1000","+server.seed","101","-logfile",log];
        }
        // The vendor binds Telnet to loopback only with an empty password.
        // Pick a free local port each time and never publish it in the room.
        using(var lease=new System.Net.Sockets.TcpListener(System.Net.IPAddress.Loopback,0)){
            lease.Start();
            sevenConsole=((System.Net.IPEndPoint)lease.LocalEndpoint).Port;
        }
        var settings=System.Xml.Linq.XDocument.Load(Path.Combine(dir,"serverconfig.xml"));
        var root=settings.Element("ServerSettings")??throw new InvalidDataException("Missing server settings.");
        var managed=new Dictionary<string,string>{
            ["ServerName"]="PlayBound",["ServerPort"]=Port.ToString(),["ServerMaxPlayerCount"]=Limit.ToString(),
            ["ServerVisibility"]="0",["TelnetEnabled"]="true",["TelnetPort"]=sevenConsole.ToString(),["TelnetPassword"]="",
            ["WebDashboardEnabled"]="false",
            ["ServerPassword"]=JoinPassword(home,"seven"),["UserDataFolder"]=Path.Combine(World,"data"),
            ["GameWorld"]="Navezgane",["GameName"]="PlayBound"
        };
        foreach(var (key,value) in managed){
            var prop=root.Elements("property").SingleOrDefault(x=>(string?)x.Attribute("name")==key);
            if(prop==null){
                prop=new System.Xml.Linq.XElement("property",new System.Xml.Linq.XAttribute("name",key));
                root.Add(prop);
            }
            prop.SetAttributeValue("value",value);
        }
        var config=Path.Combine(World,"serverconfig.xml");
        settings.Save(config);
        // startdedicated.bat requires -dedicated to be the final argument.
        return ["-logfile",log,"-quit","-batchmode","-nographics","-configfile="+config,"-dedicated"];
    }

    string[] WorldArguments(string dir,ProcessStartInfo info,string ip){
        string port=Port.ToString();
        switch(profile.mod){
            case "pz":{
                var ini=Path.Combine(Directory.CreateDirectory(Path.Combine(World,"Server")).FullName,"PlayBound.ini");
                var settings=new Dictionary<string,string>(StringComparer.OrdinalIgnoreCase){
                    ["PublicName"]="PlayBound",["Public"]="false",["UPnP"]="false",["RCONPort"]="0",
                    ["MaxPlayers"]=Limit.ToString(),["DefaultPort"]=port,["UDPPort"]=(Port+1).ToString(),
                    ["Password"]=JoinPassword(home,"pz")
                };
                var old=File.Exists(ini)?File.ReadAllLines(ini):[];
                File.WriteAllLines(ini+".tmp",old.Where(s=>!settings.ContainsKey(s.Split('=')[0].Trim()))
                    .Concat(settings.Select(s=>s.Key+"="+s.Value)));
                File.Move(ini+".tmp",ini,true);
                return ["-Xmx4g","-Djava.awt.headless=true","-Dzomboid.steam=0","-Dzomboid.znetlog=1",
                    "-Djava.library.path=natives/;natives/win64/;.", "-Dzomboid.debuglog=General",
                    "-cp","java/;java/projectzomboid.jar","zombie.network.GameServer","-cachedir="+World,"-servername","PlayBound",
                    "-ip",ip,"-port",port,"-udpport",(Port+1).ToString(),"-nosteam"];
            }
            case "dst":{
                info.WorkingDirectory=Path.Combine(dir,"bin64");
                var cluster=Path.Combine(World,"Klei","PlayBound");
                var master=Directory.CreateDirectory(Path.Combine(cluster,"Master"));
                File.WriteAllLines(Path.Combine(cluster,"cluster.ini"),[
                    "[NETWORK]","cluster_name = PlayBound","offline_cluster = true","lan_only_cluster = true",
                    "cluster_intention = cooperative","[GAMEPLAY]","max_players = "+Limit,"pvp = false","pause_when_empty = true",
                    "[SHARD]","shard_enabled = false"]);
                File.WriteAllLines(Path.Combine(master.FullName,"server.ini"),[
                    "[NETWORK]","server_port = "+port,"[SHARD]","is_master = true","[STEAM]",
                    "master_server_port = "+(Port+1),"authentication_port = "+(Port+2)]);
                return ["-persistent_storage_root",World,"-conf_dir","Klei","-cluster","PlayBound","-shard","Master","-offline"];
            }
            case "enshrouded":{
                var config=new { name="PlayBound", saveDirectory=Path.Combine(World,"savegame"),
                    logDirectory=Path.Combine(World,"logs"), ip, queryPort=Port, slotCount=Limit,
                    userGroups=new[]{new {name="Friends",password=JoinPassword(home,"enshrouded"),
                        canKickBan=false,canAccessInventories=true,canEditWorld=true,canEditBase=true,canExtendBase=true,reservedSlots=0}} };
                Directory.CreateDirectory(config.saveDirectory);
                Directory.CreateDirectory(config.logDirectory);
                var log=Path.Combine(config.logDirectory,"enshrouded_server.log");
                if(File.Exists(log))File.Move(log,log+".previous",true);
                File.WriteAllText(Path.Combine(trialRoot==null ? World : dir,"enshrouded_server.json"),JsonSerializer.Serialize(config));
                return [];
            }
            case "pal":{
                var config=Directory.CreateDirectory(Path.Combine(World,"Saved","Config","WindowsServer"));
                File.WriteAllLines(Path.Combine(config.FullName,"PalWorldSettings.ini"),[
                    "[/Script/Pal.PalGameWorldSettings]",
                    $"OptionSettings=(ServerName=\"PlayBound\",ServerPlayerMaxNum={Limit},ServerPassword=\"{JoinPassword(home,"pal")}\",AutoSaveSpan=15.000000,RESTAPIEnabled=False,RCONEnabled=False,PublicPort={Port})"]);
                return ["-unattended","-NoCrashDialog","-UserDir="+World,"-port="+port,"-multihome="+ip,"-players="+Limit];
            }
            case "sat":{
                if(!factoryNetwork)ip="127.0.0.1";
                return ["FactoryGame","-unattended","-NoCrashDialog","-UserDir="+World,"-Port="+port,"-ReliablePort="+(Port+1),
                    "-multihome="+ip,"-ini:Game:[/Script/Engine.GameSession]:MaxPlayers="+Limit];
            }
            default:throw new InvalidDataException("Unknown world server.");
        }
    }

    // Palworld's REST interface ignores the loopback game binding. Leave it
    // disabled and observe the actual save instead of exposing admin commands.
    bool PalSavedSince(DateTime since){
        var root=Path.Combine(World,"Saved","SaveGames","0");
        if(!Directory.Exists(root))return false;
        foreach(var folder in Directory.EnumerateDirectories(root)){
            var save=new FileInfo(Path.Combine(folder,"Level.sav"));
            if(save.Exists && save.Length>0 && save.LastWriteTimeUtc>=since)return true;
        }
        return false;
    }
    async Task WaitForPalSave(Process child){
        var since=DateTime.UtcNow;
        while(!child.HasExited && UdpBound(child.Id,Port)){
            if(PalSavedSince(since))return;
            if(DateTime.UtcNow-since>TimeSpan.FromSeconds(75))
                throw new IOException("Could not confirm Palworld autosave. The server is still running.");
            await Task.Delay(500);
        }
    }

    void StartZomboid(){
        var child=server!;
        child.OutputDataReceived+=(_,e)=>{
            if(e.Data?.Contains("*** SERVER STARTED ***")==true)lobbyReady=child;
        };
        if(!File.Exists(Path.Combine(World,"db","PlayBound.db"))){
            var file=Path.Combine(World,"admin-password");
            if(!File.Exists(file))File.WriteAllText(file,Convert.ToHexString(RandomNumberGenerator.GetBytes(18)));
            var password=File.ReadAllText(file);
            if(password.Length!=36 || !password.All(Uri.IsHexDigit))throw new IOException("Invalid administrator password.");
            child.StandardInput.WriteLine(password);
            child.StandardInput.WriteLine(password);
        }
    }
}
