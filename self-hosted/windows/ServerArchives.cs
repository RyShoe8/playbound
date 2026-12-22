using System.Diagnostics;
using System.Security.Cryptography;

sealed record PrivateRuntime(string sha256);
sealed record Extractor(string sha256,string console,string library);

sealed partial record Strategy {
    static bool HasCube(string dir)=>new[]{"bin_win32/SDL2.dll","bin_win32/zlib1.dll",
        "config/maprot.cfg","packages/maps/official/ac_africa.cgz"}.All(file=>File.Exists(Path.Combine(dir,file)));

    static void ExtractCommand(string cwd,string exe,params string[] args){
        var info=new ProcessStartInfo(exe){UseShellExecute=false,WorkingDirectory=cwd,CreateNoWindow=true};
        foreach(var arg in args)info.ArgumentList.Add(arg);
        using var tool=Process.Start(info)??throw new IOException("Server archive reader unavailable.");
        if(!tool.WaitForExit(120000)){
            tool.Kill(true);
            throw new IOException("Server extraction timed out.");
        }
        if(tool.ExitCode!=0)throw new IOException("Server extraction failed.");
    }

    static void CheckReader(string file,string expected){
        using var stream=File.OpenRead(file);
        if(Convert.ToHexString(SHA256.HashData(stream))!=expected)
            throw new InvalidDataException("Invalid server archive reader.");
    }

    static bool HasRace(string dir)=>new[]{"srb2.srb","maps.kart","gfx.kart","chars.kart","bonuschars.kart",
        "textures.kart","sounds.kart","music.kart","SDL2.dll","SDL2_mixer.dll"}.All(file=>File.Exists(Path.Combine(dir,file)));

    // Read only the managed assemblies, VC runtime and license from the
    // pinned Microsoft package. No global XNA setup or registry changes.
    internal static Dictionary<string,string> XnaFiles(){
        const string suffix=".DF495DFD_79F6_34DF_BB1E_E58DB5BDCF2C";
        var files=new Dictionary<string,string>{
            ["EULA_File"]="XNA-EULA.txt",
            ["F_CENTRAL_msvcp100_x86"+suffix]="msvcp100.dll",
            ["F_CENTRAL_msvcr100_x86"+suffix]="msvcr100.dll"
        };
        foreach(string name in new[]{"","Avatar","Game","GamerServices","Graphics","Input.Touch","Net","Storage","Video","Xact"}){
            string stem="Microsoft.Xna.Framework"+(name==""?"":"."+name);
            files.Add(stem.Replace('.','_')+"_dll_GAC",stem+".dll");
        }
        return files;
    }

    void StageDistribution(Stream distribution,string temp){
        // Administrative extraction unpacks the pinned tool privately without
        // installing 7-Zip. Never run the game's interactive installer.
        var work=Directory.CreateDirectory(Path.Combine(temp,"unpack")).FullName;
        var msi=Path.Combine(work,"reader.msi");
        File.Copy(Path.Combine(AppContext.BaseDirectory,"game","reader-"+extractor!.sha256[..12]+".msi"),msi);
        CheckReader(msi,extractor!.sha256);
        var output=Path.Combine(work,"tool");
        ExtractCommand(work,Path.Combine(Environment.SystemDirectory,"msiexec.exe"),
            "/a",msi,"/qn","/norestart","TARGETDIR="+output);
        var console=Directory.EnumerateFiles(output,"7z.exe",SearchOption.AllDirectories).Single();
        CheckReader(console,extractor.console);
        CheckReader(Path.Combine(Path.GetDirectoryName(console)!,"7z.dll"),extractor.library);
        if(mod=="terraria" && xna!=null){
            System.IO.Compression.ZipFile.ExtractToDirectory(distribution,temp);
            var runtime=Path.Combine(work,"xna.msi");
            File.Copy(Path.Combine(AppContext.BaseDirectory,"game","terraria-xna.msi"),runtime);
            CheckReader(runtime,xna.sha256);
            var files=XnaFiles();
            var lib=Path.Combine(work,"xna");
            ExtractCommand(work,console,["e","-y","-o"+lib,runtime,..files.Keys]);
            var target=Path.GetDirectoryName(Path.Combine(temp,exe!))!;
            foreach(var file in files){
                var source=Path.Combine(lib,file.Key);
                File.SetAttributes(source,FileAttributes.Normal);
                File.Move(source,Path.Combine(target,file.Value));
            }
            Directory.Delete(work,true);
            return;
        }
        if(mod=="0ad"){
            ExtractZeroAd(distribution,temp,work,console);
            Directory.Delete(work,true);
            return;
        }
        var input=Path.Combine(work,"distribution.exe");
        using(var copy=File.Create(input))distribution.CopyTo(copy);
        if(mod=="freeciv")ExtractCommand(work,console,"x","-y","-o"+temp,input,"freeciv-server.exe","*.dll","data/*","share/*","COPYING*");
        else if(Racing)ExtractCommand(work,console,"x","-y","-o"+temp,input,
            "srb2kart.exe","*.dll","*.kart","srb2.srb","LICENSE*.txt");
        else if(Cube)ExtractCommand(work,console,"x","-y","-o"+temp,input,
            "bin_win32/ac_server.exe","bin_win32/SDL2.dll","bin_win32/zlib1.dll",
            "packages/maps/official/*","config/*");
        else if(candidate && (lobby || mod=="bzflag"))
            ExtractCommand(work,console,"e","-y","-o"+temp,input,exe!,"*.dll","bin/"+exe,"bin/*.dll");
        else throw new InvalidDataException("Unknown distribution.");
        Directory.Delete(work,true);
        if(Cube)File.Delete(Path.Combine(temp,"config","servercmdline.txt"));
    }
}

sealed partial class StrategyRoom {
    void LaunchCube(string dir){
        var info=new ProcessStartInfo(Path.Combine(dir,profile.exe!)){
            WorkingDirectory=dir,UseShellExecute=false,CreateNoWindow=true,
            RedirectStandardOutput=true,RedirectStandardError=true
        };
        // No master-server switch or sample server key. Keep the private LAN
        // rotation and reserve the adjacent query listener.
        foreach(var arg in new[]{"-c"+Limit,"-nPlayBound-"+Port,"-f"+Port})info.ArgumentList.Add(arg);
        server=Process.Start(info)??throw new IOException("AssaultCube launch failed.");
        started=DateTime.UtcNow;
        server.BeginOutputReadLine();
        server.BeginErrorReadLine();
    }
}

sealed partial class StrategyRoom {
    string RaceLog => Path.Combine(World,"srb2kart","log.txt");
    bool RaceLoaded(){
        try {
            using var stream=new FileStream(RaceLog,FileMode.Open,FileAccess.Read,FileShare.ReadWrite);
            using var reader=new StreamReader(stream);
            string marker="Map is now \""+MatchMap;
            for(int i=0;i<4096 && reader.ReadLine() is string line;i++)
                if(line.Contains(marker,StringComparison.Ordinal))return true;
        }catch(IOException){}
        return false;
    }
    void LaunchRace(string dir){
        Directory.CreateDirectory(Path.GetDirectoryName(RaceLog)!);
        File.Delete(RaceLog);
        var info=new ProcessStartInfo(Path.Combine(dir,profile.exe!)){
            WorkingDirectory=dir,UseShellExecute=false,CreateNoWindow=true,
            RedirectStandardOutput=true,RedirectStandardError=true
        };
        info.Environment["SDL_VIDEODRIVER"]="dummy";
        info.Environment["SDL_AUDIODRIVER"]="dummy";
        info.Environment["SRB2WADDIR"]=dir;
        foreach(var arg in new[]{"-dedicated","-port",Port.ToString(),"-home",World,
            "+servername","PlayBound Kart "+Port,"+maxplayers",Limit.ToString(),"+advertise","0","+map",MatchMap!})
            info.ArgumentList.Add(arg);
        server=Process.Start(info)??throw new IOException("SRB2Kart launch failed.");
        started=DateTime.UtcNow;
        server.BeginOutputReadLine();
        server.BeginErrorReadLine();
    }
}
