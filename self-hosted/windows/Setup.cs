using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Security.AccessControl;
using System.Security.Cryptography;
using System.Security.Principal;
using System.ServiceProcess;
using Microsoft.Win32;

// Development pilot only. No arbitrary destination, executable or firewall rules.
static class Setup {
    const string Name = "PlayBoundNativePilot";
    static readonly string Root = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "PlayBound Native Pilot");
    static readonly string Binary = Path.Combine(Root,"PlayBoundPilot.exe");
    static readonly Dictionary<string,string> Files = new() {
        [@"ddnet\DDNet-Server.exe"] = "D8C48743E1F60EAED05ED1521120B6E89694770C12A19E1766DFAE7F165434E9",
        [@"ddnet\libcurl.dll"] = "3A89107F7759952181F90EA0C9A0CA2411834211D767ECBDCB59AD87D368A9F3",
        [@"ddnet\libwinpthread-1.dll"] = "B08E275950001E5743C7CEB2DCF74F7026994423F7D5DD786971D58C5BE34644",
        [@"ddnet\libssp-0.dll"] = "287CC0E7F45C255A499722212EF282909763F1C26EB8432BBD9A5ED6435DCFB8",
        [@"ddnet\sqlite3.dll"] = "D88F931E488580A0D5C813A20219A90CA799E5DFE91EC52E38DC5C16A1AC1537",
        [@"ddnet\zlib1.dll"] = "F30C754851E160F715F05F94FF97D55BBF50533D0D39376CD0EABF36F135C512",
        [@"ddnet\license.txt"] = "B24DB78F94D5E4709016DD8DD9DF587E2EF9CD67AE8B1B1C6BDBFB8732F9CFA0",
        [@"ddnet\data\announcement.txt"] = "E3B0C44298FC1C149AFBF4C8996FB92427AE41E4649B934CA495991B7852B855",
        [@"ddnet\data\censorlist.txt"] = "E3B0C44298FC1C149AFBF4C8996FB92427AE41E4649B934CA495991B7852B855",
        [@"ddnet\data\wordlist.txt"] = "8F5CA830B8BFFB6FE39C9736C024A00A6A6411ADB3F83A9BE8BFEEB6E067AE69",
        [@"ddnet\data\maps\license.txt"] = "96B5EC0BBA829F7BD29563B67E81382383B4A7F64EDC34F3D7B64EE44E850196",
        [@"ddnet\data\maps\Tutorial.map"] = "796A3716FE64657BFB8BC6AF5F9422B197278919A9D875E43B9BBBCB73262FC0",
        [@"ddnet\data\maps\LearnToPlay.map"] = "2BC2C1E68B6EC616BB01500F49C4AEC5EA093B4113728DF595B34E969EFB954B",
        [@"ddnet\data\maps\Gold Mine.map"] = "98F7A9F3B3F5268FD6AC8B168358500AA0BFEABA0FAFC9F8F8F786FBF56B0F92",
        [@"ddnet\data\maps\Sunny Side Up.map"] = "F9141934DFBFBA005EA5F06A65CCEBD9E74C6DBFFC6CDF6BAD231900F5A1EAE0",
        [@"ddnet\data\maps\Tsunami.map"] = "C1AFE03A9D5D0DB7388C1244C6A66358D56C0C8A5DA84134FEA031A4041DE568",
        [@"ddnet\data\maps\coverage.map"] = "88A73F3D1540605C3BCF55D6FD141467561FE0869D84CF6C24444E67D52A3F9E",
        [@"teeworlds_srv.exe"] = "3BC140FD2388F5DA454A3228564BCD4A733A8BF9573CA4C0D3F788A2E84B0900",
        [@"license.txt"] = "939B8A48A53BE9AAA0B1774117DDCD6A9D3C3A395B8E209B6DE0B465317B5E6F",
        [@"data\maps\license.txt"] = "E59F9BC212ED78A91D34D94762F586FBBB3940222A91F77B63E8502CE2E6970C",
        [@"data\maps\dm1.map"] = "491AF17A510214506270904F147A4C30AE0A85B91BB854395BEF8C397FC078C3",
        [@"data\maps\dm2.map"] = "FD97366EEDD89C254DB464BCD3CE355A84EFB7A806346B08171B7E4942CB6964",
        [@"data\maps\dm3.map"] = "4D1805BDA0F482F1882F4100D1F21AE9F438CC2C74A71A24227EA81E8751E193",
        [@"data\maps\dm6.map"] = "0964BC24E7E6CE7D1BCA5C062164A9BAA3D37C834E0A8394F07B2EE37194F08B",
        [@"data\maps\dm7.map"] = "BF982D36430DAB515AACB16C08590AEBCB99176E2536FF6748F9753F1BABCA6D",
        [@"data\maps\dm8.map"] = "650A71A20C5473329E2C5DCACF6600F541A6C95AECC74577488E21AE37C71291",
        [@"data\maps\dm9.map"] = "7E05C157811186CA6E41B33660659BC31F2FFBEDF1E621F617DBAE9D144F3A83",
        [@"COPYING"] = "32B1062F7DA84967E7019D01AB805935CAA7AB7321A7CED0E30EBE75E5DF1670",
        [@"omega.exe"] = "95B74BAA934BA4A85469CFC40632BC365D657D504AC5DEDE7D60CE3248078034",
        [@"SDL3.dll"] = "66844F10251CC1C10619ED5D8E4E3224F564900EE6D69BA87D63DE782ADDAE40",
        [@"baseoa\pak0.pk3"] = "5BF50ED038FE8098F32E2E9BEC7184A763AE2030C8FECCEF1E8448F6BD7D027F",
        [@"baseoa\pak1-maps.pk3"] = "F8723E7629AC33F94BA025DC11DE820C9EC8671C9D4D92BA2B6BA63C7FE74237",
        [@"baseoa\pak2-players-mature.pk3"] = "B54E8E6CEFDAD8B7D3CEB4D10669E6393F205E007116538BD45C19BFDCB80BD8",
        [@"baseoa\pak2-players.pk3"] = "5021D10CC90FF29158C1750120B8FE0F036C1F20F030A86803313367CA6E3757",
        [@"baseoa\pak4-textures.pk3"] = "AA0A8F59FBB0847E9160F05F2E357BCB1ACB66B2B95EB5B68F6302CE9ED78E3C",
        [@"baseoa\pak5-TA.pk3"] = "17F6657D9E59E1AFC2333474483786E9B2F9F530855D3BB36428780781FE54AA",
        [@"baseoa\pak6-misc.pk3"] = "71EA57F8BFBA366086CA8EE21D7D5E82D90AB0C16FBE66DC5A8F7636F8762687",
        [@"baseoa\pak6-patch085.pk3"] = "D310556375FAB08AF683E7EA17DB319E08D2D11D0EF72972A48E62021AABF239",
        [@"baseoa\pak6-patch088.pk3"] = "C1E1C98F088EB9CB6236F5CA5C0303FA6C9F378E6A235491C3CFF3B7D52DC5ED",

    };
    static void Sc(params string[] args) {
        var info = new ProcessStartInfo(Path.Combine(Environment.SystemDirectory,"sc.exe")) {
            CreateNoWindow=true, UseShellExecute=false
        };
        foreach(var arg in args) info.ArgumentList.Add(arg);
        using var proc=Process.Start(info)!;
        if (!proc.WaitForExit(20000) || proc.ExitCode!=0) throw new Exception("Windows service operation failed: " + args[0]);
    }
    static void Verify(string file,string expected) {
        using var input = File.OpenRead(file);
        if(Convert.ToHexString(SHA256.HashData(input))!=expected) throw new IOException("Package verification failed.");
    }
    [StructLayout(LayoutKind.Sequential)]
    struct FailureActions {
        public uint ResetSeconds;
        public nint RebootMessage, Command;
        public uint Count;
        public nint Actions;
    }

    [DllImport("advapi32.dll", SetLastError=true)]
    static extern bool ChangeServiceConfig2W(SafeHandle service, int level, ref FailureActions settings);

    static void ConfigureRecovery() {
        using var controller = new ServiceController(Name);
        using var handle = controller.ServiceHandle;
        // SC_ACTION_RESTART and delay pairs. Windows repeats the last action,
        // so end with SC_ACTION_NONE to avoid an indefinite restart loop.
        var actions = GCHandle.Alloc(new int[]{1,5000, 1,15000, 1,60000, 0,0},GCHandleType.Pinned);
        try {
            var config = new FailureActions { ResetSeconds=86400, Count=4, Actions=actions.AddrOfPinnedObject() };
            if (!ChangeServiceConfig2W(handle,2,ref config))
                throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error());
        } finally { actions.Free(); }
    }

    static void WaitReady(ServiceController service, string sid, string? expectedMap,bool tee=false,bool ddnet=false,bool requireForge=false) {
        service.WaitForStatus(ServiceControllerStatus.Running,TimeSpan.FromSeconds(20));
        // Running only means SCM started the process. Verify the control channel
        // and, when a room was running, require a fresh query for that map.
        using var pipe = new System.IO.Pipes.NamedPipeClientStream(".", "PlayBound.NativePilot." + sid,
            System.IO.Pipes.PipeDirection.InOut, System.IO.Pipes.PipeOptions.Asynchronous,
            TokenImpersonationLevel.Anonymous);
        using var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(18));
        pipe.Connect(8000);
        pipe.Write(ddnet ? "{\"action\":\"status\",\"game\":\"teeworlds:ddnet\"}\n"u8 : tee ? "{\"action\":\"status\",\"game\":\"teeworlds\"}\n"u8 : "{\"action\":\"status\"}\n"u8);
        using var reader = new StreamReader(pipe);
        var line = reader.ReadLineAsync(deadline.Token).AsTask().GetAwaiter().GetResult();
        using var response = System.Text.Json.JsonDocument.Parse(line ?? "");
        var root = response.RootElement;
        if (!root.GetProperty("service").GetBoolean() || root.GetProperty("port").GetInt32()!=(ddnet?28460:tee?8303:sid=="S-1-5-18"?27960:27969))
            throw new IOException("Windows agent failed verification.");
        if(requireForge && (!root.TryGetProperty("forge",out var mode) || !mode.GetBoolean()))
            throw new IOException("Forge mode did not start.");
        var room = root.GetProperty("rooms")[0];
        if (expectedMap != null && (room.GetProperty("state").GetString()!="online" ||
            room.GetProperty("map").GetString()!=expectedMap))
            throw new IOException("Room was not restored.");
    }

    static int Repair(string sid,bool upgrade) {
        // Conversion is explicit. Existing Forge and cloud services keep their mode.
        using var config=upgrade ? Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Services\"+Name,true) : null;
        var original=config?.GetValue("Environment");
        if(upgrade && (config==null || original is not (null or string[]) ||
            (original as string[] ?? []).Any(s=>s.StartsWith("PLAYBOUND_CLOUD_ID=",StringComparison.OrdinalIgnoreCase)
                || s.StartsWith("PLAYBOUND_FORGE=",StringComparison.OrdinalIgnoreCase)))) return 7;
        bool changedMode=false;
        // Validate the whole payload before interrupting the installed copy.
        var raceFile = Path.Combine(Root,"state","ddnet.running.map");
        var raceMap = File.Exists(raceFile) ? File.ReadAllText(raceFile) : null;
        var teeFile = Path.Combine(Root,"state","tee.running.map");
        var teeMap = File.Exists(teeFile) ? File.ReadAllText(teeFile) : null;
        var mapFile = Path.Combine(Root,"state","running.map");
        var map = File.Exists(mapFile) ? File.ReadAllText(mapFile) : null;
        Directory.CreateDirectory(Path.Combine(Root,"game","data","maps"));
        if(upgrade && (map!=null || teeMap!=null || raceMap!=null))return 8;
        var files = new List<(string source,string dest)> { (Environment.ProcessPath!,Binary) };
        foreach (var (relative,hash) in Files) {
            var source = Path.Combine(AppContext.BaseDirectory,"game",relative);
            Directory.CreateDirectory(Path.GetDirectoryName(Path.Combine(Root,"game",relative))!);
            Verify(source,hash);
            var dest = Path.Combine(Root,"game",relative);
            if(File.Exists(dest)) {
                try { Verify(dest,hash); continue; }
                catch(IOException) { /* Only replace missing or damaged components. */ }
            }
            files.Add((source,dest));
        }
        using var service = new ServiceController(Name);
        var running = service.Status == ServiceControllerStatus.Running;
        if(!running && service.Status != ServiceControllerStatus.Stopped) return 13;
        var staged = new List<(string dest,string temp,string? backup)>();
        int applied = 0;
        try {
            foreach(var (source,dest) in files) {
                var temp = Path.Combine(Root,Path.GetRandomFileName());
                staged.Add((dest,temp,File.Exists(dest)?temp+".bak":null));
                File.Copy(source,temp);
                if(dest!=Binary) Verify(temp,Files[Path.GetRelativePath(Path.Combine(Root,"game"),dest)]);
                else {
                    using var payload = File.OpenRead(source);
                    Verify(temp,Convert.ToHexString(SHA256.HashData(payload)));
                }
            }
            if(running) {
                service.Stop();
                service.WaitForStatus(ServiceControllerStatus.Stopped,TimeSpan.FromSeconds(30));
            }
            using var update=new Strategy.Install();
            try {
                if(Strategy.Active(Path.Combine(Root,"state"))) throw new IOException("Stop all managed game servers before repair.");
                update.Stage(Root);
                foreach(var (dest,temp,backup) in staged) {
                    if(backup==null) File.Move(temp,dest);
                    else File.Replace(temp,dest,backup);
                    applied++;
                }
                if(upgrade){
                    if(Strategy.Active(Path.Combine(Root,"state")) || File.Exists(mapFile) || File.Exists(teeFile) || File.Exists(raceFile))
                        throw new IOException("Stop all rooms before upgrading.");
                    config!.SetValue("Environment",(original as string[] ?? []).Append("PLAYBOUND_FORGE=1").ToArray(),RegistryValueKind.MultiString);
                    changedMode=true;
                }
                service.Start();
                WaitReady(service,sid,map,requireForge:upgrade);
                if(teeMap!=null)WaitReady(service,sid,teeMap,true);
                if(raceMap!=null)WaitReady(service,sid,raceMap,false,true);
                ConfigureRecovery();
                update.Commit();
            } catch {
                service.Refresh();
                if (service.Status!=ServiceControllerStatus.Stopped) {
                    service.Stop();
                    service.WaitForStatus(ServiceControllerStatus.Stopped,TimeSpan.FromSeconds(30));
                }
                if(changedMode){
                    if(original==null)config!.DeleteValue("Environment",false);
                    else config!.SetValue("Environment",original,RegistryValueKind.MultiString);
                }
                update.Dispose();
                foreach(var (dest,_,backup) in staged.Take(applied).Reverse()) {
                    if(backup==null) File.Delete(dest);
                    else File.Replace(backup,dest,null);
                }
                if(running) {
                    service.Start();
                    WaitReady(service,sid,map);
                }
                return 14;
            }
            foreach(var (_,_,backup) in staged) if(backup!=null) File.Delete(backup);
            return 0;
        } finally {
            foreach(var (_,temp,_) in staged) File.Delete(temp);
        }
    }
    public static int Execute(string op,string sid,Guid? cloud=null) {
        if(!new WindowsPrincipal(WindowsIdentity.GetCurrent()).IsInRole(WindowsBuiltInRole.Administrator))
            return 5;
        var owner = new SecurityIdentifier(sid);
        if (cloud.HasValue) {
            if (!WindowsIdentity.GetCurrent().IsSystem || !owner.IsWellKnown(WellKnownSidType.LocalSystemSid)) return 6;
        } else if (!owner.IsAccountSid()) return 6;
        string image = "\"" + Binary + "\" --service " + owner.Value;
        using var existing = Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Services\" + Name);
        if(existing != null && !string.Equals(existing.GetValue("ImagePath") as string,image,StringComparison.OrdinalIgnoreCase)) return 7;
        if(existing!=null && !string.Equals(existing.GetValue("ObjectName") as string,@"NT SERVICE\"+Name,StringComparison.OrdinalIgnoreCase)) return 7;
        foreach(var directory in new[]{Root,Path.Combine(Root,"game"),Path.Combine(Root,"game","baseoa"),Path.Combine(Root,"state")})
            if(Directory.Exists(directory) && (File.GetAttributes(directory)&FileAttributes.ReparsePoint)!=0) return 11;
        if(op is "--repair" or "--upgrade-forge") {
            if(existing==null || File.ReadAllText(Path.Combine(Root,"pilot.owner"))!=owner.Value) return 7;
            if(Strategy.Active(Path.Combine(Root,"state")))return 8;
            return Repair(owner.Value,op=="--upgrade-forge");
        }
        if(op=="--remove") {
            if(!File.Exists(Path.Combine(Root,"pilot.owner")) || File.ReadAllText(Path.Combine(Root,"pilot.owner"))!=owner.Value) return 7;
            if(existing==null || Strategy.Active(Path.Combine(Root,"state")) || File.Exists(Path.Combine(Root,"state","ddnet.running.map")) || File.Exists(Path.Combine(Root,"state","tee.running.map")) || File.Exists(Path.Combine(Root,"state","running.map"))) return 8;
            using var service = new ServiceController(Name);
            if(service.Status!=ServiceControllerStatus.Stopped) {
                service.Stop();
                service.WaitForStatus(ServiceControllerStatus.Stopped,TimeSpan.FromSeconds(20));
            }
            foreach(var entry in new[]{"machine.key","machine.key.tmp","paired.id"})
                File.Delete(Path.Combine(Root,"state",entry));
            Sc("delete",Name);
            foreach(var relative in Files.Keys) File.Delete(Path.Combine(Root,"game",relative));
            Strategy.Remove(Root);
            File.Delete(Binary);
            return 0;
        }
        if(existing!=null) return 9;
        if(Directory.Exists(Root) && (!File.Exists(Path.Combine(Root,"pilot.owner")) ||
            File.ReadAllText(Path.Combine(Root,"pilot.owner")) != owner.Value)) return 10;
        Directory.CreateDirectory(Root);
        if((File.GetAttributes(Root)&FileAttributes.ReparsePoint)!=0) return 11;
        File.WriteAllText(Path.Combine(Root,"pilot.owner"),owner.Value);
        Directory.CreateDirectory(Path.Combine(Root,"game","data","maps"));
        Directory.CreateDirectory(Path.Combine(Root,"game","baseoa"));
        foreach(var (relative,hash) in Files) {
            var dest = Path.Combine(Root,"game",relative);
            Directory.CreateDirectory(Path.GetDirectoryName(dest)!);
            File.Copy(Path.Combine(AppContext.BaseDirectory,"game",relative),dest,true);
            Verify(dest,hash);
        }
        using var install=new Strategy.Install();
        install.Stage(Root);
        File.Copy(Environment.ProcessPath!,Binary,true);
        var account = @"NT SERVICE\"+Name;
        Sc("create",Name,"binPath=",image,"start=","demand","obj=",account,"DisplayName=","PlayBound Native Pilot");
        try {
            var identity = (SecurityIdentifier)new NTAccount(account).Translate(typeof(SecurityIdentifier));
            var state = Directory.CreateDirectory(Path.Combine(Root,"state"));
            if ((state.Attributes & FileAttributes.ReparsePoint)!=0) throw new Exception("Invalid state directory.");
            var security = new DirectorySecurity();
            security.SetAccessRuleProtection(true,false);
            foreach(var principal in new[]{identity,new SecurityIdentifier(WellKnownSidType.LocalSystemSid,null),
                new SecurityIdentifier(WellKnownSidType.BuiltinAdministratorsSid,null)})
                security.AddAccessRule(new FileSystemAccessRule(principal,
                    principal==identity ? FileSystemRights.Modify : FileSystemRights.FullControl,
                    InheritanceFlags.ContainerInherit|InheritanceFlags.ObjectInherit,PropagationFlags.None,AccessControlType.Allow));
            state.SetAccessControl(security);
            using(var key=Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Services\"+Name,true)!)
                key.SetValue("Environment",cloud.HasValue
                    ? new[]{"DOTNET_BUNDLE_EXTRACT_BASE_DIR="+state.FullName, "PLAYBOUND_CLOUD_ID="+cloud.Value.ToString("D")}
                    : op=="--install-forge"
                    ? new[]{"DOTNET_BUNDLE_EXTRACT_BASE_DIR="+state.FullName, "PLAYBOUND_FORGE=1"}
                    : new[]{"DOTNET_BUNDLE_EXTRACT_BASE_DIR="+state.FullName}, RegistryValueKind.MultiString);
            using var service = new ServiceController(Name);
            service.Start();
            WaitReady(service,owner.Value,null);
            ConfigureRecovery();
            Sc("config",Name,"start=","auto");
            install.Commit();
            return 0;
        } catch {
            try { Sc("stop",Name); } catch { }
            Sc("delete",Name);
            throw;
        }
    }
}
