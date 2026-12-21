using System.Diagnostics;
using System.Buffers.Binary;
using System.Net;
using System.Net.Sockets;
using System.Text;

sealed partial record Strategy {
    internal string Evidence(string root) => Path.Combine(root,"game",mod+".qualified");
    internal bool Qualified(string root){
        if(!candidate || !File.Exists(Path.Combine(root,"game",Package)))return false;
        var marker=new FileInfo(Evidence(root));
        return marker.Exists && marker.Length==Revision.Length &&
            (marker.Attributes & FileAttributes.ReparsePoint)==0 &&
            File.ReadAllText(marker.FullName)==Revision;
    }
    bool CandidatePayload(string dir) => mod switch {
        "flightgear" => File.Exists(Path.Combine(dir,"COPYING")),
        "0ad" => File.Exists(Path.Combine(dir,"binaries/data/mods/public/public.zip")),
        "xonotic" => Directory.Exists(Path.Combine(dir,"Xonotic/data")) &&
            Directory.EnumerateFiles(Path.Combine(dir,"Xonotic/data"),"xonotic-*-maps.pk3").Any(),
        "bzflag" or "hedgewars" or "battle-for-wesnoth" or "terraria" => true,
        _ => false
    };
}

sealed partial class StrategyRoom {
    internal ProcessStartInfo CandidateStart(string dir){
        if(!profile.candidate)throw new InvalidDataException("Not a Windows candidate.");
        Directory.CreateDirectory(World);
        var info=new ProcessStartInfo(Path.Combine(dir,profile.exe!)){
            WorkingDirectory=dir,UseShellExecute=false,CreateNoWindow=true,
            RedirectStandardInput=true,RedirectStandardOutput=true,RedirectStandardError=true
        };
        if(profile.mod=="flightgear")info.WorkingDirectory=World;
        string port=Port.ToString(), players=Limit.ToString();
        string[] args=profile.mod switch {
            "flightgear" => ["-p",port,"-a","0","-b","0","-d"],
            "bzflag" => ["-p",port,"-offa","-q","-j","+r","+s","10","-mp",players],
            "hedgewars" => ["--port="+port,"--dedicated=False"],
            "battle-for-wesnoth" => ["-p",port],
            "0ad" when Port==20595 => ["-autostart=random/"+MatchMap,"-autostart-host",
                "-autostart-host-players="+players,"-autostart-playername=PlayBound Server",
                "-autostart-seed=-1","-autostart-nonvisual","-quickstart","-nosound"],
            "xonotic" => ["-dedicated","-userdir",World,"+port",port,"+hostname","PlayBound "+port,
                "+sv_public","0","+maxplayers",players,"+gametype","dm","+map",MatchMap!],
            "terraria" => ["-config",TerrariaConfig(),"-noupnp"],
            _ => throw new InvalidDataException("Unsupported candidate or port.")
        };
        foreach(var arg in args)info.ArgumentList.Add(arg);
        return info;
    }

    string TerrariaConfig(){
        RecoverPlanet();
        Directory.CreateDirectory(Planet);
        string config=Path.Combine(World,"server.cfg");
        File.WriteAllLines(config,["world="+Current,"autocreate=1","worldname=PlayBound"+Port,
            "port="+Port,"maxplayers="+Limit,"secure=1","upnp=0"]);
        return config;
    }

    void LaunchCandidate(string dir){
        server=Process.Start(CandidateStart(dir))??throw new IOException("Candidate launch failed.");
        started=DateTime.UtcNow;
        server.BeginOutputReadLine();
        server.BeginErrorReadLine();
    }

    // FlightGear protocol 1.1. The relay rewrites radar range, so compare
    // the other pilot's callsign and position rather than the whole header.
    internal static async Task CheckRelay(int port){
        static byte[] Position(string name,double altitude){
            byte[] packet=new byte[232];
            uint[] header=[0x46474653,0x00010001,7,232,100,0];
            for(int i=0;i<header.Length;i++)
                BinaryPrimitives.WriteUInt32BigEndian(packet.AsSpan(i*4),header[i]);
            Encoding.ASCII.GetBytes(name).CopyTo(packet,24);
            "c172p"u8.CopyTo(packet.AsSpan(32));
            double[] values=[10,0.1,4740000,500000,altitude];
            for(int i=0;i<values.Length;i++)
                BinaryPrimitives.WriteDoubleBigEndian(packet.AsSpan(128+8*i),values[i]);
            return packet;
        }
        using var first=new UdpClient(new IPEndPoint(IPAddress.Loopback,0));
        using var second=new UdpClient(new IPEndPoint(IPAddress.Loopback,0));
        first.Connect(IPAddress.Loopback,port);
        second.Connect(IPAddress.Loopback,port);
        var a=Position("PBONE",4200000);
        var b=Position("PBTWO",4200010);
        static async Task<bool> Received(UdpClient pilot,byte[] expected){
            using var deadline=new CancellationTokenSource(200);
            try {
                var data=(await pilot.ReceiveAsync(deadline.Token)).Buffer;
                return data.Length==expected.Length && data.AsSpan(0,16).SequenceEqual(expected.AsSpan(0,16)) &&
                    data.AsSpan(24,8).SequenceEqual(expected.AsSpan(24,8)) &&
                    data.AsSpan(144,24).SequenceEqual(expected.AsSpan(144,24));
            } catch(OperationCanceledException){return false;}
        }
        bool seenA=false,seenB=false;
        for(int attempt=0;attempt<12;attempt++){
            await first.SendAsync(a,a.Length);
            await second.SendAsync(b,b.Length);
            seenA |= await Received(second,a);
            seenB |= await Received(first,b);
            if(seenA && seenB)return;
            await Task.Delay(50);
        }
        throw new IOException("FlightGear did not relay both pilots' positions.");
    }

    async Task CheckStart(string action,string? map=null){
        await Apply(action,null,map);
        int consecutive=0;
        while(DateTime.UtcNow-started<TimeSpan.FromMinutes(2)){
            if(server is not { HasExited:false })throw new IOException("Server exited during "+action);
            consecutive=Listening()?consecutive+1:0;
            if(consecutive>=5 && (map==null || MatchMap==map)){
                if(profile.mod=="flightgear"){
                    await CheckRelay(Port);
                    if(!Listening())throw new IOException("Relay exited during the position check.");
                }
                return;
            }
            await Task.Delay(500);
        }
        throw new IOException("No stable game listener for "+action);
    }

    // This marker selects packages for staging. The installer still verifies
    // every archive independently and never copies the trial's unpacked files.
    internal static async Task Qualify(string id){
        var p=Strategy.Native.Single(x=>x.candidate && x.slug==id);
        var evidence=p.Evidence(AppContext.BaseDirectory);
        File.Delete(evidence);
        var root=Directory.CreateTempSubdirectory("pb-qualification-");
        var room=new StrategyRoom(p,root.FullName,false,root.FullName);
        try {
            using var install=new Strategy.Install();
            install.Stage(root.FullName,trial:p);
            if(!p.Installed(root.FullName))throw new IOException("Unverified trial package.");
            try {
                if(p.Configurable)await room.Apply("configure",6);
                await room.CheckStart("start");
                foreach(var map in p.maps??[])await room.CheckStart("map",map);
                await room.CheckStart("restart");
                await room.Apply("stop");
                if(p.Configurable){
                    await room.Apply("backup");
                    await room.Apply("configure",4);
                    await room.Apply("restore");
                    if(room.Limit!=(p.Persistent?4:6) || (p.Persistent && new FileInfo(room.Current).Length==0))
                        throw new IOException("Snapshot recovery failed.");
                    await room.CheckStart("start");
                    await room.Apply("stop");
                }
            } finally { await room.Stop(); }
        } finally { root.Delete(true); }
        using(var output=new FileStream(evidence,FileMode.CreateNew,FileAccess.Write,FileShare.None))
            output.Write(System.Text.Encoding.ASCII.GetBytes(p.Revision));
        Console.WriteLine("Passed local Windows lifecycle check for "+id);
    }
}
