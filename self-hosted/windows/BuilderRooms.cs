using System.Diagnostics;
using System.IO.Compression;
using System.Security.Cryptography;

sealed partial record Strategy {
    string BlocksFolder => exe!.Split('/')[0];
    void StageBlocks(string temp){
        using var zip=File.OpenRead(Path.Combine(AppContext.BaseDirectory,"game","minetest-game.zip"));
        if(Convert.ToHexString(SHA256.HashData(zip))!=content!.sha256)
            throw new InvalidDataException("Minetest Game content failed verification.");
        zip.Position=0;
        var engine=Path.Combine(temp,BlocksFolder);
        var games=Directory.CreateDirectory(Path.Combine(engine,"games"));
        ZipFile.ExtractToDirectory(zip,games.FullName);
        Directory.Move(Path.Combine(games.FullName,content.folder),Path.Combine(games.FullName,"minetest_game"));
        // The portable build requires this directory even with read-only game files.
        Directory.CreateDirectory(Path.Combine(engine,"mod_data"));
    }
    static void StagePark(string temp){
        using var sequence=ZipFile.OpenRead(Path.Combine(temp,"data","sequence","openrct2.parkseq"));
        var park=sequence.GetEntry("Electric Fields by BIGAL.park")??throw new InvalidDataException("Missing starter park.");
        park.ExtractToFile(Path.Combine(temp,"start.park"));
    }
}

sealed partial class StrategyRoom {
    void LaunchKart(string dir){
        var exe=Path.Combine(dir,profile.exe!);
        var config=Path.Combine(World,"room.xml");
        File.WriteAllText(config,$"""
            <server-config version="6">
                <ipv6-connection value="false" />
                <wan-server value="false" />
                <server-name value="PlayBound-{Port}" />
                <server-port value="{Port}" />
                <server-max-players value="{Limit}" />
            </server-config>
            """);
        var info=new ProcessStartInfo(exe){
            WorkingDirectory=Path.GetDirectoryName(exe)!,UseShellExecute=false,CreateNoWindow=true,
            RedirectStandardOutput=true,RedirectStandardError=true
        };
        foreach(var arg in new[]{"--server-config="+config,"--lan-server=PlayBound-"+Port,
            "--port="+Port,"--no-graphics","--max-players="+Limit})info.ArgumentList.Add(arg);
        server=Process.Start(info)??throw new IOException("SuperTuxKart startup failed.");
        started=DateTime.UtcNow;
        server.BeginOutputReadLine();
        server.BeginErrorReadLine();
    }

    string ShutdownFlag => Path.Combine(Planet,"shutdown.flag");
    void LaunchBuilder(string dir){
        var info=new ProcessStartInfo(Path.Combine(dir,profile.exe!)){
            WorkingDirectory=World,UseShellExecute=false,CreateNoWindow=true,
            RedirectStandardInput=true,RedirectStandardOutput=true,RedirectStandardError=true
        };
        if(profile.Blocks){
            RecoverPlanet();
            var mod=Directory.CreateDirectory(Path.Combine(Planet,"worldmods","playbound"));
            File.Delete(ShutdownFlag);
            File.WriteAllText(Path.Combine(mod.FullName,"mod.conf"),"name = playbound\n");
            File.WriteAllText(Path.Combine(mod.FullName,"init.lua"),"""
                local signal = core.get_worldpath() .. "/shutdown.flag"
                local function check()
                    local file = io.open(signal, "r")
                    if file then
                        file:close()
                        core.request_shutdown("Server stopping", false, 0)
                    else
                        core.after(1, check)
                    end
                end
                core.after(1, check)
                """);
            var config=Path.Combine(World,"server.conf");
            File.WriteAllText(config,$"server_announce = false\nipv6_server = false\nenable_ipv6 = false\nmax_users = {Limit}\nsecure.enable_security = true\nserver_name = PlayBound Luanti {Port}\n");
            foreach(var arg in new[]{"--server","--config",config,"--port",Port.ToString(),"--world",Planet,
                "--gameid","minetest","--logfile",""})info.ArgumentList.Add(arg);
        } else {
            Directory.CreateDirectory(Path.Combine(World,"save"));
            var plugin=Directory.CreateDirectory(Path.Combine(World,"plugin"));
            // OpenRCT2 only reads interactive console input on a terminal. This
            // server-local plugin writes a scratch save and confirms each cycle.
            File.WriteAllText(Path.Combine(plugin.FullName,"PlayBound.js"),"""
                registerPlugin({name:"PlayBound",version:"1.0",authors:["PlayBound"],type:"local",licence:"MIT",targetApiVersion:77,main:function(){
                    context.setInterval(function(){
                        console.executeLegacy("save_park pending");
                        console.log("PlayBound park written");
                    },10000);
                }});
                """);
            File.WriteAllText(Path.Combine(World,"config.ini"),$"[general]\nautosave = 0\n[network]\nadvertise = false\nlisten_address = \"0.0.0.0\"\nmaxplayers = {Limit}\nserver_name = \"PlayBound {Port}\"\n");
            var park=File.Exists(Current)?Current:Path.Combine(dir,"start.park");
            foreach(var arg in new[]{"host",park,"--headless","--address","0.0.0.0","--port",Port.ToString(),
                "--user-data-path",World,"--openrct2-data-path",Path.Combine(dir,"data")})info.ArgumentList.Add(arg);
        }
        server=Process.Start(info)??throw new IOException("Server launch failed.");
        started=DateTime.UtcNow;
        if(profile.Park)server.OutputDataReceived+=(_,e)=>{
            if(e.Data?.Contains("PlayBound park written")==true)Volatile.Read(ref saving)?.TrySetResult();
        };
        server.BeginOutputReadLine();
        server.BeginErrorReadLine();
    }
    async Task StopBlocks(){
        File.WriteAllText(ShutdownFlag,"stop");
        using var deadline=new CancellationTokenSource(TimeSpan.FromSeconds(18));
        try { await server!.WaitForExitAsync(deadline.Token); }
        catch(OperationCanceledException){ throw new IOException("The world is still shutting down."); }
        if(server.ExitCode!=0)throw new IOException("Check the saved world before restarting.");
    }
    async Task SavePark(){
        var pending=Path.Combine(World,"save","pending.park");
        File.Delete(pending);
        var signal=new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        Volatile.Write(ref saving,signal);
        try {
            if(await Task.WhenAny(signal.Task,Task.Delay(18000))!=signal.Task ||
               !File.Exists(pending) || new FileInfo(pending).Length==0)
                throw new IOException("No confirmed park save. The previous park is intact.");
            File.Move(pending,Current,true);
        } finally { Volatile.Write(ref saving,null); }
    }
}

sealed partial class StrategyRoom {
    // TES3MP changes its working directory to the installation directory.
    // Its per-account OpenMW config points at the service's writable world.
    void LaunchTes(string dir) {
        var documents=Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments,
            Environment.SpecialFolderOption.Create);
        if(string.IsNullOrEmpty(documents))throw new IOException("TES3MP needs a service profile.");
        var config=Path.Combine(documents,"My Games","OpenMW","tes3mp-server.cfg");
        var marker="# PlayBound TES3MP "+World;
        var managed=File.Exists(config);
        const string prefix="# PlayBound TES3MP ";
        var owner=managed ? File.ReadLines(config).FirstOrDefault() : null;
        // A trial that was cut short leaves its config behind. Reuse it once its world is
        // gone, but not while its drive is only disconnected.
        var world=owner?.StartsWith(prefix,StringComparison.Ordinal)==true ? owner[prefix.Length..] : null;
        var orphaned=world!=null && Path.IsPathFullyQualified(world) &&
            Directory.Exists(Path.GetPathRoot(world)) && !Directory.Exists(world);
        if(managed && owner!=marker && !orphaned)
            throw new IOException("An existing TES3MP configuration belongs to another installation.");
        RecoverPlanet();
        if(!Directory.Exists(Planet)){
            var source=Path.Combine(dir,"server");
            var work=Planet+".new";
            if(Directory.Exists(work))Directory.Delete(work,true);
            Directory.CreateDirectory(work);
            foreach(var folder in Directory.EnumerateDirectories(source,"*",SearchOption.AllDirectories))
                Directory.CreateDirectory(Path.Combine(work,Path.GetRelativePath(source,folder)));
            foreach(var file in Directory.EnumerateFiles(source,"*",SearchOption.AllDirectories))
                File.Copy(file,Path.Combine(work,Path.GetRelativePath(source,file)));
            var luaFlag=System.Text.Json.JsonSerializer.Serialize(Path.GetRelativePath(dir,ShutdownFlag).Replace('\\','/'));
            File.AppendAllText(Path.Combine(work,"scripts","customScripts.lua"),"\n"+$$"""
                local shutdownTimer
                function PlayBoundStop()
                    local f = io.open({{luaFlag}}, "r")
                    if f then f:close() tes3mp.StopServer(0) return end
                    tes3mp.RestartTimer(shutdownTimer, 1000)
                end
                customEventHooks.registerHandler("OnServerPostInit", function()
                    shutdownTimer=tes3mp.CreateTimer("PlayBoundStop", 1000)
                    tes3mp.StartTimer(shutdownTimer)
                end)
                """+"\n");
            Directory.Move(work,Planet);
        }
        File.Delete(ShutdownFlag);
        if(!File.ReadAllText(Path.Combine(Planet,"scripts","customScripts.lua")).Contains("function PlayBoundStop()"))
            throw new IOException("TES3MP needs its PlayBound shutdown hook restored.");
        Directory.CreateDirectory(Path.GetDirectoryName(config)!);
        var temp=config+"."+Guid.NewGuid().ToString("N");
        File.WriteAllText(temp,$"{marker}\n[General]\nlocalAddress = 0.0.0.0\nport = {Port}\nmaximumPlayers = {Limit}\nhostname = PlayBound {Port}\nlogLevel = 1\npassword =\n"+
            $"[Plugins]\nhome = {Planet.Replace('\\','/')}\nplugins = serverCore.lua\n"+
            "[MasterServer]\nenabled = false\naddress = master.tes3mp.com\nport = 25561\nrate = 10000\n");
        File.Move(temp,config,managed);
        var info=new ProcessStartInfo(Path.Combine(dir,profile.exe!)){
            WorkingDirectory=dir,UseShellExecute=false,CreateNoWindow=true,
            RedirectStandardOutput=true,RedirectStandardError=true
        };
        server=Process.Start(info)??throw new IOException("TES3MP launch failed.");
        started=DateTime.UtcNow;
        server.BeginOutputReadLine();
        server.BeginErrorReadLine();
    }
}
