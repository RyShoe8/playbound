import {afterEach,expect,it,vi} from "vitest";
import {GET,POST} from "./route";
const {user,docs}=vi.hoisted(()=>({user:{id:"web"},docs:new Map()}));
vi.mock("next-auth/next",()=>({getServerSession:async()=>({user})}));
vi.mock("@/lib/auth",()=>({authOptions:{}}));
vi.mock("@/lib/library",()=>({userFromLauncherBearer:async()=>({_id:"web"})}));
vi.mock("@/lib/discussion/rateLimit",()=>({checkRateLimit:async()=>({ok:true})}));
vi.mock("@/lib/db",()=>({default:async()=>({connection:{collection:()=>({
  findOne:async({_id}:{_id:string})=>docs.get(_id),
  updateOne:async({_id}:{_id:string},data:{$set:Record<string,unknown>})=>{
    const row=docs.get(_id)||{};
    for(const [key,value] of Object.entries(data.$set)){
      if(key.startsWith("matches."))row.matches[key.slice(8)]=value;
      else row[key]=value;
    }
    docs.set(_id,row);
  },
  deleteOne:async({_id}:{_id:string})=>docs.delete(_id),
})}})}));
function send(body:object){
  return POST(new Request("https://playbound.club/api/library/retro-profile",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)}));
}
afterEach(()=>{docs.clear();user.id="web";vi.unstubAllEnvs();vi.unstubAllGlobals()});
it("links once by stable profile id, scopes progress, remembers a console and unlinks",async()=>{
  const ulid="A".repeat(26);
  const fetcher=vi.fn(async(url:URL)=>Response.json(url.pathname.includes("GetUserProfile")?
    {User:"Rook",ULID:ulid,TotalPoints:80}:
    {Results:[{GameID:2,Title:"X",ConsoleName:"NES",MaxPossible:5,NumAwarded:3,NumAwardedHardcore:1}],Total:1}));
  vi.stubEnv("RETROACHIEVEMENTS_API_KEY","fixture");
  vi.stubGlobal("fetch",fetcher);
  expect((await send({action:"link",user:"Rook"})).status).toBe(200);
  expect(fetcher.mock.calls[1][0].searchParams.get("u")).toBe(ulid);
  expect((await send({action:"select",id:3,slug:"x"})).status).toBe(400);
  expect((await send({action:"select",id:2,slug:"x"})).status).toBe(200);
  user.id="another";
  const get=(auth=false)=>GET(new Request("https://playbound.club/api/library/retro-profile",{headers:auth?{authorization:"Bearer abc"}:{}})).then(r=>r.json());
  expect(await get()).toEqual({user:null});
  const data=await get(true);
  expect(data.matches.x).toBe(2);
  expect(data.ulid).toBeUndefined();
  expect(fetcher).toHaveBeenCalledTimes(2);
  user.id="web";
  await send({action:"unlink"});
  expect(await get(true)).toEqual({user:null});
});
