import {expect,it,vi} from "vitest";
import {POST} from "./route";
vi.mock("@/lib/library",()=>({userFromLauncherBearer:async()=>({_id:"user"})}));
vi.mock("@/lib/db",()=>({default:vi.fn()}));
vi.mock("@/lib/discussion/rateLimit",()=>({checkRateLimit:async()=>({ok:true})}));
const call=(game:string)=>POST(new Request("http://localhost",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({user:"player",game})}));
it("scopes public RetroAchievements progress to the requested game and drops private fields",async()=>{
  vi.stubEnv("RETROACHIEVEMENTS_API_KEY","fixture");
  vi.stubGlobal("fetch",vi.fn(async()=>Response.json({ID:1,Title:"Example",ConsoleName:"Console",Achievements:{
    8:{Title:"First",DateEarnedHardcore:"2025-01-01",Author:"hidden"},9:{Title:"Last"}
  }})));
  try{
    expect((await call("x")).status).toBe(400);
    expect(fetch).not.toHaveBeenCalled();
    expect((await call("2")).status).toBe(422);
    expect(await (await call("1")).json()).toEqual({title:"Example",platform:"Console",awards:[
      {name:"First",earned:true,hardcore:true},{name:"Last",earned:false,hardcore:false}
    ]});
  }finally{vi.unstubAllGlobals();vi.unstubAllEnvs();}
});