using System.Diagnostics;
using System.Security.Cryptography;
using System.Runtime.InteropServices;

sealed partial class StrategyRoom {
    // Trackmania checks Windows commit headroom before starting its logger.
    // Below 5 GiB it waits for a modal confirmation no service can answer.
    [StructLayout(LayoutKind.Sequential)]
    struct MemoryStatus {
        public uint size,load;
        public ulong totalPhysical,availablePhysical,totalCommit,availableCommit,totalVirtual,availableVirtual,extended;
    }
    [DllImport("kernel32.dll",SetLastError=true)]
    static extern bool GlobalMemoryStatusEx(ref MemoryStatus status);

    internal sealed class LowCommitException() : IOException(
        "Trackmania needs 5 GB of available Windows commit space. Close unused apps or servers and try again.");

    static void RequireTrackmaniaMemory(){
        var status=new MemoryStatus{size=(uint)Marshal.SizeOf<MemoryStatus>()};
        if(!GlobalMemoryStatusEx(ref status))throw new System.ComponentModel.Win32Exception();
        if(status.availableCommit < 5UL*1024*1024*1024)
            throw new LowCommitException();
    }

    internal static void StageClassic(Strategy p,string dir,bool trial){
        if(p.mod=="bf42"){
            var folder=Directory.CreateDirectory(Path.Combine(dir,"Mods","bf1942","Settings")).FullName;
            File.WriteAllLines(Path.Combine(folder,"ServerSettings.con"),[
                "game.serverName \"PlayBound\"","game.serverInternet 0","game.serverDedicated 1",
                "game.serverIP "+(trial?"127.0.0.1":"0.0.0.0"),"game.serverPort 14567","game.serverMaxPlayers 16",
                "game.gameSpyLANPort 0","game.gameSpyPort 0","game.ASEPort 0","game.serverPunkBuster 0","game.serverTicketRatio 100"]);
            File.WriteAllLines(Path.Combine(folder,"MapList.con"),["game.addLevel berlin GPM_CQ bf1942","game.setCurrentLevel berlin GPM_CQ bf1942"]);
        }
        if(p.mod=="tm"){
            OwnerPackages.CheckTrackmania(dir);
            var config=Directory.CreateDirectory(Path.Combine(dir,"UserData","Config")).FullName;
            var maps=Directory.CreateDirectory(Path.Combine(dir,"UserData","Maps","MatchSettings")).FullName;
            string account(string level)=>"<level><name>"+level+"</name><password>"+Convert.ToHexString(RandomNumberGenerator.GetBytes(16))+"</password></level>";
            File.WriteAllText(Path.Combine(config,"playbound.txt"),"<dedicated><authorization_levels>"+account("SuperAdmin")+account("Admin")+account("User")+
                "</authorization_levels><server_options><name>PlayBound</name><max_players>16</max_players><hide_server>1</hide_server></server_options>"+
                "<system_config><title>Trackmania</title><server_port>23520</server_port><xmlrpc_port>23521</xmlrpc_port><xmlrpc_allowremote>False</xmlrpc_allowremote></system_config></dedicated>");
            File.WriteAllText(Path.Combine(maps,"playbound.txt"),"<playlist><gameinfos><game_mode>0</game_mode><script_name>Trackmania/TM_TimeAttack_Online</script_name></gameinfos><startindex>0</startindex>"+
                string.Concat(Enumerable.Range(1,25).Select(n=>$"<map><file>Campaigns/Training/Training - {n:00}.Map.Gbx</file></map>"))+"</playlist>");
        }
    }

    string[] ClassicArguments(string dir, ProcessStartInfo info,string ip){
        switch(profile.mod){
            case "mohaa":return ["+set","dedicated","1","+set","net_ip",ip,"+set","net_port",Port.ToString(),"+set","fs_homepath",World,
                "+set","sv_hostname","PlayBound","+set","sv_gamespy","0","+set","sv_maxclients","16","+set","g_gametype","1","+map","dm/mohdm1"];
            case "bf42":return ["+game","bf1942"];
            case "tm":
                RequireTrackmaniaMemory();
                return ["/lan","/dedicated_cfg=playbound.txt","/game_settings=MatchSettings/playbound.txt","/nodaemon"];
            case "rvgl":return ["-lobby","-profile","PlayBound","-serverport",Port.ToString(),"-nosound","-window","640","480"];
            case "hx":
                var system=info.WorkingDirectory=Path.Combine(dir,"System");
                var ini=Path.Combine(World,"HX.ini");
                var user=Path.Combine(World,"HXUser.ini");
                var password=JoinPassword(home,"hx");
                var settings=new Dictionary<string,string>(StringComparer.OrdinalIgnoreCase){
                    ["ServerName"]="PlayBound",["DoUplink"]="False",["AllowDownloads"]="False",["GamePassword"]=password,
                    ["Port"]=Port.ToString(),["MaxPlayers"]="8",["SavePath"]=Directory.CreateDirectory(Path.Combine(World,"CoopSave")).FullName,
                    ["CachePath"]=Directory.CreateDirectory(Path.Combine(World,"Cache")).FullName};
                File.WriteAllLines(ini,File.ReadLines(Path.Combine(system,"HXDefault.ini")).Select(line=>{
                    var key=line.Split('=',2)[0];
                    return settings.TryGetValue(key,out var value)?key+"="+value:line;
                }));
                if(!File.Exists(user))File.Copy(Path.Combine(system,"HXDefUser.ini"),user);
                return ["server","01_NYC_UNATCOIsland","-ini="+ini,"-userini="+user,"-log=HXServer.log","-multihome="+ip];
            default:throw new InvalidDataException();
        }
    }
}
