#if DEBUG
using System.IO.Compression;
using System.Text;
using System.Text.Json.Nodes;

// No games, Steam accounts, firewall changes or elevated privileges needed.
sealed partial class StrategyRoom {
    internal static void CheckWindowsTrials(){
        static void Check(bool ok,string reason){if(!ok)throw new InvalidDataException(reason);}
        static void Reject(Action action,string reason){
            try { action(); } catch(InvalidDataException){return;} catch(IOException){return;}
            throw new InvalidDataException(reason);
        }
        static byte[] Reply(string map,string folder,string mode,ushort app,bool locked=true,byte slots=16){
            return [255,255,255,255,73,17,..Encoding.UTF8.GetBytes($"PlayBound\0{map}\0{folder}\0{mode}\0"),
                ..BitConverter.GetBytes(app),0,slots,0,(byte)'d',(byte)'w',locked?(byte)1:(byte)0,0];
        }
        Check(Strategy.Owned.All(g=>g.slug!="aneurism-iv"),"A Linux server cannot be handed to the Windows agent.");
        foreach(string mod in new[]{"factorio","arma3","cs2","asa"}){
            var game=Strategy.Owned.Single(g=>g.mod==mod);
            Check(!game.Reviewed("") && !game.Reviewed(new string('0',64)), "Unreviewed package accepted.");
            Check(OwnerPackages.Include(mod,game.exe!),"Missing engine");
            foreach(var path in new[]{"server.cfg","config/config.ini","game/csgo/cfg/server.cfg",
                     "game/csgo/addons/mod.dll","mods/override.zip","ShooterGame/Saved/Config/WindowsServer/Game.ini"})
                Check(!OwnerPackages.Include(mod,path),"Unexpected private or custom content: "+path);
            if(mod!="asa")Reject(()=>OwnerPackages.CheckDedicatedFiles(mod,[game.exe!]),"Accepted an incomplete folder.");
            var root=Directory.CreateTempSubdirectory("pb-check-trial-");
            try{
                var room=new StrategyRoom(game,root.FullName,false,root.FullName);
                var dir=Directory.CreateDirectory(game.Folder(root.FullName)).FullName;
                Directory.CreateDirectory(Path.GetDirectoryName(Path.Combine(dir,game.exe!))!);
                Directory.CreateDirectory(Path.Combine(dir,"data"));
                File.WriteAllText(Path.Combine(dir,"data","server-settings.example.json"),"{}");
                var args=room.CandidateStart(dir).ArgumentList;
                var password=JoinPassword(root.FullName,mod);
                Check(args.Any(s=>s.Contains("127.0.0.1")),"Qualification must bind locally");
                Check(!args.Contains("+sv_setsteamaccount"),"Private trial must not register a server");
                if(mod!="asa")Check(!args.Any(s=>s.Contains(password)),"Password on process command line.");
                if(mod=="cs2"){
                    var cfg=File.ReadAllText(Path.Combine(dir,"game","csgo","cfg","playbound.cfg"));
                    Check(args.Contains("-dedicated") && args.Contains("de_dust2") && cfg.Contains("sv_lan 1") && cfg.Contains(password),"CS2 LAN configuration");
                    Check(room.AcceptGameQuery(Reply("de_dust2","csgo","CS2",730),"de_dust2",true),"CS2 query");
                    Check(!room.AcceptGameQuery(Reply("de_dust2","csgo","other",440),"de_dust2",true),"Wrong Steam app");
                    Check(!room.AcceptGameQuery(Reply("other","csgo","CS2",730),"de_dust2",true),"Wrong map");
                    Reject(()=>room.AcceptGameQuery(Reply("de_dust2","csgo","CS2",730,false),"de_dust2",true),"Public server");
                }
                if(mod=="arma3"){
                    var cfg=File.ReadAllText(Path.Combine(room.World,"server.cfg"));
                    Check(cfg.Contains("maxPlayers=10;"),"Escape From Stratis player limit");
                    Check(cfg.Contains("MP_COOP_m01.Stratis") && cfg.Contains("BattlEye=1") && cfg.Contains("verifySignatures=2") && cfg.Contains(password),"Arma 3 settings");
                    Check(room.AcceptGameQuery(Reply("","Arma3","Waiting",0,slots:10),"Stratis",true),"Waiting lobby");
                    Check(room.AcceptGameQuery(Reply("Stratis","arma3","Coop",0,slots:10),"Stratis",true),"Stratis lobby");
                    Check(!room.AcceptGameQuery(Reply("","Arma3","Waiting",0,slots:16),"Stratis",true),"Stale Stratis capacity");
                    Check(!room.AcceptGameQuery(Reply("","other","Waiting",0,slots:10),"Stratis",true),"Unrelated lobby");
                    Check(!room.AcceptGameQuery([1,2],"Stratis",true),"Truncated query");
                }
                if(mod=="factorio"){
                    var cfg=JsonNode.Parse(File.ReadAllText(Path.Combine(room.World,"server-settings.json")))!;
                    Check(cfg["game_password"]!.GetValue<string>()==password && cfg["max_players"]!.GetValue<int>()==16 &&
                        !cfg["visibility"]!["public"]!.GetValue<bool>() && args.Contains(room.FactorioSave),"Factorio settings");
                    using(var zip=ZipFile.Open(room.FactorioSave,ZipArchiveMode.Create))zip.CreateEntry("empty");
                    Reject(()=>AssertFactorioSave(room.FactorioSave),"Empty world");
                    using(var zip=ZipFile.Open(room.FactorioSave,ZipArchiveMode.Update)){
                        using var file=zip.CreateEntry("playbound/level.dat0").Open();
                        file.WriteByte(1);
                    }
                    AssertFactorioSave(room.FactorioSave);
                }
                if(mod=="asa"){
                    Check(args.Contains("-WinLiveMaxPlayers=8") && args.Any(s=>s.StartsWith("TheIsland_WP?") && s.Contains(password)),"ARK player cap");
                    Check(room.ArkIsland.EndsWith(Path.Combine("TheIsland_WP","TheIsland_WP.ark")),"ARK save");
                }
                Console.WriteLine(game.slug+" configuration passed");
            }finally{root.Delete(true);}
        }
    }
}
#endif
