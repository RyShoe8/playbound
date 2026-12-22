using System.IO.Pipes;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text.Json;

// Enabled by cloud installation or explicit Forge pairing. A lost ack can be resent
// without repeating a restart, even after a service restart.
sealed class CloudConnector(HttpClient client) {
    [System.Runtime.InteropServices.DllImport("kernel32.dll")]
    static extern bool GlobalMemoryStatusEx(ref Memory memory);
    [System.Runtime.InteropServices.StructLayout(System.Runtime.InteropServices.LayoutKind.Sequential)]
    struct Memory {
        public uint length,load;
        public ulong total,available,totalPage,freePage,totalVirtual,freeVirtual,extended;
    }
    static (int available,int total) MemoryMB() {
        Memory memory=new(){length=(uint)System.Runtime.InteropServices.Marshal.SizeOf<Memory>()};
        return OperatingSystem.IsWindows()&&GlobalMemoryStatusEx(ref memory)
            ?((int)(memory.available/1048576),(int)(memory.total/1048576)):(0,0);
    }
    [System.Runtime.InteropServices.DllImport("kernel32.dll")]
    static extern bool GetSystemTimes(out long idle,out long kernel,out long user);
    (long idle,long total)? lastTimes;
    // Idle cores averaged since the previous poll. Windows counts idle time inside kernel time.
    double? IdleCores() {
        if(!OperatingSystem.IsWindows()||!GetSystemTimes(out var idle,out var kernel,out var user)){lastTimes=null;return null;}
        var last=lastTimes;
        lastTimes=(idle,kernel+user);
        return last is {} l?IdleCores(idle-l.idle,kernel+user-l.total,Environment.ProcessorCount):null;
    }
    public static double? IdleCores(long idle,long total,int cores)
        => total>0?Math.Round(Math.Clamp((double)idle/total,0,1)*cores,2):null;

    // The gateway refuses null values, so leave out anything this machine can't measure.
    Dictionary<string,object> Capabilities(string home,bool forge) {
        var memory=MemoryMB();
        var drive=new DriveInfo(Path.GetPathRoot(home)!);
        var info=new Dictionary<string,object> {
            ["system"]="windows",["cores"]=Environment.ProcessorCount,["availableMB"]=memory.available,["settingsV1"]=true,
            ["games"]=new[]{"openarena","teeworlds","teeworlds:ddnet"}.Where(g=>g=="openarena" || File.Exists(Path.Combine(AppContext.BaseDirectory,"game",g=="teeworlds"?"teeworlds_srv.exe":@"ddnet\DDNet-Server.exe"))).Concat(Strategy.All.Where(p=>p.Available(AppContext.BaseDirectory,home)).Select(p=>p.slug)).ToArray(),
            ["rooms"]=1,["free"]=drive.AvailableFreeSpace,["diskTotal"]=drive.TotalSize,
            ["basePort"]=forge?27969:27960
        };
        if(memory.total>0)info["totalMB"]=memory.total;
        if(IdleCores() is {} idle)info["idleCores"]=idle;
        return info;
    }
    const string Url = "https://playbound.club/api/hosting/self-hosted/agent";
    static readonly HttpClient outbound = new(new HttpClientHandler { AllowAutoRedirect=false }) {
        Timeout=TimeSpan.FromSeconds(12), MaxResponseContentBufferSize=16384
    };

    async Task<JsonElement> Send(string key, object body, CancellationToken token) {
        using var request = new HttpRequestMessage(HttpMethod.Post,Url) { Content=JsonContent.Create(body) };
        request.Headers.Authorization=new("Bearer",key);
        using var response=await client.SendAsync(request,token);
        response.EnsureSuccessStatusCode();
        return await response.Content.ReadFromJsonAsync<JsonElement>(token);
    }

    static async Task<object> Apply(string home, string sid, Guid key, JsonElement input,CancellationToken token) {
        var action=input.GetProperty("action").GetString();
        if(action is not ("status" or "start" or "restart" or "stop" or "map" or "configure" or "backup" or "restore")) throw new InvalidDataException();
        var game=input.TryGetProperty("game",out var g)?g.GetString():"openarena";
        var profile=Strategy.All.FirstOrDefault(p=>p.slug==game && p.Available(AppContext.BaseDirectory,home));
        var strategy=profile!=null;
        if((!strategy && game is not ("openarena" or "teeworlds" or "teeworlds:ddnet")) || (input.TryGetProperty("room",out var roomId)&&roomId.GetInt32()!=1)) throw new InvalidDataException();
        int? limit=action=="configure"?input.GetProperty("limit").GetInt32():null;
        var map=input.TryGetProperty("map",out var m)?m.GetString():null;
        if(action=="map" && map==null) throw new InvalidDataException();
        var ledger=Path.Combine(home,"last-command");
        var done=Path.Combine(home,"last-result");
        if(action!="status" && File.Exists(ledger) && File.ReadAllText(ledger)==key.ToString()) {
            var previous=JsonSerializer.Deserialize<JsonElement>(File.ReadAllText(done));
            if(previous.GetProperty("key").GetGuid()!=key)throw new IOException("Interrupted operation");
            return previous.GetProperty("output");
        }
        using var pipe=new NamedPipeClientStream(".", "PlayBound.NativePilot."+sid, PipeDirection.InOut, PipeOptions.Asynchronous);
        using var timeout=CancellationTokenSource.CreateLinkedTokenSource(token);
        timeout.CancelAfter(28000);
        await pipe.ConnectAsync(timeout.Token);
        if(action!="status") {
            File.WriteAllText(ledger+".tmp",key.ToString());
            File.Move(ledger+".tmp",ledger,true);
        }
        await pipe.WriteAsync(System.Text.Encoding.UTF8.GetBytes((game!="openarena"?JsonSerializer.Serialize(new{action,map,limit,game}):limit.HasValue?JsonSerializer.Serialize(new{action,map,limit}):JsonSerializer.Serialize(new{action,map}))+"\n"),timeout.Token);
        using var reader=new StreamReader(pipe);
        using var result=JsonDocument.Parse(await reader.ReadLineAsync(timeout.Token)??"");
        var room=result.RootElement.GetProperty("rooms")[0];
        var state=room.GetProperty("state").GetString();
        object output=strategy ? new {
            port=room.GetProperty("port").GetInt32(), online=state=="online",
            map=(string?)null,players=(int?)null,bots=(int?)null,backup=false,
            free=new DriveInfo(Path.GetPathRoot(home)!).AvailableFreeSpace
        } : new {
            limit=result.RootElement.GetProperty("limit").GetInt32(),
            savedMap=result.RootElement.GetProperty("savedMap").GetString(),
            backup=result.RootElement.GetProperty("backup").GetBoolean(),
            port=room.GetProperty("port").GetInt32(),
            online=room.GetProperty("state").GetString()=="online",
            map=room.GetProperty("map").GetString(),
            players=room.GetProperty("players").Deserialize<int?>(),bots=game!="openarena"?(int?)null:0,
            free=new DriveInfo(Path.GetPathRoot(home)!).AvailableFreeSpace
        };
        if(strategy && (profile?.Configurable==true || state is "starting" or "failed")){
            var fields=JsonSerializer.SerializeToElement(output).Deserialize<Dictionary<string,object>>()!;
            if(state is "starting" or "failed")fields["phase"]=state;
            if(profile?.Configurable==true){
                foreach(var field in new[]{"limit","backup","worldReady"})fields[field]=result.RootElement.GetProperty(field).Clone();
                if(profile.maps!=null){
                    fields["savedMap"]=result.RootElement.GetProperty("savedMap").Clone();
                    if(state=="online"){
                        foreach(var field in new[]{"map","players","bots"}) fields[field]=room.GetProperty(field).Clone();
                    }
                }else if(state=="online"){
                    fields["map"]=profile.SettingsOnly?"default":"world";
                    if(profile.Station)fields["players"]=room.GetProperty("players").Clone();
                }
            }
            output=fields;
        }
        if(action!="status") {
            File.WriteAllText(done+".tmp",JsonSerializer.Serialize(new{key,output}));
            File.Move(done+".tmp",done,true);
        }
        return output;
    }

    public static Task Run(string home,string sid,CancellationToken token) => new CloudConnector(outbound).Poll(home,sid,token);

    public static async Task<Guid> Pair(string home,string ticket,CancellationToken token) {
        if (ticket.Length!=64 || !ticket.All(Uri.IsHexDigit)) throw new InvalidDataException();
        var file=Path.Combine(home,"machine.key");
        if(!File.Exists(file)){
            File.WriteAllText(file+".tmp",Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(32)));
            File.Move(file+".tmp",file);
        }
        var connector=new CloudConnector(outbound);
        var payload=new {op="pair",name=Environment.MachineName,identity=File.ReadAllText(file)};
        JsonElement response;
        try { response=await connector.Send(ticket,payload,token); }
        catch(HttpRequestException ex) when(ex.StatusCode==null|| (int)ex.StatusCode>=500) {
            await Task.Delay(1000,token);
            response=await connector.Send(ticket,new{payload.op,payload.name,payload.identity,recover=true},token);
        }
        var id=response.GetProperty("id").GetGuid();
        var link=Path.Combine(home,"paired.id");
        File.WriteAllText(link+".tmp",id.ToString());
        File.Move(link+".tmp",link,true);
        return id;
    }

    public static Task RunForge(string home,string sid,Guid id,CancellationToken token)
        => new CloudConnector(outbound).Poll(home,sid,token,id);

    public async Task Poll(string home,string sid,CancellationToken token,Guid? local=null) {
        var id=local??Guid.Parse(Environment.GetEnvironmentVariable("PLAYBOUND_CLOUD_ID")!);
        var file=Path.Combine(home,"machine.key");
        var delay=1;
        var pairedPath=Path.Combine(home,"paired.id");
        bool paired=File.Exists(file) && File.Exists(pairedPath) && File.ReadAllText(pairedPath)==id.ToString();
        var expires=DateTime.UtcNow.AddMinutes(30);
        while(!token.IsCancellationRequested) {
            try {
                if(!File.Exists(file)) {
                    File.WriteAllText(file+".tmp",Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(32)));
                    File.Move(file+".tmp",file);
                }
                var credential=File.ReadAllText(file);
                if(local.HasValue && !paired)return;
                if(!paired) {
                    if(DateTime.UtcNow >= expires) return;
                    var enrolled=await Send(credential,new {op="cloud",id},token);
                    if(enrolled.GetProperty("id").GetGuid()!=id) throw new InvalidDataException();
                    File.WriteAllText(pairedPath,id.ToString());
                    paired=true;
                }
                var job=(await Send(credential,new {op="poll",id,capabilities=Capabilities(home,local.HasValue)},token)).GetProperty("job");
                delay=Math.Min(12,delay+1);
                if(job.ValueKind==JsonValueKind.Object) {
                    var key=job.GetProperty("key").GetGuid();
                    object? output=null;
                    try { output=await Apply(home,sid,key,job.GetProperty("payload"),token); }
                    catch(Exception) when (!token.IsCancellationRequested) { }
                    try { await Send(job.GetProperty("lease").GetString()!,output==null
                        ? new {op="ack",id,key,ok=false}
                        : new {op="ack",id,key,ok=true,output},token); }
                    catch(HttpRequestException error) when ((int?)error.StatusCode==403) { /* Expired job lease. */ }
                    delay=1;
                }
            } catch (HttpRequestException e) when (paired && (int?)e.StatusCode is 401 or 403) {
                return;
            } catch(Exception) when (!token.IsCancellationRequested) { delay=Math.Min(delay*2,30); }
            await Task.Delay(TimeSpan.FromSeconds(delay),token);
        }
    }
}
