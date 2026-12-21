using System.Diagnostics;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Text.Json;

sealed record Wheel(string name,string url,string sha256,long size) {
    internal string Archive => Path.Combine(AppContext.BaseDirectory,"game","pique-"+name+".whl");
    internal void Verify(Stream stream) {
        if(stream.Length!=size || !Convert.ToHexString(SHA256.HashData(stream)).Equals(sha256,StringComparison.OrdinalIgnoreCase))
            throw new InvalidDataException("Invalid OpenSpades dependency: "+name);
        stream.Position=0;
    }
}

sealed partial record Strategy {
    // Only cloud bootstrap calls this. The complete dependency list is inside
    // the signed agent. Never use pip or resolve dependencies on the host.
    internal static async Task FetchCloudWheels(){
        using var client=new HttpClient(new HttpClientHandler{AllowAutoRedirect=false}){
            Timeout=TimeSpan.FromMinutes(2), MaxResponseContentBufferSize=16*1024*1024
        };
        foreach(var item in Native.SelectMany(p=>p.wheels??[])){
            var uri=new Uri(item.url);
            if(uri.Scheme!="https" || uri.Host!="files.pythonhosted.org")
                throw new InvalidDataException("Unexpected wheel source.");
            var data=await client.GetByteArrayAsync(uri);
            using var input=new MemoryStream(data);
            item.Verify(input);
            var temp=item.Archive+"."+Guid.NewGuid().ToString("N");
            try {
                await File.WriteAllBytesAsync(temp,data);
                File.Move(temp,item.Archive,true);
            } finally { File.Delete(temp); }
        }
    }
    internal static string Site(string dir)=>Path.Combine(dir,"tools","Lib","site-packages");
    internal static string Generators(string dir)=>Path.Combine(Site(dir),"piqueserver","config","maps");
    bool HasSpades(string dir)=>File.Exists(Path.Combine(Site(dir),"enet.cp312-win_amd64.pyd")) &&
        File.Exists(Path.Combine(Site(dir),"piqueserver","__main__.py")) &&
        maps!.All(level=>File.Exists(Path.Combine(Generators(dir),level+".txt")));
    void StageSpades(string temp){
        foreach(var item in wheels!){
            using var input=File.OpenRead(item.Archive);
            item.Verify(input);
            ZipFile.ExtractToDirectory(input,Site(temp));
        }
    }
}

sealed partial class StrategyRoom {
    volatile Process? spadesReady;
    void LaunchSpades(string dir){
        var (map,players)=Match();
        var maps=Path.Combine(World,"maps");
        Directory.CreateDirectory(maps);
        // Generator files are Python code. Refresh from the verified engine,
        // and never accept a path or custom script from a room command.
        foreach(var level in profile.maps!)
            File.Copy(Path.Combine(Strategy.Generators(dir),level+".txt"),Path.Combine(maps,level+".txt"),true);
        var config=Path.Combine(World,"config.json");
        File.WriteAllText(config,JsonSerializer.Serialize(new {
            name="PlayBound "+Port, network_interface="0.0.0.0", port=Port,
            master=false, ip_getter="", release_notifications=false,
            max_players=players, game_mode="ctf", rotation=new[]{map},
            scripts=Array.Empty<string>(), status_server=new {enabled=false},
            bans=new {publish=false}, ssh=new {enabled=false}, irc=new {enabled=false}
        }));
        var info=new ProcessStartInfo(Path.Combine(dir,profile.exe!)){
            WorkingDirectory=World,UseShellExecute=false,CreateNoWindow=true,
            RedirectStandardOutput=true,RedirectStandardError=true
        };
        foreach(var arg in new[]{"-I","-B","-u","-m","piqueserver","-d",World,"-c",config})
            info.ArgumentList.Add(arg);
        var child=new Process{StartInfo=info};
        bool selected=false;
        child.ErrorDataReceived+=(_,e)=>{
            if(e.Data is not string line)return;
            if(line.Contains("[piqueserver.server#info] advancing to map '"+map+"'"))selected=true;
            if(selected && line.Contains("[piqueserver.map#info] Map loaded successfully."))spadesReady=child;
        };
        if(!child.Start())throw new IOException("OpenSpades launch failed.");
        server=child;
        started=DateTime.UtcNow;
        child.BeginOutputReadLine();
        child.BeginErrorReadLine();
    }
}
