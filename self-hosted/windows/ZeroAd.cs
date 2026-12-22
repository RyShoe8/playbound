using System.Diagnostics;

// The pinned 0.28 Windows distribution uses NSIS large-file framing.
// Never execute the installer. Only the reviewed offsets and destinations
// below are accepted, after Install.Stage verifies the complete package.
sealed partial record Strategy {
    static readonly (long offset,string name)[] ZeroAdFiles = [
        (203728, "license_dbghelp.txt"),
        (213842, "license_gpl-2.0.txt"),
        (231837, "license_lgpl-2.1.txt"),
        (258270, "license_mit.txt"),
        (259853, "binaries/data/config/default.cfg"),
        (291820, "binaries/data/config/keys.txt"),
        (324354, "binaries/data/l10n/en_GB.engine.po"),
        (561271, "binaries/system/AtlasUI.dll"),
        (6980223, "binaries/system/Collada.dll"),
        (7083143, "binaries/system/FCollada.dll"),
        (9580687, "binaries/system/OpenAL32.dll"),
        (10986647, "binaries/system/SDL2.dll"),
        (12606111, "binaries/system/concrt140.dll"),
        (12930327, "binaries/system/dbgcore.dll"),
        (13173591, "binaries/system/dbghelp.dll"),
        (15427991, "binaries/system/enet.dll"),
        (15472031, "binaries/system/freetype.dll"),
        (16146855, "binaries/system/gloox-1.0.dll"),
        (17579439, "binaries/system/icudt77.dll"),
        (49478071, "binaries/system/icuin77.dll"),
        (53047743, "binaries/system/icuio77.dll"),
        (53109703, "binaries/system/icutu77.dll"),
        (53500879, "binaries/system/icuuc77.dll"),
        (56063447, "binaries/system/libcurl.dll"),
        (56744927, "binaries/system/libiconv.dll"),
        (57683431, "binaries/system/libpng16.dll"),
        (57883631, "binaries/system/libsodium.dll"),
        (58227703, "binaries/system/libxml2.dll"),
        (59494399, "binaries/system/miniupnpc.dll"),
        (59544071, "binaries/system/mozjs128-release.dll"),
        (71489551, "binaries/system/msvcp140.dll"),
        (72047287, "binaries/system/nvcore.dll"),
        (72142527, "binaries/system/nvimage.dll"),
        (72674503, "binaries/system/nvmath.dll"),
        (72798927, "binaries/system/nvtt.dll"),
        (73344727, "binaries/system/ogg.dll"),
        (73375967, "binaries/system/vcruntime140.dll"),
        (73500519, "binaries/system/vorbis.dll"),
        (74239343, "binaries/system/vorbisenc.dll"),
        (74803063, "binaries/system/vorbisfile.dll"),
        (74839935, "binaries/system/zlib1.dll"),
        (609872991, "binaries/system/pyrogenesis.exe"),
        (615738670, "binaries/data/mods/mod/mod.zip"),
        (709160028, "binaries/data/mods/public/mod.json"),
        (709160229, "binaries/data/mods/public/public.zip"),
    ];

    void ExtractZeroAd(Stream input,string directory,string work,string console){
        if(sha256!="9B5E1A16D4E0DF9C84E052F56FB75DA69518D5634C88D2B38DB69BAEE63C16A1")
            throw new InvalidDataException("Review 0 A.D. file offsets for this build.");
        // Reframe independent NSIS blocks as concatenated LZMA streams
        // for the same verified private archive reader as other games.
        input.Position=245101;
        string archive=Path.Combine(work,"data.lzma");
        var buffer=new byte[4*1024*1024];
        using(var output=File.Create(archive)){
            for(int i=0;i<2012;i++){
                input.ReadExactly(buffer,0,8);
                int length=buffer[0]+(buffer[1]<<8)+(buffer[2]<<16);
                if(length<=5 || length>buffer.Length || buffer[3]!=0x5D)
                    throw new InvalidDataException("Unexpected 0 A.D. block.");
                output.Write([0x5D,0,0,64,0,255,255,255,255,255,255,255,255]);
                input.ReadExactly(buffer,0,length-5);
                output.Write(buffer,0,length-5);
            }
        }
        using var reader=Process.Start(new ProcessStartInfo(console){
            UseShellExecute=false,CreateNoWindow=true,WorkingDirectory=work,
            RedirectStandardOutput=true,ArgumentList={"x","-tlzma","-so",archive}
        }) ?? throw new IOException("Missing archive reader.");
        using var deadline=new CancellationTokenSource(TimeSpan.FromMinutes(12));
        using var stop=deadline.Token.Register(()=>{try{if(!reader.HasExited)reader.Kill();}catch(InvalidOperationException){}});
        try{
            var data=reader.StandardOutput.BaseStream;
            long position=0;
            void CopyBytes(long length,Stream destination){
                if(length<0 || length>4L*1024*1024*1024)throw new InvalidDataException("Invalid 0 A.D. file size.");
                while(length>0){
                    int n=(int)Math.Min(buffer.Length,length);
                    data.ReadExactly(buffer,0,n);
                    destination.Write(buffer,0,n);
                    position+=n;
                    length-=n;
                }
            }
            foreach(var file in ZeroAdFiles){
                CopyBytes(file.offset-position,Stream.Null);
                data.ReadExactly(buffer,0,8);
                position+=8;
                var name=Path.Combine(directory,file.name);
                Directory.CreateDirectory(Path.GetDirectoryName(name)!);
                using var output=new FileStream(name,FileMode.CreateNew,FileAccess.Write);
                CopyBytes(BitConverter.ToInt64(buffer),output);
            }
            data.CopyTo(Stream.Null);
            reader.WaitForExit();
            if(reader.ExitCode!=0)throw new InvalidDataException("Incomplete 0 A.D. server distribution.");
        } finally { if(!reader.HasExited) reader.Kill(); }
    }
}
