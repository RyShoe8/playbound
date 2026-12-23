using System.IO.Compression;
using System.Diagnostics;
using System.Security.Cryptography;

static partial class OwnerPackages {
    // A title without its engine packs raises a modal Code 102.
    internal static readonly HashSet<string> TrackmaniaFiles = new(
        new[]{"TrackmaniaServer.exe","Packs/Trackmania.Title.Pack.Gbx","Packs/resource.pak",
              "Packs/dedicated.pak","Packs/dedicated_TMStadium.pak"}
        .Concat(Enumerable.Range(1,25).Select(n=>$"UserData/Maps/Campaigns/Training/Training - {n:00}.Map.Gbx")),
        StringComparer.OrdinalIgnoreCase);
    internal static void CheckTrackmania(string root){
        foreach(var name in TrackmaniaFiles){
            var file=new FileInfo(Path.Combine(root,name));
            if(!file.Exists || file.Length==0 || file.Attributes.HasFlag(FileAttributes.ReparsePoint))
                throw new InvalidDataException($"Missing or invalid {name}. Extract the complete Trackmania dedicated server ZIP before importing.");
        }
    }
    internal static readonly string[] FortressMaps=["ctf_2fort","cp_dustbowl","pl_badwater","pl_upward","pl_goldrush","ctf_turbine","koth_harvest_final"];
    // Local, non-elevated import only. No command from a room can select a path.
    internal static bool Include(string mod,string file){
        string name=file.ToLowerInvariant();
        var first=name.Split('/')[0];
        if(mod=="seven" && name.StartsWith("data/worlds/pregen"))return false;
        if(mod=="tf" && name.StartsWith("tf/maps/") && name.EndsWith(".bsp"))
            return FortressMaps.Contains(Path.GetFileNameWithoutExtension(name));
        return mod switch {
            // Only stock game assets. No user mods, saves, session data or existing server configs.
            "factorio" => name is "bin/x64/factorio.exe" or "data/server-settings.example.json" ||
                (name.StartsWith("bin/x64/") && name.EndsWith(".dll")) ||
                name.StartsWith("data/core/") || name.StartsWith("data/base/") ||
                name is "data/changelog.txt" or "data/credits.txt" or "data/license.txt",
            "arma3" => name is "arma3server_x64.exe" or "steam_api64.dll" or "steamclient64.dll" or
                "tier0_s64.dll" or "vstdlib_s64.dll" or "steam_appid.txt" or "battleye/beserver_x64.dll" ||
                (first=="keys" && name.EndsWith(".bikey")) ||
                (first is "addons" or "dta" or "aow" or "argo" or "curator" or "enoch" or "expansion" or
                    "heli" or "jets" or "kart" or "mark" or "orange" or "tacops" or "tank" &&
                    (name.EndsWith(".pbo") || name.EndsWith(".bisign"))),
            "cs2" => name is "game/bin/win64/cs2.exe" or "game/csgo/steam.inf" ||
                (name.StartsWith("game/") && name.Split('/').ElementAtOrDefault(1) is
                    ("bin" or "core" or "csgo" or "csgo_core" or "csgo_imported") &&
                    !name.Contains("/workshop/") && !name.Contains("/addons/") &&
                    (name.EndsWith(".vpk") || name.EndsWith(".dll") || name.EndsWith("/gameinfo.gi") ||
                     name.EndsWith(".vdata") || name.EndsWith(".vmanifest") || name.EndsWith(".vsndevts") ||
                     name.EndsWith("/gamemodes.txt") || name.EndsWith("/cfg/valve.rc") ||
                     name.EndsWith("/cfg/default.cfg") || name.Contains("/cfg/gamemode_") && name.EndsWith(".cfg") && !name.EndsWith("_server.cfg"))),
            "openfortress" => first is "bin" or "hl2" or "platform" ||
                name is "srcds.exe" or "thirdpartylegalnotices.txt" ||
                FortressPayload(name) ||
                name is "tf-base/tf/scripts/items/items_game.txt" or "tf-base/tf/scripts/items/items_game.txt.sig" ||
                name.StartsWith("open_fortress/bin/") && name.EndsWith(".dll") ||
                name is "open_fortress/gameinfo_template.txt" or "open_fortress/maps/dm_2fort.bsp" or
                    "open_fortress/maps/dm_2fort.nav" or "open_fortress/cfg/valve.rc" ||
                first=="open_fortress" && name.Split('/').ElementAtOrDefault(1) is
                    ("classes" or "models" or "particles" or "resource" or "scenes" or "scripts"),
            "triplea" => first=="jre" || name is "bin/game-headless.jar" or ".triplea-root",
            "firestorm" => first=="engine" || name.StartsWith("binaries/win64/") ||
                name.StartsWith("udkgame/cookedpcserver/") || name.StartsWith("udkgame/localization/") ||
                name.StartsWith("udkgame/config/default") || name.StartsWith("udkgame/config/cq-"),
            "rx" => first=="engine" || name.StartsWith("binaries/win64/") ||
                name.StartsWith("udkgame/cookedpc/") || name.StartsWith("udkgame/localization/") ||
                name.StartsWith("udkgame/config/default") || name.StartsWith("udkgame/config/cnc-"),
            "ase" when name is "shootergame/shootergame.uproject" or "shootergame/assetregistry.bin" => true,
            "asa" or "ase" => first=="engine" || (!name.Contains('/') && name.EndsWith(".dll")) ||
                name.StartsWith("shootergame/plugins/") || name.StartsWith("shootergame/binaries/") ||
                name.StartsWith("shootergame/content/") && !name.StartsWith("shootergame/content/mods/") ||
                name.StartsWith("shootergame/config/"),
            "tf2classified" when first=="tf-base" => name.EndsWith(".vpk") && name.Split('/') is ["tf-base","tf" or "hl2" or "platform",_],
            "tf2classified" when !name.Contains('/') => name is "srcds_win64.exe" || name.EndsWith(".dll"),
            "mohaa" => name is "omohaaded.exe" or "game.dll" or "libcurl.dll" or "sdl2.dll" or "openal64.dll" ||
                System.Text.RegularExpressions.Regex.IsMatch(name,@"^main/pak[0-6][.]pk3$"),
            "hx" => first is "maps" or "music" or "textures" or "sounds" ||
                first=="system" && (Path.GetExtension(name) is ".u" or ".int" or ".dll" || name is "system/hcc.exe" or "system/hcc.ini" or "system/hxdefault.ini" or "system/hxdefuser.ini"),
            "bf42" => name is "bf1942_w32ded.exe" or "bfcprt.dll" or "bfdist.vlu" or "binkw32.dll" or "lexiconds.dat" or "mfc70.dll" or "msvcr70.dll" or
                "mods/bf1942/init.con" or "mods/bf1942/contentcrc32.con" or "mods/bf1942/mod.dll" or "mods/bf1942/bfdist.vlu" or "mods/bf1942/lexiconall.dat" ||
                name.StartsWith("mods/bf1942/archives/") && name.EndsWith(".rfa") &&
                (!name.Contains("/levels/") || Path.GetFileName(name) is "berlin.rfa" or "berlin_000.rfa" or "berlin_003.rfa"),
            "tm" => TrackmaniaFiles.Contains(file),
            "rvgl" => first is "cars" or "cups" or "gfx" or "levels" or "models" or "packs" or "shaders" or "strings" or "wavs" or "licenses" ||
                name is "rvgl.exe" or "gamecontrollerdb.txt" || (!name.Contains('/') && name.EndsWith(".dll")),
            "pz" => first is "java" or "jre64" or "natives" or "media" or "license" or "stdlib.lua" || (!name.Contains('/') && name.EndsWith(".dll")),
            "dst" => first is "bin64" or "data" || name=="mods/dedicated_server_mods_setup.lua",
            "enshrouded" => name=="enshrouded_server.exe" || (!name.Contains('/') && (name.EndsWith(".dll") || name.EndsWith(".dat") || name.EndsWith(".kfc") || name.EndsWith(".kfc_resources") || name=="steam_appid.txt")),
            "sat" or "pal" => (mod!="sat" || !name.EndsWith(".pdb")) && (first=="engine" || first==(mod=="sat"?"factorygame":"pal")) && !name.Contains("/saved/") && !name.Contains("/intermediate/"),
            "unturned" => first is "battleye" or "bundles" or "content" or "curatedmapicons" or "loadingscreens" or "localization"
                or "maps" or "modules" or "monobleedingedge" or "sandbox" or "unturned_data" or "unturned.exe" or "econinfo.bin" or "status.json" or "streamernames.json"
                || (!name.Contains('/') && name.EndsWith(".dll")),
            "vintage" => name is "credits.txt" or "vintagestoryapi.xml" or "mods/do_not_add_mods_here.txt" ||
                (name.EndsWith(".pdb") && (first=="mods" || !name.Contains('/'))) || first is "assets" or "lib" || name is "mods/vscreativemod.dll" or "mods/vsessentials.dll"
                or "mods/vssurvivalmod.dll" or "vintagestoryapi.dll" or "vintagestorylib.dll" or "vintagestoryserver.dll"
                or "vintagestoryserver.exe" or "vintagestoryserver.deps.json" or "vintagestoryserver.runtimeconfig.json",
            "ut99" => name is "system/ucc.exe" or "system/default.ini" or "system/defuser.ini"
                || (first=="system" && !name[7..].Contains('/') && Path.GetExtension(name) is ".u" or ".dll" or ".int")
                || name.StartsWith("systemlocalized/") && name.EndsWith(".int")
                || (first is "maps" or "textures" or "music" or "sounds" && Path.GetExtension(name) is ".unr" or ".utx" or ".umx" or ".uax"),
            "seven" => name.StartsWith("mods/0_tfp_harmony/") || name.StartsWith("mods/tfp_commandextensions/")
                || first is "platform.cfg" or "microsoftgame.config" or "licenses" or "7daystodieserver_data" or "data" or "monobleedingedge" or "7daystodieserver.exe" or "serverconfig.xml" or "steam_appid.txt"
                || (!name.Contains('/') && name.EndsWith(".dll")),
            "rust" => name.StartsWith("cfg/ai/") || first is "d3d12" or "rustdedicated_data" or "bundles" or "monobleedingedge" or "rustdedicated.exe" or "steam_appid.txt"
                || (!name.Contains('/') && name.EndsWith(".dll")),
            "tf2classified" or "tf" or "ges" or "css" or "fof" or "nmrih" => (first is "bin" or "hl2" or "platform" or "srcds.exe" or "srcds_win64.exe" or "steam_appid.txt"
                    || first==(mod switch { "css"=>"cstrike","ges"=>"gesource",_=>mod })) &&
                !name.Contains("/downloadlists/") && !name.EndsWith(".pyc") &&
                !name.Contains("/addons/") && !name.Contains("/custom/") && !name.Contains("/download/") &&
                !name.Contains("/logs/") && !name.EndsWith(".log") && !name.EndsWith(".dmp") &&
                !name.EndsWith("/server.cfg") && !name.EndsWith("/autoexec.cfg") && !name.EndsWith("/config.cfg")
                && !name.EndsWith("/banned_ip.cfg") && !name.EndsWith("/banned_user.cfg"),
            "quake2" => name is "quake2.exe" or "baseq2/gamex86.dll" or "baseq2/pak0.pak" or "baseq2/pak1.pak" or "baseq2/pak2.pak" or "baseq2/maps.lst",
            "valheim" => first is "valheim_server_data" or "d3d12" or "monobleedingedge" ||
                name is "valheim_server.exe" or "steam_appid.txt" || (!name.Contains('/') && name.EndsWith(".dll")),
            "baro" => first is "content" or "data" ||
                name is "dedicatedserver.exe" or "dedicatedserver.deps.json" or "dedicatedserver.runtimeconfig.json" or "hintmanager.xml" ||
                (!name.Contains('/') && name.EndsWith(".dll")),
            "necesse" => first is "jre" or "lib" or "locale" || name=="server.jar" || (!name.Contains('/') && name.EndsWith(".dll")),
            "core" => first is "corekeeperserver_data" or "d3d12" or "localization" or "monobleedingedge" ||
                name=="corekeeperserver.exe" || (!name.Contains('/') && name.EndsWith(".dll")),
            "jk2" => name is "jk2mp.exe" or "openal32.dll" or "base/assets0.pk3" or "base/assets1.pk3" or "base/assets2.pk3" or "base/assets5.pk3",
            "openmerc" => name is "openmerc-ded.exe" or "openmerc/gamex86.dll" or "openmerc/player.dll" or
                "openmerc/zz_openmerc.pak" or "openmerc/openmerc-portable.txt" ||
                (first=="base" && name.EndsWith(".pak")) || (!name.Contains('/') && name.EndsWith(".dll")),
            "fdfmod" => Include("poseidon",file) || name=="mods/finmod/mod.json" ||
                name.StartsWith("mods/finmod/") && (name.EndsWith(".pbo") || name.EndsWith(".bin") ||
                name.EndsWith(".cfg") || name.EndsWith(".wrp") || name.EndsWith(".sqs")),
            "csla" => Include("poseidon",file) || name=="mods/@csla/mod.json" ||
                name.StartsWith("mods/@csla/") && (name.EndsWith(".pbo") || name.EndsWith(".bin") || name.EndsWith(".cfg")),
            "sof" => name is "sof.exe" or "base/gamex86.dll" or "base/player.dll" || (first=="base" && name.EndsWith(".pak")) || (!name.Contains('/') && name.EndsWith(".dll")),
            "poseidon" => first is "poseidonserver.exe" or "openal32.dll" or "addons" or "bin" or "dta" or "dtaext" or "fonts" or "mpmissions" or "worlds",
            // The engine crashes while rebuilding the stock sound cache. valve.rc applies +map.
            "swarm" => name is "reactivedrop/maps/soundcache/_master.cache" or "reactivedrop/modelsounds.cache"
                or "reactivedrop/cfg/skill.cfg" or "reactivedrop/cfg/skill_manifest.cfg" or "reactivedrop/cfg/valve.rc"
                or "reactivedrop/cfg/entity.cfg" or "reactivedrop/cfg/config_default.cfg" ||
                (name.StartsWith("reactivedrop/cfg/") && name.EndsWith(".ekv")) ||
                (first is "srcds_console.exe" or "steam_appid.txt" or "bin" or "platform" or "reactivedrop") &&
                !name.StartsWith("reactivedrop/save/") && !name.StartsWith("reactivedrop/addons/") &&
                !name.StartsWith("reactivedrop/cfg/") && !name.StartsWith("platform/config/") &&
                !name.EndsWith(".log") && !name.EndsWith(".tmp") && !name.EndsWith(".cache") && !name.EndsWith("stats.txt"),
            "spacemen" => first=="engine" || name.StartsWith("unfortunatespacemen/content/") ||
                name.StartsWith("unfortunatespacemen/binaries/") || (!name.Contains('/') && name.EndsWith(".dll")),
            _ => false
        };
    }

    // The reviewed TF2 server depot has 22 payloads. The index can remain
    // on a disk after its payloads were evicted. Reject that case before
    // copying several gigabytes or asking the engine to mount a broken set.
    static bool FortressPayload(string file){
        const string prefix="tf-base/tf/tf2_misc_";
        if(!file.StartsWith(prefix,StringComparison.Ordinal))return false;
        var suffix=file.AsSpan(prefix.Length);
        return suffix.SequenceEqual("dir.vpk") ||
            (suffix.Length==7 && suffix[3..].SequenceEqual(".vpk") &&
             suffix[0]=='0' && char.IsAsciiDigit(suffix[1]) && char.IsAsciiDigit(suffix[2]) &&
             int.Parse(suffix[..3],System.Globalization.CultureInfo.InvariantCulture)<22);
    }
    static void CheckFortress(string root){
        var tf=Path.Combine(root,"tf");
        foreach(var suffix in Enumerable.Range(0,22).Select(i=>i.ToString("D3",System.Globalization.CultureInfo.InvariantCulture)).Append("dir")){
            var file=new FileInfo(Path.Combine(tf,"tf2_misc_"+suffix+".vpk"));
            if(!file.Exists || file.Length==0 || file.Attributes.HasFlag(FileAttributes.ReparsePoint))
                throw new InvalidDataException("Incomplete TF2 dedicated server. Verify Steam app 232250 and try again.");
        }
    }

    internal static void Prepare(string id,string directory,string? dependency=null,string? modFolder=null){
        var profile=Strategy.Owned.Single(p=>p.slug==id);
        var source=Path.GetFullPath(directory);
        if(profile.mod=="openfortress"){
            if(dependency==null || modFolder==null ||
                !File.Exists(Path.Combine(source,"srcds.exe")) ||
                !File.Exists(Path.Combine(modFolder,"bin","server.dll")) ||
                !File.Exists(Path.Combine(modFolder,"maps","dm_2fort.bsp")))
                throw new InvalidDataException("Select the Source SDK server, TF2 dedicated server and open_fortress folders in order.");
            CheckFortress(dependency);
        }else if(modFolder!=null)throw new InvalidDataException("Unexpected mod folder.");
        if(profile.mod=="bf42" && !File.Exists(Path.Combine(source,profile.exe!)))
            throw new IOException("Select the Battlefield 1942 server folder containing BF1942_w32ded.exe v1.61b and Mods/bf1942. The retail BF1942.exe cannot run unattended.");
        if(!(profile.mod=="triplea" && dependency!=null) && !File.Exists(Path.Combine(source,profile.exe!)))throw new IOException("Select the directory containing "+profile.exe);
        var dest=Directory.CreateDirectory(Path.Combine(AppContext.BaseDirectory,"game")).FullName;
        var temp=Path.Combine(dest,Guid.NewGuid().ToString("N")+".tmp");
        try {
            var options=new EnumerationOptions{RecurseSubdirectories=true,AttributesToSkip=FileAttributes.ReparsePoint,IgnoreInaccessible=false};
            // A second install supplies stock data only. Neither source is ever modified.
            string? mount=profile.mod switch { "tf2classified" or "openfortress"=>"tf-base", "triplea"=>"jre", _=>null };
            if(dependency!=null && mount==null)throw new InvalidDataException("Unexpected second directory.");
            var extra=dependency==null ? null : Path.GetFullPath(dependency);
            var modPath=modFolder==null ? null : Path.GetFullPath(modFolder);
            const string prefix="open_fortress/";
            string Input(string file)=>modPath!=null && file.StartsWith(prefix,StringComparison.Ordinal)
                ? Path.Combine(modPath,file[prefix.Length..]) : extra!=null && file.StartsWith(mount+"/",StringComparison.Ordinal)
                ? Path.Combine(extra,file[(mount!.Length+1)..]) : Path.Combine(source,file);
            var primary=Directory.EnumerateFiles(source,"*",options)
                .Select(f=>Path.GetRelativePath(source,f).Replace('\\','/'))
                .Where(f=>extra==null || !f.StartsWith(mount+"/",StringComparison.OrdinalIgnoreCase))
                .Where(f=>modPath==null || !f.StartsWith(prefix,StringComparison.OrdinalIgnoreCase));
            if(modPath!=null)primary=primary.Concat(Directory.EnumerateFiles(modPath,"*",options)
                .Select(f=>prefix+Path.GetRelativePath(modPath,f).Replace('\\','/')));
            var mounted=extra==null ? Enumerable.Empty<string>() : Directory.EnumerateFiles(extra,profile.mod=="tf2classified"?"*.vpk":"*",options)
                .Select(f=>mount+"/"+Path.GetRelativePath(extra,f).Replace('\\','/'));
            var files=primary.Concat(mounted).Where(f=>Include(profile.mod,f)).Order(StringComparer.Ordinal).ToArray();
            if(mount=="tf-base" && !File.Exists(Input("tf-base/tf/tf2_misc_dir.vpk")))
                throw new IOException("Include the TF2 dedicated server VPKs in tf-base (tf, hl2 and platform).");
            if(profile.mod=="tm")CheckTrackmania(source);
            CheckDedicatedFiles(profile.mod,files);
            long bytes=files.Sum(file=>new FileInfo(Input(file)).Length);
            if(new DriveInfo(dest).AvailableFreeSpace < bytes*2 + 512L*1024*1024)
                throw new IOException("Free space is needed for both staging and testing.");
            using(var zip=ZipFile.Open(temp,ZipArchiveMode.Create)){
                foreach(var file in files){
                    var entry=zip.CreateEntry(file,CompressionLevel.NoCompression);
                    entry.LastWriteTime=new DateTimeOffset(2000,1,1,0,0,0,TimeSpan.Zero);
                    using var output=entry.Open();
                    using var input=File.OpenRead(Input(file));
                    input.CopyTo(output);
                }
            }
            using(var check=File.OpenRead(temp)){
                var hash=Convert.ToHexString(SHA256.HashData(check));
                Console.WriteLine(profile.mod+" "+hash);
                if(!profile.Reviewed(hash))throw new InvalidDataException("This build does not match the reviewed server files.");
            }
            File.Delete(profile.Evidence(AppContext.BaseDirectory));
            File.Move(temp,Path.Combine(dest,profile.Package),true);
        } finally { File.Delete(temp); }
    }
}
sealed partial record Strategy {
    internal static Strategy[] Owned => OwnerCatalog.Profiles;
    static class OwnerCatalog {
        internal static readonly Strategy[] Profiles = [
        new("deus-ex-goty-edition:hx-coop","hx",7790,"2EECB512515A12BC889A102C8F09EEF3855410AADC0F044B6791C12D9FAEECD4","System/HCC.exe",candidate:true,lobby:true),
        new("medal-of-honor-allied-assault","mohaa",12203,"2010F781BFF8AD6D42D6C0FADCBA0B5628256B9ECEFE3C87FE2C6B081543854D","omohaaded.exe",candidate:true,lobby:true),
        new("re-volt-rvgl:rvgl-online","rvgl",2310,"166963DF06D8AA27440BA4961030539D0060C315CB44306783EA8D29209DF36F","rvgl.exe",candidate:true,lobby:true),
        new("trackmania","tm",23520,"AB2988D81B83C7648C86A298D9AA612AC960989FE1ACD0A923B92453310A13BE","TrackmaniaServer.exe",candidate:true,lobby:true),
        new("battlefield-1942-anthology","bf42",14567,"1DB3C1361C0823C341D9C94D972796453F85F36D6EB151CCEAAADC8F8039F993","BF1942_w32ded.exe",candidate:true,lobby:true),
        new("team-fortress-2:open-fortress","openfortress",27150,"130A07D3C7139D0B13F322D186A0791376936FA27A8E28B92AC4DA407D89D64E","srcds.exe",candidate:true,lobby:true),
        new("team-fortress-2:tf2-classified","tf2classified",28470,"E5951EDE289D871BF414BB6FFA4505922C2096D044CC2503131BD87C8ED3751C","srcds_win64.exe",candidate:true,lobby:true),
        new("triplea","triplea",3303,"76C45AADB371B8585A7B4EF396319014A4E369B238E73C4B744032E06224FD9D","jre/bin/java.exe",candidate:true,lobby:true),
        new("firestorm","firestorm",28520,"FD24ED0D34C10EC632E3067CE8EE639329931A02F75CB1981F42EA65C499D529","Binaries/Win64/UDK.exe",candidate:true,lobby:true),
        new("renegade-x","rx",28500,"57927E7B6D97745542C3040416E4DCB28C2D24C6554264C69A3BD8E9C16C941C","Binaries/Win64/UDK.exe",candidate:true,lobby:true),
#if DEBUG
        // Unreviewed packages can be measured but can never pass Reviewed or enter a release.
        new("factorio","factorio",34197,ReviewPin("Factorio"),"bin/x64/factorio.exe",candidate:true,lobby:true),
        new("arma-3","arma3",2402,ReviewPin("Arma3"),"arma3server_x64.exe",candidate:true,lobby:true),
        new("counter-strike-2","cs2",27030,ReviewPin("CS2"),"game/bin/win64/cs2.exe",candidate:true,lobby:true),
        // Fingerprinted only. Exclude from releases until a larger Windows host passes qualification.
        new("ark-survival-ascended","asa",33100,"15C6BE61519B7EFA0CA8EBD39CEDF72FA9B2C00E1EF6D884AF3F10E3296D4EC5","ShooterGame/Binaries/Win64/ArkAscendedServer.exe",candidate:true,lobby:true),
#endif
        new("ark-survival-evolved","ase",32970,"12D0A9323F2823CB0047449F377FDB898935C4AE07FE92BF541ED074680F1C9A","ShooterGame/Binaries/Win64/ShooterGameServer.exe",candidate:true,lobby:true),
        new("team-fortress-2","tf",27015,"E0E817C17631BB4DED2EDCAC3E01DB93C1F11EFE136C1833896EC6F013BEDEA3","srcds_win64.exe",candidate:true,lobby:true),
        new("goldeneye-source","ges",27120,"C09F3488AB2F7C22DDDFB5D6F9B983E8963B7D8C0822D115DE0C237FB2F60579","srcds.exe",candidate:true,lobby:true),
        new("unreal-tournament","ut99",27770,"0FBAE904724BF66E884A722FE428D5710EBD7305D01EECB4D64B8B31B4591221","System/UCC.exe",candidate:true,lobby:true),
        new("rust","rust",32950,"0EBBC56D1BACFFBB3AD01EE710BB388B4D617F298E543F25DB6D5491163E3A1D","RustDedicated.exe",candidate:true,lobby:true),
        new("7-days-to-die","seven",32500,"6E5CFA1292340F0D8D94C5F2EDE57BC4D06B12371C969C3F927302F49CD54AFA","7DaysToDieServer.exe",candidate:true,lobby:true),
        new("project-zomboid","pz",32801,"0717C41FFA7F956E5B07C2206577007437B3BD282CFE684C181B6E820718B617","jre64/bin/java.exe",candidate:true,lobby:true),
        new("dont-starve-together","dst",10999,"C70DC54925A93D14EA04F17B5998A0D9605D24EB00ABFCB9F7097077C85D035B","bin64/dontstarve_dedicated_server_nullrenderer_x64.exe",candidate:true,lobby:true),
        new("enshrouded","enshrouded",33130,"41C0D719043858B81947FE347FAC3FCD87784515018DEC269776F131969CCD7D","enshrouded_server.exe",candidate:true,lobby:true),
        new("palworld","pal",33010,"3F07239607C8C912B21D4D8B3E8BC15F3E4BBD53E38C760200D13ABCFC4ABD6F","Pal/Binaries/Win64/PalServer-Win64-Shipping-Cmd.exe",candidate:true,lobby:true),
        new("satisfactory","sat",32777,"B57CDBA1C4BE94696912C1E1DEA8AE43E1DDBCC59FA4C2EFEFC7BE72C25EC291","Engine/Binaries/Win64/FactoryServer-Win64-Shipping-Cmd.exe",candidate:true,lobby:true),
        new("no-more-room-in-hell","nmrih",27660,"E415FB22F8AE0C5CE4F35327A673328242A11EEE8FCD8F10CDE5B07B8A10B2A1","srcds.exe",candidate:true,lobby:true),
        new("fistful-of-frags","fof",27650,"3F3EFFB8954BA085E8267F288076CE130796B6B3B56D0C6793B509A878537A5B","srcds_win64.exe",candidate:true,lobby:true),
        new("counter-strike-source","css",27060,"C7BB4BDBA580184EC776651176DFC5605C3047DF28868C1E33A2DD2456EADA94","srcds_win64.exe",candidate:true,lobby:true),
        new("unturned","unturned",27075,"DF2DADCC631D2C58A94713DFF4ABB92A231695DDE23EA51771B873CFE69E1A71","Unturned.exe",candidate:true,lobby:true),
        new("vintage-story","vintage",42420,"EFF5F949A2026033A1690A247021236030CC857A429EE4E06FF69B2BF668B837","VintagestoryServer.exe",candidate:true,lobby:true),
        new("necesse","necesse",14160,"43C93E767DAB9D31AB5884C3F9475EDD402BEA553AB07CE91C9C607C8B69F257","jre/bin/java.exe",candidate:true,lobby:true),
        new("valheim","valheim",32456,"04693ABD2184E8A400D6EBD1DB45252A9F4B4C2856381041BB0FEF650CA5DF26","valheim_server.exe",candidate:true,lobby:true),
        new("barotrauma","baro",27220,"46122F95F8A7191352CEE724C50137622852AFB93D8AE6F0664C354DFA4FDE1D","DedicatedServer.exe",candidate:true,lobby:true),
        new("quake-ii-enhanced:original","quake2",27986,"24AE02F3B3D1103FF70531B4BD9B102A34FE93AA3C198981A685AEC934315EBB","quake2.exe",candidate:true,lobby:true),
        new("core-keeper","core",1306,"6CAA5DFE7353C3C4D849BECBD0BF5C773F20342CDFC0140A9757A97300F7093B","CoreKeeperServer.exe",candidate:true,lobby:true),
        new("star-wars-jedi-knight-ii","jk2",28070,"E48FE7A2BF0165854A980DD2DB9B51CF6159681DD841CE63574979BDA6CD105C","jk2mp.exe",candidate:true,lobby:true),
        new("soldier-of-fortune-platinum-edition:openmerc","openmerc",28912,"49364D0FCAE6B69C7C6363D020F9D7A76C725C7D9A0DED8347000781AEDB7B6A","openMerc-ded.exe",candidate:true,lobby:true),
        new("arma-cold-war-assault-remastered:fdfmod","fdfmod",1987,"E2606483C8109BFC49FE389B2ADB2A95EB623CAD643C8FC8AF70D93633ACDB1A","PoseidonServer.exe",candidate:true,lobby:true),
        new("arma-cold-war-assault-remastered:csla-ii","csla",1986,"C29E70DEEB7A0C253F4E2E1F4F97E31F6918F700899F8E994618D7B2772A9BA7","PoseidonServer.exe",candidate:true,lobby:true),
        new("soldier-of-fortune-platinum-edition","sof",28910,"0DB25A27467ED6111FBFCFCB5A01564C9FCE917713F62B70F79C0A8F83EBE571","SoF.exe",candidate:true,lobby:true),
        new("arma-cold-war-assault-remastered","poseidon",1985,"310794264002021F0894C09FF2BA89A69E50A1578CBA208104F2E423154E4AEB","PoseidonServer.exe",candidate:true,lobby:true),
        new("alien-swarm:alien-swarm-reactive-drop","swarm",28480,"7A19B6E7485E6D0763C1DAEDE7CB716BCE5443F1F0EFD79D034E5F9B187BA469","srcds_console.exe",candidate:true,lobby:true) {
            // The free dedicated server (582400, build 25157705) packs differently from the game folder.
            otherSource="6CFA0A712753BCDFED0FA1984445414ED50881D2462302CB044B2D369F18CD1A"
        },
        new("unfortunate-spacemen","spacemen",28490,"4402611D6E8AE6D8DCE969FF850782CF894E02A62FC0DB090D7676E6F5A5002E","UnfortunateSpacemen/Binaries/Win64/UnfortunateSpacemenServer.exe",candidate:true,lobby:true),
        ];
    }
    internal bool SourceLobby => mod is "openfortress" or "tf2classified" or "tf" or "ges" or "css" or "fof" or "nmrih";
    internal string SourceFolder => mod switch { "openfortress"=>"open_fortress", "css"=>"cstrike","ges"=>"gesource",_=>mod };
    internal string SourceMap => mod switch {
        "openfortress"=>"dm_2fort","tf" or "tf2classified"=>"ctf_2fort","ges"=>"ge_facility","css"=>"de_dust2","fof"=>"fof_depot","nmrih"=>"nmo_broadway",
        _=>throw new InvalidDataException("Unknown Source game.")
    };
    // A game that can be imported from more than one Steam app has a reviewed build for each.
    internal string? otherSource { get; init; }
    internal bool Reviewed(string hash) => hash.Length==64 && (hash==sha256 || otherSource!=null && hash==otherSource);
    internal bool OwnerGame => Owned.Contains(this);
}
sealed partial class StrategyRoom {
    internal static string JoinPassword(string home,string mod,bool admin=false){
        if(mod is not ("factorio" or "arma3" or "cs2" or "ase" or "asa" or "hx" or "ut99" or "seven" or "valheim" or "pz" or "enshrouded" or "pal" or "sat"))throw new InvalidDataException("Unsupported private server.");
        var dir=Directory.CreateDirectory(Path.Combine(home,"strategy",mod));
        var path=Path.Combine(dir.FullName,admin?"admin-password":"join-password");
        if(!File.Exists(path)){
            using var file=new FileStream(path,FileMode.CreateNew,FileAccess.Write);
            using var writer=new StreamWriter(file);
            writer.Write(Convert.ToHexString(RandomNumberGenerator.GetBytes(8)));
        }
        var password=File.ReadAllText(path);
        if(password.Length!=16 || !password.All(Uri.IsHexDigit))throw new InvalidDataException("Invalid server password.");
        return password;
    }
    ProcessStartInfo OwnerStart(string dir,ProcessStartInfo info){
        string port=Port.ToString(),ip=trialRoot==null?"0.0.0.0":"127.0.0.1";
        string[] args;
        switch(profile.mod){
            case "factorio": case "arma3": case "cs2":
                args=DedicatedArguments(dir,ip);
                break;
            case "hx": case "mohaa": case "bf42": case "rvgl": case "tm":
                args=ClassicArguments(dir,info,ip);
                break;
            case "dst": case "pz": case "enshrouded": case "pal": case "sat":
                args=WorldArguments(dir,info,ip);
                break;
            case "rust": case "seven":
                args=SurvivalArguments(dir,ip);
                break;
            case "ut99":
                info.WorkingDirectory=Path.Combine(dir,"System");
                var ini=Path.Combine(World,"UnrealTournament.ini");
                var password=JoinPassword(home,"ut99");
                var lines=File.ReadAllLines(Path.Combine(info.WorkingDirectory,"Default.ini"))
                    .Where(x=>!x.StartsWith("ServerActors=",StringComparison.OrdinalIgnoreCase) || x=="ServerActors=IpServer.UdpServerQuery")
                    .Select(x=>x.StartsWith("GamePassword=")?"GamePassword="+password:
                        x.StartsWith("AdminPassword=")?"AdminPassword=":x.StartsWith("ServerName=")?"ServerName=PlayBound":x);
                File.WriteAllLines(ini,lines);
                args=["server","DM-Deck16][?game=Botpack.DeathMatchPlus?MaxPlayers="+Limit+"?MaxSpectators=0",
                    "-port="+port,"-multihome="+ip,"-ini="+ini,"-userini="+Path.Combine(World,"User.ini"),
                    "-abslog="+Path.Combine(World,"server.log"),"-unattended","-nohomedir"];
                break;
            case "triplea": case "firestorm": case "rx": case "asa": case "ase":
                args=AdditionalArguments(dir,info,ip);
                break;
            case "openfortress": case "tf2classified": case "tf": case "ges": case "css": case "fof": case "nmrih":
                args=["-game",profile.SourceFolder,"-console","-strictportbind","-nohltv",
                    "-ip",ip,"-port",port,"+clientport",(Port+1000).ToString(),"+sv_lan","1",
                    "+hostname","PlayBound","-maxplayers",Limit.ToString()];
                // Open Fortress stops answering LAN queries with -nomaster. Keep sv_lan on.
                if(profile.mod!="openfortress")args=["-nomaster",..args];
                if(profile.mod=="tf2classified"){
                    info.Environment["SteamAppId"]=info.Environment["SteamGameId"]="3557020";
                    args=["-tf_path",Path.Combine(dir,"tf-base"),..args];
                }
                if(profile.mod=="tf")args=[..args,"+mapcyclefile","playbound-cycle.txt"];
                if(trialRoot!=null)args=[..args,"-condebug","+log","on"];
                args=[..args,"+map",profile.SourceMap];
                break;
            case "unturned":
                File.Delete(Path.Combine(World,"server.log"));
                if(trialRoot==null)Directory.CreateDirectory(Path.Combine(World,"logs"));
                var data=trialRoot==null ? World : Path.Combine(dir,"Servers");
                var serverDir=Directory.CreateDirectory(Path.Combine(data,"PlayBound","Server"));
                File.WriteAllLines(Path.Combine(serverDir.FullName,"Commands.dat"),
                    ["Name PlayBound","Port "+port,"Map PEI","MaxPlayers "+Limit,"Perspective Both"]);
                args=["-batchmode","-nographics","-logfile",Path.Combine(World,"server.log"),"+LanServer/PlayBound"];
                break;
            case "vintage":
                var settings=System.Text.Json.JsonSerializer.Serialize(new {
                    ServerName="PlayBound",Port,MaxClients=Limit,AdvertiseServer=false,Upnp=false,Ip=ip
                });
                args=["--dataPath",World,"--withconfig",settings];
                break;
            case "necesse":
                args=["-Xmx1536m","-jar","Server.jar","-nogui","-world","PlayBound","-port",port,"-slots","8","-datadir",World,"-pausewhenempty","0"];
                break;
            case "valheim":
                var log=Path.Combine(World,"server.log");
                if(File.Exists(log))File.Move(log,log+".previous",true);
                args=["-nographics","-batchmode","-name","PlayBound","-public","0","-port",port,"-world","Dedicated",
                    "-savedir",World,"-password",JoinPassword(home,profile.mod),"-logFile",log];
                break;
            case "baro":
                args=["-name","PlayBound","-port",port,"-queryport",(Port+1).ToString(),"-public","false","-maxplayers","16","-enableupnp","false"];
                break;
            case "quake2":
                info.RedirectStandardInput=info.RedirectStandardOutput=info.RedirectStandardError=false;
                args=["+set","dedicated","1","+set","ip",ip,"+set","port",port,"+set","public","0",
                    "+set","maxclients","16","+set","deathmatch","1","+set","hostname","PlayBound","+map","q2dm1"];
                break;
            case "core":
                args=["-batchmode","-ip",ip,"-port",port,"-maxplayers","8","-datapath",World,"-logfile",Path.Combine(World,"server.log")];
                break;
            case "jk2":
                args=["+set","dedicated","1","+set","net_ip",ip,"+set","net_port",port,"+set","fs_homepath",World,
                    "+set","sv_hostname","PlayBound","+set","sv_maxclients","16","+set","g_gametype","0","+map","ffa_bespin"];
                break;
            case "openmerc":
            case "sof":
                args=["+set","dedicated","1","+set","ip",ip,"+set","port",port,"+set","gamespyport",(Port+1).ToString(),
                    "+set","public","0","+set","maxclients","16","+set","deathmatch","1","+map","dm/nycdm1","+set","hostname","PlayBound"];
                break;
            case "fdfmod":
            case "csla":
            case "poseidon":
                var config=Path.Combine(World,"server.cfg");
                File.WriteAllText(config,"hostname=\"PlayBound\";\nmaxPlayers=16;\nequalModRequired=1;\npassword=\"\";\nvoteMissionPlayers=1;\n");
                args=["--config",config,"--port",port,"--bind-address",ip,"--password","","--private","--max-threads","2",
                    "--log-file",Path.Combine(World,"server.log"),"--mods-dir",Path.Combine(profile.mod=="poseidon" ? World : dir,"mods"),
                    "--workshop-dir",Path.Combine(World,"workshop"),"--mod",profile.mod switch { "csla"=>"@CSLA","fdfmod"=>"finmod",_=>"" }];
                break;
            case "swarm":
                args=["-game","reactivedrop","-clientport",(Port+1000).ToString(),"-condebug","-console","-strictportbind",
                    "-ip",ip,"-port",port,"+clientport",(Port+1000).ToString(),"-nohltv","-nomaster","+sv_lan","1",
                    "-maxplayers","8","+map","asi-jac1-landingbay_01"];
                break;
            case "spacemen":
                var cfg=Directory.CreateDirectory(Path.Combine(World,"Saved","Config","WindowsServer"));
                File.WriteAllText(Path.Combine(cfg.FullName,"Game.ini"),"[DedicatedServer]\r\nServerName=\"PlayBound\"\r\nUseLAN=true\r\nTotalPlayers=16\r\nLobbyStartMinPlayers=2\r\n");
                args=["-unattended","-nullrhi","-nosound","-nosteam","-UserDir="+World,"-port="+port,"-queryport="+(Port+1),"-multihome="+ip];
                break;
            default:throw new InvalidDataException("Unsupported owner package.");
        }
        foreach(var arg in args)info.ArgumentList.Add(arg);
        return info;
    }
}
