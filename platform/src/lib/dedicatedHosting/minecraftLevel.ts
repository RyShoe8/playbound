import {gunzip} from "node:zlib";
import {promisify} from "node:util";

const unzip = promisify(gunzip);

// Read only selected level.dat fields. Never construct a tree from user keys
// or return raw inventories, generation seeds or arbitrary player NBT.
export async function minecraftLevel(encoded: string, bedrock: boolean, inventory=false) {
  const items:{name:string;type:string;group:string;details:string[]}[]=[];
  let stack:Record<string,number|string>={};
  if (!encoded || encoded.length > 4 * 1024 * 1024) throw Error("Invalid level");
  const raw = Buffer.from(encoded,"base64");
  const bytes = bedrock ? raw.subarray(8) : await unzip(raw,{maxOutputLength: 4 * 1024 * 1024});
  if (bedrock && raw.readUInt32LE(4) !== bytes.length) throw Error("Incomplete level");
  const view = new DataView(bytes.buffer,bytes.byteOffset,bytes.length);
  let cursor = 0, remaining = 60000;
  function take(n: number) {
    if (n < 0 || cursor+n > bytes.length) throw Error("Invalid NBT length");
    cursor += n;
    return cursor-n;
  }
  const byte = () => view.getUint8(take(1));
  const int = () => view.getInt32(take(4),bedrock);
  function string() {
    const n = view.getUint16(take(2),bedrock);
    const offset = take(n);
    return n > 256 ? "" : bytes.toString("utf8",offset,offset+n);
  }
  const values = new Map<string,number|string>();
  const allowed = new Set(["LevelName","SpawnX","SpawnY","SpawnZ","Difficulty","GameType","DayTime","Time","hardcore","DataVersion"]);
  function parse(type:number,scope:string,key:string,depth:number) {
    if (--remaining < 0 || depth > 48) throw Error("Excessive NBT");
    const keep = scope==="world" && allowed.has(key);
    if (type===10) {
      const child = scope==="root" ? (inventory?"player":bedrock?"world":"container") : scope==="stack"?"item":
        scope==="container" && key==="Data" ? "world" : scope==="world" && key==="spawn" ? "spawn" : "";
      for(let tag=byte();tag;tag=byte()) parse(tag,child,string(),depth+1);
    } else if(type===9) {
      const tag=byte(), count=int();
      if(count<0 || count>remaining) throw Error("Invalid list");
      const bag=scope==="player" && (key==="Inventory" || key==="EnderItems");
      if(bag && (count>256 || (count && tag!==10)))throw Error("Invalid inventory");
      for(let i=0;i<count;i++){
        if(bag)stack={};
        parse(tag,bag?"stack":"","",depth+1);
        if(bag && typeof stack.id==="string" && /^[a-z0-9_.-]+:[a-z0-9_.\/-]+$/.test(stack.id)){
          const size=stack.count??stack.Count??1;
          items.push({name:stack.id,type:"× "+size,group:key==="Inventory"?"Inventory":"Ender chest",details:stack.Slot===undefined?[]:["Slot "+stack.Slot]});
        }
      }
    } else if(type===7 || type===11 || type===12) {
      const count=int();
      if(scope==="spawn" && key==="pos" && type===11 && count===3) {
        for(const axis of ["SpawnX","SpawnY","SpawnZ"])values.set(axis,int());
      } else take(count*(type===7?1:type===11?4:8));
    } else if(type===8) {
      const text=string();
      if(scope==="item" && key==="id")stack.id=text;
      if(keep && key==="LevelName")values.set(key,text);
    } else if(type>=1 && type<=6) {
      const offset=take([0,1,2,4,8,4,8][type]);
      const item=scope==="item" && ["Slot","Count","count"].includes(key);
      if((item||keep) && type<=4 && key!=="LevelName") {
        const n=type===1?view.getInt8(offset):type===2?view.getInt16(offset,bedrock):
          type===3?view.getInt32(offset,bedrock):Number(view.getBigInt64(offset,bedrock));
        if(item && Number.isSafeInteger(n))stack[key]=n;
        else if(keep && Number.isSafeInteger(n))values.set(key,n);
      }
    } else throw Error("Unknown NBT tag");
  }
  if(byte()!==10)throw Error("Invalid root");
  parse(10,"root",string(),0);
  if(inventory)return {items};
  if(!values.size)throw Error("No world metadata");
  const mode=["Survival","Creative","Adventure","Spectator"][Number(values.get("GameType"))];
  const difficulty=["Peaceful","Easy","Normal","Hard"][Number(values.get("Difficulty"))];
  const ticks=Number(values.get("DayTime") ?? values.get("Time"));
  const details=[mode,difficulty,values.get("hardcore")===1?"Hardcore":null,
    ticks>=0?"Day "+Math.floor(ticks/24000):null].filter(Boolean);
  const axes=["SpawnX","SpawnY","SpawnZ"].map(key=>values.get(key));
  if(axes.every(Number.isFinite))details.push("Spawn XYZ  "+axes.join(", "));
  return {markers:[{name:values.get("LevelName")||"World",type:bedrock?"Bedrock":"Java",group:"Level",details}],
    saved:null,events:[],warnings:[]};
}
