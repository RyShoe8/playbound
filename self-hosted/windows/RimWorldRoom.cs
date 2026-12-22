using System.Diagnostics;
using System.IO.Compression;
using System.Text.Json.Nodes;

sealed partial class StrategyRoom {
    string Planet => Path.Combine(World,"planet");
    string Previous => Planet+".previous";
    void RecoverPlanet(){
        if(!Directory.Exists(Planet) && Directory.Exists(Previous))Directory.Move(Previous,Planet);
    }
    void LaunchPlanet(string dir){
        RecoverPlanet();
        var configs=Directory.CreateDirectory(Path.Combine(Planet,"Configs"));
        var file=Path.Combine(configs.FullName,"ServerConfig.json");
        var settings=File.Exists(file)?JsonNode.Parse(File.ReadAllText(file))!.AsObject():new JsonObject();
        settings["Name"]="PlayBound "+Port;
        settings["IP"]="0.0.0.0";
        settings["Port"]=Port;
        settings["MaxPlayers"]=Limit;
        settings["UseUPnP"]=false;
        settings["EnableServerBrowser"]=false;
        settings["EnableServerTelemetry"]=false;
        File.WriteAllText(file+".tmp",settings.ToJsonString());
        File.Move(file+".tmp",file,true);
        var info=new ProcessStartInfo(Path.Combine(dir,"RTServer.exe")){
            WorkingDirectory=Planet,UseShellExecute=false,CreateNoWindow=true,
            RedirectStandardInput=true,RedirectStandardOutput=true,RedirectStandardError=true
        };
        info.Environment["DOTNET_BUNDLE_EXTRACT_BASE_DIR"]=Path.Combine(World,"runtime");
        server=Process.Start(info)??throw new IOException("RimWorld Together startup failed.");
        started=DateTime.UtcNow;
        server.BeginOutputReadLine();
        server.BeginErrorReadLine();
    }
    void LaunchVeloren(string dir){
        RecoverPlanet();
        var cli=Directory.CreateDirectory(Path.Combine(Planet,"server-cli"));
        var settings=Directory.CreateDirectory(Path.Combine(Planet,"server","server_config"));
        File.WriteAllText(Path.Combine(cli.FullName,"settings.ron"),
            $"(web_address:\"127.0.0.1:{Port+1}\",shutdown_signals:[],update_shutdown_grace_period_secs:0,)");
        File.WriteAllText(Path.Combine(settings.FullName,"settings.ron"),
            $"(gameserver_protocols:[Tcp(address:\"0.0.0.0:{Port}\")],query_address:None,"+
            $"auth_server_address:Some(\"https://auth.veloren.net\"),max_players:{Limit},server_name:\"PlayBound {Port}\",)");
        var info=new ProcessStartInfo(Path.Combine(dir,profile.exe!)){
            WorkingDirectory=Planet,UseShellExecute=false,CreateNoWindow=true,
            RedirectStandardInput=true,RedirectStandardOutput=true,RedirectStandardError=true
        };
        info.Environment["VELOREN_USERDATA"]=Planet;
        info.Environment["VELOREN_ASSETS"]=Path.Combine(dir,"assets");
        server=Process.Start(info)??throw new IOException("Veloren launch failed.");
        started=DateTime.UtcNow;
        server.BeginOutputReadLine();
        server.BeginErrorReadLine();
    }
    async Task StopPlanet(){
        if(terminal!=null) terminal.SaveAndExit();
        else {
            await server!.StandardInput.WriteLineAsync(profile.Station?"shutdown":profile.Veloren?"shutdown graceful 0":"quit");
            await server.StandardInput.FlushAsync();
        }
        using var deadline=new CancellationTokenSource(TimeSpan.FromSeconds(20));
        try { await server!.WaitForExitAsync(deadline.Token); }
        catch(OperationCanceledException) { throw new IOException("Wait for the world to finish saving."); }
        if(profile.Station && server.ExitCode!=0)throw new IOException("Station shutdown failed.");
    }
    void PlanetSnapshot(string action){
        RecoverPlanet();
        if(action=="backup"){
            if(!File.Exists(Current))throw new IOException("Start the planet before backing up.");
            File.Delete(Snapshot+".tmp");
            ZipFile.CreateFromDirectory(Planet,Snapshot+".tmp",CompressionLevel.Fastest,false);
            File.Move(Snapshot+".tmp",Snapshot,true);
            return;
        }
        var temp=Planet+".staging";
        if(Directory.Exists(temp))Directory.Delete(temp,true);
        ZipFile.ExtractToDirectory(Snapshot,temp);
        if(!File.Exists(Path.Combine(temp,Path.GetRelativePath(Planet,Current))))throw new InvalidDataException("Invalid planet snapshot.");
        if(Directory.Exists(Previous))Directory.Delete(Previous,true);
        if(Directory.Exists(Planet))Directory.Move(Planet,Previous);
        try { Directory.Move(temp,Planet); }
        catch { RecoverPlanet(); throw; }
    }
}
