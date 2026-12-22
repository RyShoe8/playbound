using System.Diagnostics;
using System.Text;
using System.Text.Json;

sealed partial class StrategyRoom {
    // Only a loopback process started by Forge may receive the initial claim.
    // Confirm administrator access again after a full restart before opening the room.
    Task<bool>? factorySetup;
    bool factoryNetwork;
    // FactoryGame ignores -UserDir for the per-port claim. The service and
    // the interactive trial each use the profile of their own Windows identity.
    string FactorySettings => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        "FactoryGame","Saved","SaveGames","ServerSettings."+Port+".sav");

    async Task<bool> ConfigureFactory(Process child,bool network){
        bool Owner()=>!child.HasExited && OwnsListener(child.Id,Port,2);
        using var handler=new HttpClientHandler{
            AllowAutoRedirect=false,UseProxy=false,UseCookies=false,
            // The game creates its own local certificate. Never accept external endpoints.
            ServerCertificateCustomValidationCallback=(req,_,_,_)=>req.RequestUri?.IsLoopback==true && Owner()
        };
        using var client=new HttpClient(handler){Timeout=TimeSpan.FromSeconds(4),MaxResponseContentBufferSize=65536};
        async Task<string?> Call(string function,object data,string? token=null){
            if(!Owner())return null;
            using var request=new HttpRequestMessage(HttpMethod.Post,$"https://127.0.0.1:{Port}/api/v1"){
                Content=new StringContent(JsonSerializer.Serialize(new {function,data}),Encoding.UTF8,"application/json")
            };
            if(token!=null)request.Headers.Authorization=new("Bearer",token);
            using var response=await client.SendAsync(request);
            if(!response.IsSuccessStatusCode)return null;
            if(token!=null)return "ok";
            using var json=JsonDocument.Parse(await response.Content.ReadAsByteArrayAsync());
            if(!json.RootElement.TryGetProperty("data",out var body))return null;
            return body.TryGetProperty("authenticationToken",out var key) || body.TryGetProperty("AuthenticationToken",out key)
                ?key.GetString():null;
        }
        var password=JoinPassword(home,"sat");
        var admin=JoinPassword(home,"sat",admin:true);
        for(int attempt=0;attempt<120 && !child.HasExited;attempt++){
            try{
                if(Owner()){
                    if(!network){
                        var initial=await Call("PasswordlessLogin",new {minimumPrivilegeLevel="InitialAdmin"});
                        if(!string.IsNullOrEmpty(initial))
                            await Call("ClaimServer",new {serverName="PlayBound",adminPassword=admin},initial);
                    }
                    var token=await Call("PasswordLogin",new {minimumPrivilegeLevel="Administrator",password=admin});
                    if(!string.IsNullOrEmpty(token) &&
                       (network || await Call("SetClientPassword",new {password},token)!=null) &&
                       await Call("PasswordLogin",new {minimumPrivilegeLevel="Client",password})!=null)return true;
                }
            }catch(Exception e)when(e is HttpRequestException or TaskCanceledException or JsonException){}
            await Task.Delay(1000);
        }
        return false;
    }
}
