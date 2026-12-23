using System.Diagnostics;
using System.Text;
using System.Text.RegularExpressions;

sealed partial class StrategyRoom {
    internal static void StageAdditional(Strategy p,string temp,string root,bool trial){
        if(p.mod=="openfortress"){
            // Bind only to the import's verified VPKs. Never follow a player's gameinfo paths.
            var mod=Path.Combine(temp,"open_fortress");
            var template=File.ReadAllText(Path.Combine(mod,"gameinfo_template.txt"));
            var placeholders=new Regex(@"(?ms)^[ \t]*game[ \t]+""first"".*?^[ \t]*game[ \t]+""last""");
            if(placeholders.Count(template)!=1)throw new InvalidDataException("Unexpected Open Fortress search paths.");
            var paths="            game    |all_source_engine_paths|tf-base/tf/tf2_misc.vpk\n"+
                      "            game    |all_source_engine_paths|tf-base/tf";
            File.WriteAllText(Path.Combine(mod,"gameinfo.txt"),placeholders.Replace(template,paths));
            File.WriteAllText(Path.Combine(mod,"cfg","mapcycle.txt"),p.SourceMap+Environment.NewLine);
            File.WriteAllText(Path.Combine(temp,"steam_appid.txt"),"243750");
        }
        if(p.mod=="tf2classified")File.WriteAllText(Path.Combine(temp,"steam_appid.txt"),"3557020");
        if(p.mod is "ase" or "asa"){
            var saved=Path.Combine(temp,"ShooterGame","Saved");
            if(trial)Directory.CreateDirectory(saved);
            else Directory.CreateSymbolicLink(saved,Directory.CreateDirectory(Path.Combine(root,"state","strategy",p.mod,"Saved")).FullName);
        }
        if(p.mod is not ("rx" or "firestorm"))return;
        var game=Path.Combine(temp,"UDKGame");
        var config=Path.Combine(game,"Config");
        void Replace(string file,string pattern,string replacement){
            var path=Path.Combine(config,"Default"+file+".ini");
            var text=File.ReadAllText(path,Encoding.Latin1);
            var re=new Regex(pattern,RegexOptions.Multiline|RegexOptions.IgnoreCase);
            if(re.Count(text)!=1)throw new InvalidDataException("Unexpected Renegade X config in "+file);
            File.WriteAllText(path,re.Replace(text,replacement),Encoding.Latin1);
        }
        void Set(string file,string key,string value)=>Replace(file,"^"+key+@"=[^\r\n]*",key+"="+value);
        if(p.mod=="firestorm")Set("RenegadeX","bListed","false");
        Set("RenegadeX","bEnableRcon","False");
        Set("RenegadeX","bLogRcon","False");
        Replace("RenegadeX",@"^(\[RenX_Game\.Rx_Rcon_Out\]\r?\n)Address=[^\r\n]*\r?\nPort=[0-9]+","$1Address=\r\nPort=0");
        Set("Game","MaxPlayers","8");
        Set("Game","MaxSpectators","0");
        Set("Game","ServerName","PlayBound");
        // Firestorm uses fully compressed PCServer packages during startup.
        if(p.mod=="rx")Set("Engine","bSerializeStartupPackagesFromMemory","false");
        int port=p.port;
        Set("Engine","QueryPort",(port+2).ToString());
        Replace("Engine",@"^\[URL\]","[URL]\r\nPort="+port+"\r\nPeerPort="+(port+1));
        if(!trial){
            var state=Directory.CreateDirectory(Path.Combine(root,"state","strategy",p.mod)).FullName;
            var dest=Directory.CreateDirectory(Path.Combine(state,"Config")).FullName;
            // Only the unprivileged game service copies defaults into writable state.
            Directory.Move(config,Path.Combine(game,"StockConfig"));
            Directory.CreateSymbolicLink(config,dest);
            Directory.CreateSymbolicLink(Path.Combine(game,"Logs"),Directory.CreateDirectory(Path.Combine(state,"Logs")).FullName);
        }
    }

    [System.Runtime.InteropServices.DllImport("kernel32.dll")]
    static extern bool GenerateConsoleCtrlEvent(uint signal,uint group);
    [System.Runtime.InteropServices.DllImport("kernel32.dll")]
    static extern bool SetConsoleCtrlHandler(IntPtr handler,bool ignore);

    void InterruptArk(Process child){
        // ConPTY input bytes can be consumed as text by UE4. Only signal a console
        // shared by this process and the specific child we started.
        if(trialRoot!=null)FreeConsole();
        if(!AttachConsole(child.Id))throw new IOException("Could not attach to the private ARK console.");
        try {
            var ids=new int[2];
            if(GetConsoleProcessList(ids,2)!=2 || !ids.Contains(child.Id) || !ids.Contains(Environment.ProcessId) ||
               !SetConsoleCtrlHandler(IntPtr.Zero,true) || !GenerateConsoleCtrlEvent(0,0))
                throw new IOException("ARK did not accept a private shutdown signal.");
            // The ignore flag is inherited by subsequent children. Let the signal
            // finish before restoring it, so a restarted server still handles Ctrl+C.
            if(!child.WaitForExit(120000))throw new IOException("ARK is still saving. Try stopping it again.");
        } finally {
            SetConsoleCtrlHandler(IntPtr.Zero,false);
            FreeConsole();
        }
    }
    string[] AdditionalArguments(string dir,ProcessStartInfo info,string ip){
        if(profile.mod=="triplea"){
            info.WorkingDirectory=dir;
            info.Environment["BOT_NAME"]="Bot_PB_"+Port;
            info.Environment["BOT_PORT"]=Port.ToString();
            info.Environment["BOT_COMMENT"]="automated_host";
            info.Environment["BOT_LOBBY_URI"]="https://prod.triplea-game.org";
#if DEBUG
            if(trialRoot!=null)info.Environment["BOT_LOBBY_URI"]="http://127.0.0.1:39873";
#endif
            info.Environment["MAPS_FOLDER"]=Directory.CreateDirectory(Path.Combine(World,"downloadedMaps")).FullName;
            return ["-Duser.home="+World,"-Xmx512M","-Djava.awt.headless=true","-jar","bin/game-headless.jar",
                "-Ptriplea.server=true","-Ptriplea.server.password=","-Ptriplea.port="+Port];
        }
        info.WorkingDirectory=Path.GetDirectoryName(info.FileName)!;
        if(profile.mod is "rx" or "firestorm"){
            var game=Path.Combine(dir,"UDKGame");
            if(trialRoot==null){
                var config=Directory.CreateDirectory(Path.Combine(World,"Config")).FullName;
                // UDK otherwise reuses generated settings even after defaults change.
                foreach(var generated in Directory.EnumerateFiles(config,"UDK*.ini"))File.Delete(generated);
                foreach(var f in Directory.GetFiles(Path.Combine(game,"StockConfig")))
                    File.Copy(f,Path.Combine(config,Path.GetFileName(f)),true);
            }
            if(profile.mod=="firestorm")return ["server","CQ-Rift?MaxPlayers=8?bIsLanMatch=true",
                "-port="+Port,"-multihome="+ip,"-unattended","-nullrhi","-seekfreeloadingserver","-nosound","-nosplash","-log","-forcelogflush"];
            return ["server","CNC-Canyon?Game=RenX_Game.Rx_Game?MaxPlayers=8?bIsLanMatch=true",
                "-port="+Port,"-multihome="+ip,"-unattended","-nullrhi","-seekfreeloading","-nosound","-nosplash","-log"];
        }
        var saved=trialRoot==null?World:Path.Combine(dir,"ShooterGame");
        var cfg=Directory.CreateDirectory(Path.Combine(saved,"Saved","Config","WindowsServer")).FullName;
        var password=JoinPassword(home,profile.mod);
        File.WriteAllLines(Path.Combine(cfg,"GameUserSettings.ini"),["[ServerSettings]","RCONEnabled=False"]);
        string level=profile.mod=="asa"?"TheIsland_WP":"TheIsland";
        return [$"{level}?listen?SessionName=PlayBound?ServerPassword={password}?Port={Port}?QueryPort={Port+2}?MaxPlayers={Limit}?RCONEnabled=False",
            "-port="+Port,"-MultiHome="+ip,"-server","-log","-NoBattlEye","-unattended","-NoSound","-WinLiveMaxPlayers="+Limit];
    }
}
