import {deflateSync} from "node:zlib";

const text=(s:string)=>Buffer.from(s+"\0","latin1");
function word(value:number){
  const b=Buffer.alloc(2);
  b.writeUInt16LE(value);
  return b;
}
function frame(type:number,...parts:Buffer[]){
  const data=Buffer.concat([Buffer.from([type]),...parts]);
  return Buffer.concat([word(data.length),data]);
}

export function demo(start:number,close=true,transfer=false){
  const clock=Buffer.alloc(4);
  clock.writeUInt32LE(start/1000);
  return deflateSync(Buffer.concat([
    frame(0,Buffer.alloc(8),text("host"),text("server"),Buffer.alloc(5),text("black_gold"),text("gpm_cq"),
      Buffer.from([64]),text("A"),text("B"),clock,word(500),word(500)),
    ...["1","2","extra"].map((id,i)=>frame(0x11,Buffer.from([i]),text("Name"),text(id),text(""))),
    frame(0x10,word(65),Buffer.from([0,1]),word(5),word(65),Buffer.from([1,2]),word(2)),
    frame(0x10,word(transfer?1:2),Buffer.from([0,2])),
    frame(0x52,word(20)),frame(0x53,word(0)),
    frame(0x52,word(2)),
    ...(close?[frame(0xf0)]:[]),
  ])).toString("base64");
}

export function report(reporter:string,end=0,defeated=1,extra:Record<string,string|number>={}){
  const values={PL_0:"1/Atreides",PL_1:"2/Ordos",SPC0:0,SPC1:0,DED0:Number(defeated===0),DED1:Number(defeated===1),
    ACCN:reporter,TICK:500,NUMP:2,AIPL:0,ENDS:end,SCEN:"arena",...extra};
  const body=Buffer.concat([Buffer.alloc(4),...Object.entries(values).map(([key,value])=>{
    const str=typeof value==="string"?text(value):null;
    const size=str?.length??4;
    const field=Buffer.alloc(8+Math.ceil(size/4)*4);
    field.write(key);field.writeUInt16BE(str?7:6,4);field.writeUInt16BE(size,6);
    if(str)str.copy(field,8);else field.writeUInt32BE(Number(value),8);
    return field;
  })]);
  body.writeUInt16BE(body.length);
  return body.toString("base64");
}

export function rescue(success=true){
  return {source:"nmrih",connections:[{player_id:21,account:"1"},{player_id:7,account:"2"}],
    events:[{name:"nmrih_round_begin"},{name:"extraction_begin"},
      ...(success?[{name:"player_extracted",player_id:7},{name:"extraction_complete"}]:[{name:"extraction_expire"}])]};
}
