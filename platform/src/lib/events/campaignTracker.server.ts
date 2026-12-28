import { inflateSync } from "node:zlib";

// PR Tracker length-prefixed messages. Read the score and identity fields only.
// Never retain network addresses, names, chat or unreserved player hashes.
// Protocol reference: https://github.com/bonvious/prdemos
class Cursor {
  private at = 0;
  constructor(private readonly data:Buffer) {}
  get remaining(){return this.data.length-this.at;}
  take(n:number){
    if(n<0 || this.remaining<n)throw Error("Truncated Tracker message");
    this.at+=n;
    return this.data.subarray(this.at-n,this.at);
  }
  byte(){return this.take(1)[0];}
  word(){return this.take(2).readUInt16LE();}
  signed(){return this.take(2).readInt16LE();}
  text(){
    const end=this.data.indexOf(0,this.at);
    if(end<0)throw Error("Truncated Tracker string");
    const length=end-this.at;
    return this.take(length+1).toString("latin1",0,length);
  }
}

type Soldier={account:string; side:string; bot:false; kills?:number; deaths?:number};
function update(c:Cursor, slots:Map<number,Soldier>){
  while(c.remaining){
    const mask=c.word();
    const p=slots.get(c.byte());
    if(mask&1){
      const side=String(c.byte());
      if(p && side!=="0"){
        if(!["1","2"].includes(side) || (p.side && p.side!==side))throw Error("Tracker faction changed");
        p.side=side;
      }
    }
    if(mask&2)c.byte(); // Squad changes never change the campaign seat.
    if((mask&4) && c.signed()>=0){c.text();c.byte();}
    if(mask&8)c.byte();
    if(mask&16)c.word();
    if(mask&32)c.word();
    if(mask&64){const n=c.signed();if(p)p.kills=n>=0?n:undefined;}
    if(mask&256){const n=c.signed();if(p)p.deaths=n>=0?n:undefined;}
    if(mask&512)c.word();
    if(mask&2048)c.byte();
    if(mask&4096)c.byte();
    if(mask&8192)c.take(6);
    if(mask&16384)c.word();
    if(mask&32768)c.text();
  }
}

export function readTracker(file:Buffer, accounts:ReadonlySet<string>){
  const {buffer,engine}=inflateSync(file,{maxOutputLength:64*1024*1024,info:true}) as unknown as {buffer:Buffer; engine:{bytesWritten:number}};
  if(engine.bytesWritten!==file.length)throw Error("Unexpected trailing Tracker data");
  const stream=new Cursor(buffer);
  const slots=new Map<number,Soldier>();
  // The demo identifies a seat by slot until the next leave packet. A
  // returning soldier may be on a different faction and has fresh counters.
  const seen = new Set<string>();
  let map="", started=0, closed=false;
  const tickets=[0,0];
  let ticketUpdate=false;
  while(stream.remaining){
    const c=new Cursor(stream.take(stream.word()));
    const type=c.byte();
    if(closed || (!map && type!==0))throw Error("Unexpected Tracker boundary");
    switch(type){
      case 0:{
        if(map)throw Error("Multiple Tracker rounds");
        c.take(8);c.text();c.text();c.take(5);
        const name=c.text(), mode=c.text(), layer=c.byte();
        if(!name || mode!=="gpm_cq" || !layer)throw Error("Expected a conquest layer");
        map=[name,mode,layer].join(":");
        c.text();c.text();
        started=c.take(4).readUInt32LE()*1000;
        tickets[0]=c.word();tickets[1]=c.word();
        if(c.remaining===4)c.take(4);
        break;
      }
      case 0x11:
        while(c.remaining){
          const slot=c.byte();
          c.text();
          const account=c.text();
          c.text();
          if(slots.has(slot))throw Error("Tracker slot already occupied");
          if(accounts.has(account)){
            if(seen.has(account))throw Error("Repeated Tracker participant");
            seen.add(account);
            slots.set(slot,{account,side:"",bot:false});
          }
        }
        break;
      case 0x12: while(c.remaining)slots.delete(c.byte());break;
      case 0x10: update(c,slots);break;
      case 0x52: case 0x53: tickets[type-0x52]=c.signed();ticketUpdate=true;break;
      case 0xf0:closed=true;break;
      default:continue;
    }
    if(c.remaining)throw Error("Unexpected Tracker message length");
  }
  if(!closed || !started || !ticketUpdate || tickets.some(n=>n<0))throw Error("Incomplete Tracker result");
  const players=Array.from(slots.values());
  if(players.length!==accounts.size || new Set(players.map(p=>p.account)).size!==accounts.size ||
      players.some(p=>!p.side))throw Error("Missing or ambiguous Tracker participants");
  return {map,started,players,result:{kind:"territory" as const,tickets:tickets.map((remaining,i)=>({side:String(i+1),remaining}))}};
}
