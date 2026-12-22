import test from "node:test";
import assert from "node:assert/strict";
import {connectedInputs} from "../../platform/public/library-owned/inputDevices.mjs";

test("two matching controllers have independent links even across empty slots",()=>{
  const [first,second]=connectedInputs([null,{id:"USB gamepad"},null,{id:"USB gamepad"}]);
  assert.notEqual(first.key,second.key);
  assert.equal(first.key,connectedInputs([{id:"T.Flight HOTAS 4"},{id:"USB gamepad"}])[1].key);
  assert.equal(second.kind,"Controller");
  assert.equal(second.name,"USB gamepad #2");
});
test("flight controls are recognized without treating disconnected inputs as present",()=>{
  const devices=connectedInputs([{id:"Controller",connected:false},{id:"T.Flight HOTAS 4"},{id:"T.16000M"}]);
  assert.deepEqual(devices.map(d=>d.kind),["Flight stick","Flight stick"]);
  assert.deepEqual(connectedInputs(undefined),[]);
});
