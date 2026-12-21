using System.Diagnostics;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Text.Json;

sealed partial record Strategy {
    bool HasStation(string dir)=>new[]{"Resources/Assemblies/Content.Server.dll","build.json",
        "dotnet/host/fxr/"+dotnet!.folder+"/hostfxr.dll","dotnet/shared/Microsoft.NETCore.App/"+dotnet.folder+"/System.Runtime.dll"}
        .All(file=>File.Exists(Path.Combine(dir,file)));
    void StageStation(string temp){
        using var archive=File.OpenRead(Path.Combine(AppContext.BaseDirectory,"game",mod+"-dotnet.zip"));
        if(Convert.ToHexString(SHA256.HashData(archive))!=dotnet!.sha256)
            throw new InvalidDataException("Unexpected station runtime.");
        archive.Position=0;
        ZipFile.ExtractToDirectory(archive,Path.Combine(temp,"dotnet"));
    }
}

sealed partial class StrategyRoom {
    void LaunchStation(string dir){
        RecoverPlanet();
        Directory.CreateDirectory(Planet);
        var config=Path.Combine(World,"station.toml");
        File.WriteAllText(config,"[hub]\nadvertise = false\n[console]\nloginlocal = false\n"+
            "[auth]\nmode = 1\nallowlocal = false\n[log]\nenabled = false\n");
        var info=new ProcessStartInfo(Path.Combine(dir,profile.exe!)){
            WorkingDirectory=dir,UseShellExecute=false,CreateNoWindow=true,
            RedirectStandardInput=true,RedirectStandardOutput=true,RedirectStandardError=true
        };
        info.Environment["DOTNET_ROOT_X64"]=info.Environment["DOTNET_ROOT"]=Path.Combine(dir,"dotnet");
        foreach(var arg in new[]{"--data-dir",Planet,"--config-file",config})info.ArgumentList.Add(arg);
        foreach(var value in new[]{"net.port="+Port,"status.bind=*:"+Port,"game.hostname=PlayBound "+Port,
            "net.max_connections="+Limit,"game.soft_max_players="+Limit,"log.path="+Path.Combine(World,"logs")}){
            info.ArgumentList.Add("--cvar");
            info.ArgumentList.Add(value);
        }
        server=Process.Start(info)??throw new IOException("Station launch failed.");
        started=DateTime.UtcNow;
        server.BeginOutputReadLine();
        server.BeginErrorReadLine();
    }

    static readonly HttpClient StationClient=new(new HttpClientHandler{
        UseProxy=false,AllowAutoRedirect=false,UseCookies=false
    }){MaxResponseContentBufferSize=16384};
    static string? TextField(JsonElement row,string key)=>
        row.ValueKind==JsonValueKind.Object && row.TryGetProperty(key,out var value) &&
        value.ValueKind==JsonValueKind.String ? value.GetString() : null;
    internal static int? StationStatus(JsonElement status,JsonElement info,int port,int limit){
        if(TextField(status,"name")!="PlayBound "+port ||
            !status.TryGetProperty("soft_max_players",out var cap) || cap.ValueKind!=JsonValueKind.Number ||
            !cap.TryGetInt32(out int max) || max!=limit ||
            !status.TryGetProperty("players",out var count) || count.ValueKind!=JsonValueKind.Number ||
            !count.TryGetInt32(out int players) || players<0 || players>limit ||
            info.ValueKind!=JsonValueKind.Object || !info.TryGetProperty("auth",out var auth) ||
            TextField(auth,"mode")!="Required" || string.IsNullOrWhiteSpace(TextField(auth,"public_key")) ||
            !info.TryGetProperty("build",out var build) || string.IsNullOrWhiteSpace(TextField(build,"engine_version")) ||
            string.IsNullOrWhiteSpace(TextField(build,"version")))return null;
        return players;
    }
    async Task<int?> StationPlayers(){
        using var deadline=new CancellationTokenSource(1000);
        string root="http://127.0.0.1:"+Port;
        try {
            using var status=JsonDocument.Parse(await StationClient.GetByteArrayAsync(root+"/status",deadline.Token));
            using var info=JsonDocument.Parse(await StationClient.GetByteArrayAsync(root+"/info",deadline.Token));
            return StationStatus(status.RootElement,info.RootElement,Port,Limit);
        }catch(Exception e) when(e is JsonException or HttpRequestException or OperationCanceledException){return null;}
    }
}
