import {describe,expect,it,vi} from "vitest";
import {gzipSync} from "node:zlib";
import {minecraftLevel} from "./minecraftLevel";
import {readWorldPanel} from "./worldPanel";
import {filesOnHost} from "@/lib/gameHost/client";

vi.mock("@/lib/discussion/rateLimit",()=>({checkRateLimit:async()=>({ok:true})}));
vi.mock("@/lib/gameHost/client",()=>({filesOnHost:vi.fn()}));

function fixture(le:boolean){
  const n=(v:number,len=4)=>{const b=Buffer.alloc(len);if(le)b.writeIntLE(v,0,len);else b.writeIntBE(v,0,len);return b};
  const str=(s:string)=>Buffer.concat([n(s.length,2),Buffer.from(s)]);
  const root=Buffer.concat([n(10,1),str(""),...(le?[]:[n(10,1),str("Data")]),
    n(8,1),str("LevelName"),str("Meadow"),n(8,1),str("Seed"),str("PRIVATE"),
    n(3,1),str("SpawnX"),n(-4),n(3,1),str("SpawnY"),n(65),n(3,1),str("SpawnZ"),n(22),
    n(10,1),str("Player"),n(8,1),str("LevelName"),str("PRIVATE"),n(0,le?2:3)]);
  return (le?Buffer.concat([n(10),n(root.length),root]):gzipSync(root)).toString("base64");
}
describe("World panel",()=>{
  it("reads only requested Java item IDs, counts and slots",async()=>{
    const id="12345678-1234-1234-1234-123456789abc";
    const raw=Buffer.from("0a0000090009496e76656e746f72790a000000010800026964000f6d696e6563726166743a73746f6e65010005436f756e7403010004536c6f74020800046e6f74650007505249564154450000","hex");
    vi.mocked(filesOnHost).mockResolvedValueOnce({ok:true,data:{contentBase64:gzipSync(raw).toString("base64")}});
    const reply=await readWorldPanel("room","minecraft-java",id);
    expect(filesOnHost).toHaveBeenLastCalledWith("room",{gameSlug:"minecraft-java",action:"read",path:"playerdata/"+id+".dat"});
    expect(reply).toMatchObject({data:{items:[{name:"minecraft:stone",type:"× 3",details:["Slot 2"]}]}});
    expect(JSON.stringify(reply)).not.toContain("PRIVATE");
    expect(await readWorldPanel("room","minecraft-java","../other")).toMatchObject({status:400});
    expect(await readWorldPanel("room","minecraft-bedrock",id)).toMatchObject({status:400});
  });

  it.each([true,false])("reads the correct Minecraft layout (bedrock=%s)",async le=>{
    const gameSlug=le?"minecraft-bedrock":"minecraft-java";
    vi.mocked(filesOnHost).mockResolvedValueOnce({ok:true,data:{contentBase64:fixture(le)}});
    const response=await readWorldPanel("room",gameSlug);
    expect(filesOnHost).toHaveBeenLastCalledWith("room",{action:"read",path:"level.dat",gameSlug});
    expect(response).toMatchObject({data:{markers:[{name:"Meadow",details:["Spawn XYZ  -4, 65, 22"]}]}});
    expect(JSON.stringify(response)).not.toContain("PRIVATE");
  });
  it("rejects truncated and oversized data",async()=>{
    await expect(minecraftLevel(fixture(true).slice(0,40),true)).rejects.toThrow();
    await expect(minecraftLevel(gzipSync(Buffer.alloc(5*1024*1024)).toString("base64"),false)).rejects.toThrow();
  });
  it("limits dispatch to known recipes and validates collections",async()=>{
    expect(await readWorldPanel("room","../other")).toMatchObject({status:400});
    vi.mocked(filesOnHost).mockResolvedValueOnce({ok:true,data:{markers:[]}});
    expect(await readWorldPanel("room","terraria")).toMatchObject({status:409});
    expect(filesOnHost).toHaveBeenLastCalledWith("room",{action:"save-summary",gameSlug:"terraria"});
  });
});
