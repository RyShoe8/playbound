using System.Diagnostics;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Text.Json;

sealed partial record Strategy {
    internal bool Reborn => mod=="battlefield-1943-reborn";
    internal bool Available(string root,string home) =>
        Installed(root) && (!Reborn || HasRebornData(Path.Combine(home,"strategy",mod)));
    internal static bool HasRebornData(string world){
        var data=Path.Combine(world,"game");
        var marker=new FileInfo(Path.Combine(data,"default.xex"));
        return marker.Exists && marker.Length>0 && File.Exists(Path.Combine(data,"dist","xenon","levels","levels-common-00.fbrb"));
    }
    // Only the machine administrator can supply this local file. There is
    // deliberately no remote upload, package path or URL in the command API.
    internal async Task ImportReborn(string root,string home,CancellationToken token){
        var source=Path.Combine(home,"battlefield-1943.zip");
        var world=Path.Combine(home,"strategy",mod);
        if(!Reborn || !File.Exists(source) || Directory.Exists(Path.Combine(world,"game")) || !Installed(root))return;
        var staging=Directory.CreateDirectory(Path.Combine(world,"import-"+Guid.NewGuid().ToString("N")));
        try {
            const string name="945CD965D6B2B2584A9C06CE16F38A075A6D390558";
            var input=Path.Combine(staging.FullName,name);
            using(var zip=ZipFile.OpenRead(source)){
                var entry=zip.GetEntry("5841097E/000D0000/"+name);
                if(entry?.Length!=586448896)throw new InvalidDataException("Expected the World XBLA package.");
                using var data=entry.Open();
                using var file=new FileStream(input,FileMode.CreateNew,FileAccess.ReadWrite,FileShare.None);
                await data.CopyToAsync(file,token);
                file.Position=0;
                if(file.Length!=entry.Length || Convert.ToHexString(await SHA256.HashDataAsync(file,token))!=
                    "36F96E27F65C10FB227EAF96E887887D4BCB983EE9E964E447339E19B5BB6550")
                    throw new InvalidDataException("The Battlefield 1943 package failed verification.");
            }
            var bin=Path.Combine(Folder(root),exe!.Split('/')[0],"bin");
            var info=new ProcessStartInfo(Path.Combine(bin,"bf1943.exe")){
                WorkingDirectory=bin,UseShellExecute=false,CreateNoWindow=true
            };
            foreach(var arg in new[]{"--server","--window_start=hidden","--install_game="+input,
                "--game_data_root="+Path.Combine(staging.FullName,"game"),"--user_data_root="+Path.Combine(staging.FullName,"user")})
                info.ArgumentList.Add(arg);
            using var timeout=CancellationTokenSource.CreateLinkedTokenSource(token);
            timeout.CancelAfter(TimeSpan.FromMinutes(3));
            using var child=Process.Start(info)??throw new IOException("Reborn importer did not start.");
            try { await child.WaitForExitAsync(timeout.Token); }
            catch(OperationCanceledException){if(!child.HasExited)child.Kill(true); throw;}
            if(child.ExitCode!=0 || !HasRebornData(staging.FullName))throw new IOException("Incomplete Battlefield 1943 import.");
            Directory.Move(Path.Combine(staging.FullName,"game"),Path.Combine(world,"game"));
        } finally { staging.Delete(true); }
    }
    internal bool RebornPackage(string dir){
        var root=Path.Combine(dir,exe!.Split('/')[0]);
        return new[]{"bin/bf1943.exe","server/manager.py","server/gmhost.py","server/plasma.py"}
            .All(relative=>File.Exists(Path.Combine(root,relative)));
    }
}

sealed partial class StrategyRoom {
    string RebornLog=>Path.Combine(World,"logs","server1");

    // Kill(true) waits for the manager only. Its relay and game processes
    // must also release their executable handles before a restart or repair.
    async Task WaitForRebornExit(){
        var root=profile.Folder(trialRoot??AppContext.BaseDirectory);
        var files=new[]{Path.Combine(root,profile.exe!),
            Path.Combine(root,profile.exe!.Split('/')[0],"bin","bf1943.exe")};
        for(int attempt=0;attempt<50;attempt++){
            try {
                foreach(var file in files){
                    using var probe=File.Open(file,FileMode.Open,FileAccess.Read,FileShare.None);
                }
                return;
            }catch(IOException){await Task.Delay(100);}
        }
        throw new IOException("The Reborn game process is still stopping.");
    }

    ProcessStartInfo RebornStart(string dir){
        if(!Strategy.HasRebornData(World))throw new InvalidDataException("Install your own Battlefield 1943 data on this host first.");
        var exe=Path.Combine(dir,profile.exe!);
        var root=Path.Combine(dir,profile.exe!.Split('/')[0]);
        var info=new ProcessStartInfo(exe){
            WorkingDirectory=root,UseShellExecute=false,CreateNoWindow=true,
            RedirectStandardInput=true,RedirectStandardOutput=true,RedirectStandardError=true
        };
        info.Environment["BF_SERVER_DATA"]=World;
        info.Environment["BF_SERVER_LOOPBACK_BASE"]="100";
        info.Environment["BF_SERVER_BACKEND_BIND"]="127.0.0.1";
        info.Environment["BF_SERVER_NO_HANDOVER"]="1";
        info.Environment["PYTHONDONTWRITEBYTECODE"]="1";
        foreach(var arg in new[]{"-I","server/manager.py","run","--no-browser"})info.ArgumentList.Add(arg);
        var cfg=new {version=3,lan_only=true,upnp=false,auto_update=false,web_remote=false,web_port=19300,
            servers=new[]{new {name="PlayBound Reborn "+Port,port=Port,listed=false,max_players=Limit,
                maps=profile.maps!.OrderByDescending(m=>m==MatchMap).ToArray()}}};
        var path=Path.Combine(World,"server.json");
        File.WriteAllText(path+".new",JsonSerializer.Serialize(cfg));
        File.Move(path+".new",path,true);
        return info;
    }

    (string map,int players,int bots)? RebornStatus(){
        try {
            var ids=File.ReadAllLines(Path.Combine(RebornLog,"pids.txt"));
            if(ids.Length!=2 || !int.TryParse(ids[0],out int game) || !int.TryParse(ids[1],out int host) ||
                !UdpBound(game,1003) || !UdpBound(host,Port))return null;
            var file=new FileInfo(Path.Combine(RebornLog,"status.json"));
            if(!file.Exists || file.Length>1048576 || file.LastWriteTimeUtc<started || file.LastWriteTimeUtc<DateTime.UtcNow.AddSeconds(-30))return null;
            using var doc=JsonDocument.Parse(File.ReadAllText(file.FullName));
            var value=doc.RootElement;
            if(value.GetProperty("state").GetString()!="registered" || !value.GetProperty("reachable_local").GetBoolean())return null;
            var map=value.GetProperty("map").GetString() switch {
                "Wake Island"=>"wake","Guadalcanal"=>"guadalcanal","Iwo Jima"=>"iwo","Coral Sea"=>"coral",_=>null};
            if(map==null)return null;
            return (map,value.GetProperty("players").GetInt32(),value.GetProperty("bots").GetInt32());
        }catch(Exception e)when(e is IOException or KeyNotFoundException or InvalidOperationException or JsonException or FormatException){return null;}
    }
}
