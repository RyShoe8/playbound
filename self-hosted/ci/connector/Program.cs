using System.IO.Pipes;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

// Run from a disposable copy of the compiled harness. The only input
// archive is the fixed package beside the harness. Never launch it here.
if(args is ["--check-staged", var trialId]){
    var trial=Strategy.Native.Single(p=>p.candidate && p.slug==trialId);
    var staging=Directory.CreateTempSubdirectory("pb-stage-");
    try {
        var dest=trial.Folder(staging.FullName);
        Directory.CreateDirectory(dest);
        var sentinel=Path.Combine(dest,"previous");
        File.WriteAllText(sentinel,"existing");
        try {
            using var install=new Strategy.Install();
            install.Stage(staging.FullName,trial:trial);
            if(!trial.Installed(staging.FullName) || File.Exists(sentinel))
                throw new Exception("Staged payload failed verification");
            var room=new StrategyRoom(trial,staging.FullName,false,staging.FullName);
            var command=room.CandidateStart(dest);
            if(!File.Exists(command.FileName) || !Directory.Exists(command.WorkingDirectory))
                throw new Exception("Invalid server paths");
        } finally {
            if(File.ReadAllText(sentinel)!="existing" || trial.Installed(staging.FullName))
                throw new Exception("Staging failed to preserve the original installation");
        }
        Console.WriteLine(trialId+" archive, launch paths and rollback passed.");
    } catch(Exception ex) when(ex is InvalidDataException or IOException) {
        Console.Error.WriteLine(ex.Message);
        Environment.ExitCode=1;
    } finally { staging.Delete(true); }
    return;
}
if(args is ["--probe-flightgear"]){
    await StrategyRoom.CheckRelay(5000);
    Console.WriteLine("FlightGear relayed both pilots' positions.");
    return;
}
var id = Guid.NewGuid();
Environment.SetEnvironmentVariable("PLAYBOUND_CLOUD_ID",id.ToString());
var tmp=Directory.CreateTempSubdirectory("pb-cloud-fixture-");
try {
    foreach(var trial in Strategy.Native.Where(p=>p.candidate)){
        var gameDir=Directory.CreateDirectory(Path.Combine(tmp.FullName,"game")).FullName;
        string evidence=trial.Evidence(tmp.FullName);
        File.WriteAllText(evidence,trial.Revision);
        if(trial.Qualified(tmp.FullName))throw new Exception("Missing trial archive accepted");
        File.WriteAllText(Path.Combine(gameDir,trial.Package),"synthetic archive");
        if(!trial.Qualified(tmp.FullName) || trial.Installed(tmp.FullName))
            throw new Exception("Selection and installation must be independent");
        File.WriteAllText(evidence,new string('0',trial.Revision.Length));
        if(trial.Qualified(tmp.FullName))throw new Exception("Stale trial evidence accepted");
        File.Delete(evidence);
        if(trial.Qualified(tmp.FullName))throw new Exception("Unselected trial accepted");
        var room=new StrategyRoom(trial,tmp.FullName,false);
        if(trial.Configurable)await room.Apply("configure",5);
        if(trial.Reborn){
            try{room.CandidateStart(tmp.FullName);throw new Exception("Reborn accepted missing owner data");}
            catch(InvalidDataException){}
            var data=Directory.CreateDirectory(Path.Combine(tmp.FullName,"strategy",trial.mod,"game"));
            File.WriteAllText(Path.Combine(data.FullName,"default.xex"),"fixture");
            if(Strategy.HasRebornData(data.Parent!.FullName))throw new Exception("Partial install accepted");
            var levels=Directory.CreateDirectory(Path.Combine(data.FullName,"dist","xenon","levels"));
            File.WriteAllText(Path.Combine(levels.FullName,"levels-common-00.fbrb"),"fixture");
            var rebornCommand=room.CandidateStart(tmp.FullName);
            var config=JsonSerializer.Deserialize<JsonElement>(File.ReadAllText(Path.Combine(data.Parent.FullName,"server.json")));
            var spec=config.GetProperty("servers")[0];
            if(!config.GetProperty("lan_only").GetBoolean() || config.GetProperty("web_remote").GetBoolean()
                || spec.GetProperty("listed").GetBoolean() || spec.GetProperty("max_players").GetInt32()!=5
                || spec.GetProperty("port").GetInt32()!=18300 || !rebornCommand.ArgumentList.Contains("--no-browser"))
                throw new Exception("Unexpected Reborn configuration");
            continue;
        }
        var info=room.CandidateStart(tmp.FullName);
        var argsList=info.ArgumentList;
        if(info.UseShellExecute || info.FileName!=Path.Combine(tmp.FullName,trial.exe!) ||
            !argsList.Any(a=>a.Contains(trial.mod switch {
                "0ad"=>"-autostart-host-players=5",
                "terraria"=>"-noupnp",
                "bombsquad"=>"--noninteractive",
                _=>trial.port.ToString()
            })))throw new Exception("Invalid command for "+trial.slug);
        var stateDir=Path.Combine(tmp.FullName,"strategy",trial.mod);
        if(trial.mod=="bombsquad"){
            var config=Path.Combine(stateDir,"config.toml");
            var lines=File.ReadAllLines(config);
            if(!argsList.Contains(config) || !lines.Contains("party_is_public = false") ||
                !lines.Contains("authenticate_clients = true") || !lines.Contains("port = 43210") ||
                !lines.Contains("session_max_players_override = 5") || !lines.Contains("max_party_size = 5"))
                throw new Exception("Incorrect BombSquad privacy, port or limit.");
        }
        if(trial.mod=="hypersomnia"){
            using var config=JsonDocument.Parse(File.ReadAllText(Path.Combine(stateDir,"user","conf.d","50-playbound.json")));
            var settings=config.RootElement;
            if(settings.GetProperty("server").GetProperty("arena").GetString()!=trial.maps![0] ||
                settings.GetProperty("server_start").GetProperty("slots").GetInt32()!=5)
                throw new Exception("Missing Hypersomnia map or slots");
        } else if(trial.maps!=null && !argsList.Any(a=>a.EndsWith(trial.maps[0])))
            throw new Exception("Missing default map");
        if(trial.lobby){
            try { await room.Apply("configure",5); throw new Exception("Lobby accepted configuration"); }
            catch(InvalidDataException){}
            continue;
        }
        if(trial.Persistent){
            string world;
            if(trial.mod is "freeciv" or "openttd"){
                bool civ=trial.mod=="freeciv";
                var settings=File.ReadAllLines(Path.Combine(stateDir,civ?"setup.serv":"server.cfg"));
                if(!settings.Contains(civ?"set maxplayers 5":"max_clients = 5"))
                    throw new Exception("Bad player limit for "+trial.slug);
                world=civ?Path.Combine(stateDir,"current.sav.zst"):Path.Combine(stateDir,"save","current.sav");
            } else {
                var config=File.ReadAllLines(argsList[1]);
                world=config.Single(s=>s.StartsWith("world="))[6..];
                if(!config.Contains("maxplayers=5") || !config.Contains("port=7777"))throw new Exception("Bad world settings");
            }
            File.WriteAllText(world,"saved world");
            await room.Apply("backup");
            File.WriteAllText(world,"later world");
            await room.Apply("restore");
            if(File.ReadAllText(world)!="saved world")throw new Exception("Bad world restore");
            if((trial.mod is "freeciv" or "openttd") && !room.CandidateStart(tmp.FullName).ArgumentList.Contains(world))
                throw new Exception("Restored world missing on restart");
        } else {
            await room.Apply("backup");
            await room.Apply("configure",3);
            if(JsonSerializer.SerializeToElement(await room.Apply("restore")).GetProperty("limit").GetInt32()!=5)
                throw new Exception("Bad trial settings restore");
        }
    }
    var stationStatus=JsonSerializer.SerializeToElement(new {name="PlayBound 1212",players=2,soft_max_players=6});
    var build=new {engine_version="283.1.3",version="test"};
    var stationInfo=JsonSerializer.SerializeToElement(new {auth=new {mode="Required",public_key="test"},build});
    var anonymous=JsonSerializer.SerializeToElement(new {auth=new {mode="Optional",public_key="test"},build});
    if(StrategyRoom.StationStatus(stationStatus,stationInfo,1212,6)!=2 ||
       StrategyRoom.StationStatus(stationStatus,stationInfo,1212,5)!=null ||
       StrategyRoom.StationStatus(stationStatus,stationInfo,1213,6)!=null ||
       StrategyRoom.StationStatus(stationStatus,anonymous,1212,6)!=null ||
       StrategyRoom.StationStatus(stationStatus,default,1212,6)!=null)
        throw new Exception("Invalid station readiness data");
    var wheel=new Wheel("sample","",Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(new byte[]{1,2,3})),3);
    using(var stream=new MemoryStream([1,2,3])){
        wheel.Verify(stream);
        if(stream.Position!=0)throw new Exception("Wheel extraction offset");
    }
    foreach(var bad in new byte[][]{[1,2],[1,2,4]}){
        try { wheel.Verify(new MemoryStream(bad));throw new Exception("Damaged wheel accepted"); }
        catch(InvalidDataException){}
    }
    var cube=new StrategyRoom(Strategy.Native.Single(p=>p.Cube),tmp.FullName,true);
    await cube.Apply("configure",9);
    await cube.Apply("backup");
    await cube.Apply("configure",6);
    var cubeRestore=JsonSerializer.SerializeToElement(await cube.Apply("restore"));
    if(cubeRestore.GetProperty("limit").GetInt32()!=9 || cubeRestore.GetProperty("worldReady").GetBoolean())
        throw new Exception("Invalid rotation backup");
    var packet=System.Text.Encoding.Latin1.GetBytes("\u00ff\u00ff\u00ff\u00ffinfoResponse\n\\challenge\\id\\gamename\\unv\\mapname\\chasm\\sv_maxclients\\6\\clients\\4\\bots\\1");
    if(StrategyRoom.ParseDaemon(packet,"id","chasm",6)!=(3,1) ||
       StrategyRoom.ParseDaemon(packet,"id","chasm",5)!=null ||
       StrategyRoom.ParseDaemon(packet,"other","chasm",6)!=null ||
       StrategyRoom.ParseDaemon(packet,"id","plat23",6)!=null ||
       StrategyRoom.ParseDaemon(packet[..^2],"id","chasm",6)!=null)
        throw new Exception("Wrong challenge, map, limit or player count");
    var eclipsePacket=Convert.FromHexString("070809000f80f50004008058020700806f1d00020000004000007269667400506c6179426f756e64203238383031006d617374657200");
    if(StrategyRoom.ParseEclipse(eclipsePacket,[7,8,9],"rift",6,28801)!=(0,0) ||
       StrategyRoom.ParseEclipse(eclipsePacket,[7,8,8],"rift",6,28801)!=null ||
       StrategyRoom.ParseEclipse(eclipsePacket,[7,8,9],"other",6,28801)!=null ||
       StrategyRoom.ParseEclipse(eclipsePacket,[7,8,9],"rift",7,28801)!=null ||
       StrategyRoom.ParseEclipse(eclipsePacket[..18],[7,8,9],"rift",6,28801)!=null)
        throw new Exception("Red Eclipse query validation failed.");
    var daemon=Strategy.Native.Single(p=>p.Unvanquished);
    if(daemon.Persistent || daemon.Present(Path.Combine(tmp.FullName,"missing")))
        throw new Exception("A match has no persistent world");
    foreach (var family in new[]{2,23}) {
        var stride=family==2?24:56;
        var table=new byte[4+stride*2];
        BitConverter.GetBytes(2).CopyTo(table,0);
        var port=4+stride+(family==2?8:20);
        table[port]=8;
        table[port+1]=52;
        BitConverter.GetBytes(4567).CopyTo(table,table.Length-4);
        if(!StrategyRoom.ContainsListener(table,family,4567,2100) ||
           StrategyRoom.ContainsListener(table,family,4568,2100) ||
           StrategyRoom.ContainsListener(table,family,4567,2101) ||
           StrategyRoom.ContainsListener(table[..^1],family,4567,2100))
            throw new Exception("Unexpected TCP owner or port");
    }
    var profile=Strategy.Native.Single(p=>p.Warzone);
    var match=new StrategyRoom(profile,tmp.FullName,true);
    await match.Apply("configure",8);
    await match.Apply("backup");
    await match.Apply("configure",4);
    var restored=JsonSerializer.SerializeToElement(await match.Apply("restore"));
    if(restored.GetProperty("limit").GetInt32()!=8 || restored.GetProperty("savedMap").GetString()!=profile.maps![0])
        throw new Exception("Match restore failed");
    foreach(var invalid in new (string op,int? limit,string? map)[]{
        ("configure",9,null),("configure",1,null),("start",null,"../invalid"),("map",null,profile.maps[0])}){
        try {
            await match.Apply(invalid.op,invalid.limit,invalid.map);
            throw new Exception("Invalid match operation accepted");
        } catch(InvalidDataException) {}
    }
    if(CloudConnector.IdleCores(250,1000,8)!=2 || CloudConnector.IdleCores(1200,1000,8)!=8 || CloudConnector.IdleCores(0,0,8)!=null)
        throw new Exception("Wrong idle core count");
    using var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(15));
    var fake=new Gateway(id);
    using var client=new HttpClient(fake);
    var pipeId="offline-"+id;
    using var pipe=new NamedPipeServerStream("PlayBound.NativePilot."+pipeId,PipeDirection.InOut,1,
        PipeTransmissionMode.Byte,PipeOptions.Asynchronous);
    var poll=new CloudConnector(client).Poll(tmp.FullName,pipeId,deadline.Token);
    await pipe.WaitForConnectionAsync(deadline.Token);
    using var reader=new StreamReader(pipe);
    var command=await reader.ReadLineAsync(deadline.Token);
    if (command!="{\"action\":\"restart\",\"map\":\"oa_dm3\"}") throw new Exception("Wrong pipe operation");
    await pipe.WriteAsync("{\"limit\":16,\"backup\":false,\"savedMap\":\"oa_dm3\",\"rooms\":[{\"port\":27960,\"state\":\"online\",\"map\":\"oa_dm3\",\"players\":1}]}\n"u8.ToArray(),deadline.Token);
    await poll;
    if(fake.Acks!=2 || fake.Claims!=1)throw new Exception("Cloud job replay failed");
    Console.WriteLine("Windows offline claim, poll, pipe, duplicate restart, ack and revocation passed.");
}finally{tmp.Delete(true);}

sealed class Gateway(Guid id) : HttpMessageHandler {
    public int Acks,Claims;
    readonly Guid job=Guid.NewGuid();
    string? identity;
    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage r,CancellationToken cancel){
        var payload=await r.Content!.ReadFromJsonAsync<JsonElement>(cancel);
        if(payload.GetProperty("id").GetGuid()!=id)throw new InvalidOperationException();
        var key=r.Headers.Authorization!.Parameter!;
        var op=payload.GetProperty("op").GetString();
        if(op=="cloud"){
            if (key.Length!=64) throw new InvalidOperationException();
            identity=key;
            Claims++;
            return Ok(new{id});
        }
        if(op=="poll" && key==identity){
            var capabilities=payload.GetProperty("capabilities");
            var games=capabilities.GetProperty("games").EnumerateArray().Select(g=>g.GetString());
            if(!games.SequenceEqual(new[]{"openarena"}) || capabilities.GetProperty("basePort").GetInt32()!=27960)
                throw new Exception("Unexpected games or port on an empty cloud host");
            if(capabilities.GetProperty("diskTotal").GetInt64()<capabilities.GetProperty("free").GetInt64()
                || capabilities.EnumerateObject().Any(p=>p.Value.ValueKind==JsonValueKind.Null))
                throw new Exception("Invalid machine resources");
            if(Acks==2)return new(HttpStatusCode.Forbidden);
            return Ok(new{job=new{key=job,lease=new string('a',64),payload=new{action="restart",map="oa_dm3"}}});
        }
        if(op!="ack" || key!=new string('a',64) || !payload.GetProperty("ok").GetBoolean()
            || payload.GetProperty("key").GetGuid()!=job || payload.GetProperty("output").GetProperty("players").GetInt32()!=1)
            throw new InvalidOperationException();
        Acks++;
        return Ok(new{ok=true});
    }
    static HttpResponseMessage Ok(object value)=>new(HttpStatusCode.OK){Content=JsonContent.Create(value)};
}
