import net from "node:net";

export const frontierRecipe = {
  portStart:28611, portEnd:28622, portSpan:3, portStride:3, protocol:"tcp",
  startupReadyTimeoutMs:125000, startupGraceMs:1000,
  binaries:["/opt/playbound-frontier/frontier_proxy.py"], cwd:()=>"/",
  args(port,ctx){
    const slots=ctx.settings?.maxPlayers;
    if (!ctx.managed || !ctx.customerOwned || ctx.testSpawn || ctx.mod || ctx.editionSlug ||
        !/^[a-f0-9]{24}$/.test(ctx.partyId) || !Number.isInteger(port) || port<28611 ||
        port>28620 || (port-28611)%3 || !Number.isInteger(slots) || slots<2 || slots>8)
      throw Error("Frontier requires a private base room for 2 to 8 hunters");
    return [ctx.partyId,String(port),String(slots)];
  }
};

export async function hunterLogin(room,member,connect=path=>net.createConnection(path)) {
  const id=room?.communityServerId;
  if (!room?.customerOwned || room.gameSlug!=="monster-hunter-frontier" ||
      !/^[a-f0-9]{24}$/.test(id) || typeof member!=="string" || !/^[a-f0-9]{24}$/.test(member))
    throw Error("Invalid hunter request");
  return new Promise((resolve,reject)=>{
    const socket=connect("/run/playbound-frontier/"+id+".sock");
    const fail=()=>{socket.destroy();reject(Error("Hunter login unavailable"));};
    let data="";
    socket.setTimeout(5000,fail);
    socket.once("error",fail);
    socket.once("connect",()=>socket.write(member));
    socket.on("data",buf=>{data+=buf;if(data.length>128)fail();});
    socket.once("end",()=>{
      try{
        const [username,password]=JSON.parse(data);
        if(!/^pb[a-f0-9]{12}$/.test(username)||!/^[a-zA-Z0-9_-]{20}$/.test(password))return fail();
        resolve({username,password});
      }catch{fail();}
    });
  });
}
