import {beforeEach,expect,it,vi} from "vitest";
import {POST} from "./route";
import {getPresenceViewer} from "@/lib/presenceAuth";
import {userFromLauncherBearer} from "@/lib/library";
import {receivers,queueTransfer} from "@/lib/devices/transfer";

vi.mock("@/lib/db",()=>({default:async()=>{}}));
vi.mock("@/lib/preview",()=>({inPreview:()=>true}));
vi.mock("@/lib/requestIncludesTesting",()=>({canAccessTesting:()=>false}));
vi.mock("@/lib/presenceAuth",()=>({getPresenceViewer:vi.fn(async()=>({id:"browser"}))}));
vi.mock("@/lib/library",()=>({userFromLauncherBearer:vi.fn(async()=>({_id:"launcher"}))}));
vi.mock("@/lib/catalog",()=>({getGame:async()=>({title:"Sample"})}));
vi.mock("@/lib/editions",()=>({getEditionBySlug:async()=>({name:"Classic"})}));
vi.mock("@/lib/devices/transfer",async importOriginal=>({
  ...await importOriginal<typeof import("@/lib/devices/transfer")>(),
  receivers:vi.fn(async()=>[]),queueTransfer:vi.fn(async()=>({id:"ticket"}))
}));
const device="1234567890abcdef12345678";
const target={gameSlug:"sample",editionSlug:"classic",intent:"install"};
const request=(data:object,desktop=true)=>POST(new Request("https://playbound.club/api/launcher/transfer",{
  method:"POST",headers:{"content-type":"application/json",...(desktop && {authorization:"Bearer fixture","x-playbound-sender":"local"})},
  body:JSON.stringify(data)
}));
beforeEach(()=>vi.clearAllMocks());
it("excludes the sending launcher and never uses browser credentials for it",async()=>{
  expect((await request({action:"devices"})).status).toBe(200);
  expect(receivers).toHaveBeenCalledWith("launcher",expect.any(Date),"local");
  expect(getPresenceViewer).not.toHaveBeenCalled();
  vi.mocked(userFromLauncherBearer).mockResolvedValueOnce(null);
  expect((await request({action:"devices"})).status).toBe(401);
  expect(receivers).toHaveBeenCalledTimes(1);
});
it("delivers the selected edition to exactly one destination for either sender",async()=>{
  for(const desktop of [true,false]) {
    expect((await request({action:"send",device,target},desktop)).status).toBe(201);
    expect(queueTransfer).toHaveBeenLastCalledWith(desktop?"launcher":"browser",device,target,"Sample · Classic");
  }
});
it("requires a device and an install intent for desktop requests",async()=>{
  for(const body of [{action:"send",target},{action:"send",device,target:{gameSlug:"sample"}},
    {action:"send",device,target:{...target,intent:"play"}}]){
    expect((await request(body)).status).toBe(400);
  }
  expect(queueTransfer).not.toHaveBeenCalled();
});
