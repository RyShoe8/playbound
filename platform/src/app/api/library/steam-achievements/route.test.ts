vi.mock("@/lib/auth",()=>({authOptions:{}}));
vi.mock("next-auth/next",()=>({getServerSession:async()=>({user:{id:"signed-in"}})}));
import {beforeEach,describe,it,expect,vi} from "vitest";
vi.mock("@/lib/library",()=>({userFromLauncherBearer:vi.fn()}));
vi.mock("@/lib/db",()=>({default:vi.fn()}));
vi.mock("@/lib/discussion/rateLimit",()=>({checkRateLimit:async()=>({ok:true})}));
import {userFromLauncherBearer} from "@/lib/library";
import {POST} from "./route";
const call=(steamId="76561198000000000")=>POST(new Request("http://localhost",{method:"POST",headers:{authorization:"Bearer fixture","Content-Type":"application/json"},body:JSON.stringify({appId:"440",steamId})}));
describe("public Steam progress",()=>{
  beforeEach(()=>{
    vi.stubEnv("STEAM_WEB_API_KEY","fixture");
    vi.stubGlobal("fetch",vi.fn());
    vi.mocked(userFromLauncherBearer).mockResolvedValue({_id:"u"} as never);
    return ()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();};
  });
  it("rejects signed-out and malformed requests before contacting Steam",async()=>{
    expect((await call("0")).status).toBe(400);
    vi.mocked(userFromLauncherBearer).mockResolvedValue(null as never);
    expect((await call()).status).toBe(401);
    expect(fetch).not.toHaveBeenCalled();
  });
  it("returns only display fields and never user IDs",async()=>{
    vi.mocked(fetch).mockResolvedValue(Response.json({playerstats:{steamID:"76561198000000000",success:true,achievements:[
      {apiname:"one",name:"First",achieved:1,unlocktime:123},{apiname:"two",achieved:0}
    ]}}));
    const response=await call();
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.json()).toEqual({awards:[{name:"First",earned:true,time:123},{name:"two",earned:false,time:0}]});
  });
  it("distinguishes a private profile from zero unlocks",async()=>{
    vi.mocked(fetch).mockResolvedValue(Response.json({playerstats:{success:false}}));
    expect((await call()).status).toBe(422);
  });
});