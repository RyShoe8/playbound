using System.Diagnostics;
using System.IO.Compression;
using System.Reflection;
using System.Text.Json;
using System.Text.Json.Nodes;

sealed partial record Strategy {
#if DEBUG
    // An operator can pin a reviewed build when compiling an isolated test service.
    // Nothing read from a room, command line or the imported game supplies this value.
    static string ReviewPin(string game) {
        var value=typeof(Strategy).Assembly.GetCustomAttributes<AssemblyMetadataAttribute>()
            .SingleOrDefault(a=>a.Key=="Review"+game)?.Value;
        return value is {Length:64} && value.All(Uri.IsHexDigit) ? value.ToUpperInvariant() : "";
    }
#endif
}

static partial class OwnerPackages {
    internal static void CheckDedicatedFiles(string mod,string[] files){
        string[] required=mod switch {
            "factorio"=>["bin/x64/factorio.exe","data/core/info.json","data/base/info.json","data/server-settings.example.json"],
            "arma3"=>["arma3server_x64.exe","addons/missions_f.pbo","dta/bin.pbo","steam_api64.dll","battleye/beserver_x64.dll"],
            "cs2"=>["game/bin/win64/cs2.exe","game/csgo/bin/win64/server.dll","game/csgo/gameinfo.gi",
                "game/csgo/pak01_dir.vpk","game/csgo/maps/de_dust2.vpk"],
            _=>[]
        };
        if(required.Length==0)return;
        var set=files.ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach(var path in required)if(!set.Contains(path))
            throw new InvalidDataException("Missing "+path+". Select a complete, clean Windows installation.");
        if(mod=="arma3" && !files.Any(path=>path.EndsWith(".bikey",StringComparison.OrdinalIgnoreCase)))
            throw new InvalidDataException("The Arma 3 server is missing its public addon keys.");
    }
}

sealed partial class StrategyRoom {
    string FactorioSave => Path.Combine(World,"saves","playbound.zip");
    string[] DedicatedArguments(string dir,string ip){
        string password=JoinPassword(home,profile.mod);
        switch(profile.mod){
            case "arma3":
                var cfg=Path.Combine(World,"server.cfg");
                File.WriteAllLines(cfg,[
                    "hostname=\"PlayBound\";", "password=\""+password+"\";", "maxPlayers="+Limit+";",
                    "verifySignatures=2;", "BattlEye=1;", "persistent=0;", "disableVoN=1;",
                    "class Missions { class PlayBound { template=\"MP_COOP_m01.Stratis\"; difficulty=\"Regular\"; }; };"
                ]);
                return ["-ip="+ip,"-port="+Port,"-config="+cfg,"-profiles="+World,"-name=server",
                    "-noSound","-noSplash","-world=empty"];
            case "cs2":
                // Use a separate config in the staged game, never the owner's Steam installation.
                var config=Directory.CreateDirectory(Path.Combine(dir,"game","csgo","cfg")).FullName;
                File.WriteAllLines(Path.Combine(config,"playbound.cfg"),[
                    "hostname \"PlayBound\"","sv_lan 1","sv_password \""+password+"\"","rcon_password \"\"","bot_quota 0"
                ]);
                return ["-dedicated","-console","-strictportbind","-nomaster","-ip",ip,"-port",Port.ToString(),
                    "-maxplayers",Limit.ToString(),"+sv_lan","1","+game_type","0","+game_mode","0",
                    "+exec","playbound.cfg","+map","de_dust2"];
            case "factorio":
                var ini=Path.Combine(World,"config.ini");
                File.WriteAllLines(ini,["[path]","read-data="+Path.Combine(dir,"data"),"write-data="+World]);
                var mods=Directory.CreateDirectory(Path.Combine(World,"mods")).FullName;
                File.WriteAllText(Path.Combine(mods,"mod-list.json"),JsonSerializer.Serialize(new {mods=new[]{new {name="base",enabled=true}}}));
                var options=JsonNode.Parse(File.ReadAllText(Path.Combine(dir,"data","server-settings.example.json")))!.AsObject();
                options["name"]="PlayBound";
                options["max_players"]=Limit;
                options["visibility"]=new JsonObject{["public"]=false,["lan"]=false};
                options["require_user_verification"]=true;
                options["game_password"]=password;
                foreach(var key in new[]{"username","password","token"})options[key]="";
                var settings=Path.Combine(World,"server-settings.json");
                File.WriteAllText(settings,options.ToJsonString());
                Directory.CreateDirectory(Path.GetDirectoryName(FactorioSave)!);
                return ["-c",ini,"--mod-directory",mods,"--start-server",FactorioSave,"--server-settings",settings,
                    "--bind",ip,"--port",Port.ToString()];
            default:throw new InvalidDataException("Unknown Windows dedicated package.");
        }
    }

    static void AssertFactorioSave(string path){
        using var archive=ZipFile.OpenRead(path);
        if(!archive.Entries.Any(e=>e.Length>0 && (e.Name=="level.dat" || e.Name=="level.dat0")))
            throw new IOException("Factorio did not create a usable world.");
    }
    void PrepareFactorioWorld(ProcessStartInfo start){
        if(File.Exists(FactorioSave)){AssertFactorioSave(FactorioSave);return;}
        var temp=Path.Combine(World,"new-"+Guid.NewGuid().ToString("N")+".zip");
        try{
            var create=new ProcessStartInfo(start.FileName){WorkingDirectory=start.WorkingDirectory,
                UseShellExecute=false,CreateNoWindow=true,WindowStyle=ProcessWindowStyle.Hidden,
                ArgumentList={"-c",Path.Combine(World,"config.ini"),"--mod-directory",Path.Combine(World,"mods"),"--create",temp}};
            using var job=Process.Start(create)??throw new IOException("Cannot create the Factorio world.");
            if(!job.WaitForExit(120000)){
                job.Kill(true);
                job.WaitForExit(5000);
                throw new IOException("Factorio world creation timed out.");
            }
            if(job.ExitCode!=0)throw new IOException("Factorio failed to create a world.");
            AssertFactorioSave(temp);
            File.Move(temp,FactorioSave);
        }finally{File.Delete(temp);}
    }

    string ArkWorld => Path.Combine(trialRoot==null?World:Path.Combine(profile.Folder(trialRoot),"ShooterGame"),"Saved");
    string ArkLog => Path.Combine(ArkWorld,"Logs","ShooterGame.log");
    string ArkIsland => profile.mod=="asa" ? Path.Combine(ArkWorld,"SavedArks","TheIsland_WP","TheIsland_WP.ark")
                                         : Path.Combine(ArkWorld,"SavedArks","TheIsland.ark");

    bool AscendedReady(Process child){
        if(lobbyReady==child)return true;
        try{
            using var log=new FileStream(ArkLog,FileMode.Open,FileAccess.Read,FileShare.ReadWrite|FileShare.Delete);
            using var reader=new StreamReader(log);
            while(reader.ReadLine() is string line){
                if(!line.Contains("Server has completed startup and is now advertising for join",StringComparison.OrdinalIgnoreCase))continue;
                lobbyReady=child;
                return true;
            }
        }catch(IOException){}
        return false;
    }
}
