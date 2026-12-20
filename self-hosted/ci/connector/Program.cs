using System.IO.Pipes;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

var id = Guid.NewGuid();
Environment.SetEnvironmentVariable("PLAYBOUND_CLOUD_ID",id.ToString());
var tmp=Directory.CreateTempSubdirectory("pb-cloud-fixture-");
try {
    using var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(15));
    var fake=new Gateway(id);
    using var client=new HttpClient(fake);
    var pipeId="offline-"+id;
    using var pipe=new NamedPipeServerStream("PlayBound.NativePilot."+pipeId,PipeDirection.InOut,1,
        PipeTransmissionMode.Byte,PipeOptions.Asynchronous);
    var poll=new CloudConnector(client).Poll(tmp.FullName,pipeId,deadline.Token);
    await pipe.WaitForConnectionAsync(deadline.Token);
    using var reader=new StreamReader(pipe);
    var command=await reader.ReadLineAsync(deadline.Token);
    if (command!="{\"action\":\"restart\",\"map\":\"oa_dm3\"}") throw new Exception("Wrong pipe operation");
    await pipe.WriteAsync("{\"limit\":16,\"backup\":false,\"savedMap\":\"oa_dm3\",\"rooms\":[{\"port\":27960,\"state\":\"online\",\"map\":\"oa_dm3\",\"players\":1}]}\n"u8.ToArray(),deadline.Token);
    await poll;
    if(fake.Acks!=2 || fake.Claims!=1)throw new Exception("Cloud job replay failed");
    Console.WriteLine("Windows offline claim, poll, pipe, duplicate restart, ack and revocation passed.");
}finally{tmp.Delete(true);}

sealed class Gateway(Guid id) : HttpMessageHandler {
    public int Acks,Claims;
    readonly Guid job=Guid.NewGuid();
    string? identity;
    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage r,CancellationToken cancel){
        var payload=await r.Content!.ReadFromJsonAsync<JsonElement>(cancel);
        if(payload.GetProperty("id").GetGuid()!=id)throw new InvalidOperationException();
        var key=r.Headers.Authorization!.Parameter!;
        var op=payload.GetProperty("op").GetString();
        if(op=="cloud"){
            if (key.Length!=64) throw new InvalidOperationException();
            identity=key;
            Claims++;
            return Ok(new{id});
        }
        if(op=="poll" && key==identity){
            if(Acks==2)return new(HttpStatusCode.Forbidden);
            return Ok(new{job=new{key=job,lease=new string('a',64),payload=new{action="restart",map="oa_dm3"}}});
        }
        if(op!="ack" || key!=new string('a',64) || !payload.GetProperty("ok").GetBoolean()
            || payload.GetProperty("key").GetGuid()!=job || payload.GetProperty("output").GetProperty("players").GetInt32()!=1)
            throw new InvalidOperationException();
        Acks++;
        return Ok(new{ok=true});
    }
    static HttpResponseMessage Ok(object value)=>new(HttpStatusCode.OK){Content=JsonContent.Create(value)};
}
