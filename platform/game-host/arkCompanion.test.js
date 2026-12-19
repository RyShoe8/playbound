import {test} from "node:test";
import assert from "node:assert/strict";
import {parseWorld,parseTribe} from "./tools/ark-companion.mjs";
const cat=(...a)=>Buffer.concat(a);
const i=n=>{const b=Buffer.alloc(4);b.writeInt32LE(n);return b};
const f=n=>{const b=Buffer.alloc(4);b.writeFloatLE(n);return b};
const s=t=>cat(i(Buffer.byteLength(t)+1),Buffer.from(t+"\0"));
const obj=(cls,at=0)=>cat(Buffer.alloc(16),cls,i(0),i(0),i(0),i(0),i(1),f(80000),f(-16000),Buffer.alloc(16),i(at),i(0));
const prop=(key,type,bytes,sub=Buffer.alloc(0))=>cat(key,type,i(bytes.length),i(0),sub,bytes);
test("ASE v9 Island coordinates, creature name, level, no wild animals",()=>{
  const keys=["None","Rex_Character_BP_C","TargetingTeam","IntProperty","DinoID1","TamedName","StrProperty","MyCharacterStatusComponent","ObjectProperty","DinoCharacterStatusComponent_BP_C","BaseCharacterLevel"];
  const n=k=>cat(i(k),i(0));
  const dino=team=>cat(prop(n(3),n(4),i(team)),prop(n(5),n(4),i(62)),prop(n(6),n(7),s("Beans")),prop(n(8),n(9),cat(i(0),i(2))),n(1));
  const p=dino(55000),wild=dino(100),status=cat(prop(n(11),n(4),i(42)),n(1));
  const names=cat(i(keys.length),...keys.map(s));
  const records=cat(i(1),s("TheIsland"),i(0),i(0),i(3),obj(n(2)),obj(n(2),p.length),obj(n(10),p.length+wild.length));
  const offset=26+records.length;
  const bytes=cat(Buffer.from([9,0]),i(offset),i(0),i(offset),i(offset+names.length),f(1),i(2),records,names,p,wild,status);
  const out=parseWorld(bytes);
  assert.equal(out.length,1);
  assert.deepEqual([out[0].level,out[0].lat,out[0].lon,out[0].name],[42,48,60,"Beans"]);
  assert.throws(()=>parseWorld(bytes.subarray(0,61)));
});
test("tribe log is newest first and contains no private fields",()=>{
  const data=cat(prop(s("TribeName"),s("StrProperty"),s("Red")),prop(s("TribeLog"),s("ArrayProperty"),cat(i(2),s("first"),s("<RichColor>last</>")),s("StrProperty")),s("None"));
  const header=obj(s("Tribe"));
  assert.deepEqual(parseTribe(cat(i(1),i(1),obj(s("Tribe"),8+header.length),prop(s("TribeData"),s("StructProperty"),data,s("TribeData")),s("None"))),{name:"Red",logs:["last","first"]});
  assert.throws(()=>parseTribe(Buffer.alloc(12)));
});