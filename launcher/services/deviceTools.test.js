"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const path=require("node:path");
const fs=require("node:fs");
const {deviceTools}=require("./deviceTools");

test("device shortcuts are installed-only and rechecked when opened",async t=>{
  const root=fs.mkdtempSync(path.join(require("node:os").tmpdir(),"pb-tools-"));
  const original=process.env.ProgramFiles;
  t.after(()=>{
    if(original===undefined)delete process.env.ProgramFiles;
    else process.env.ProgramFiles=original;
    fs.rmSync(root,{recursive:true,force:true});
  });
  process.env.ProgramFiles=path.join(root,"Programs");
  const executable=path.join(process.env.ProgramFiles,"Handheld Companion","HandheldCompanion.exe");
  const steam=path.join(root,"steamapps");
  const content=path.join(steam,"common","Scaling");
  const calls=[];
  const shell={openExternal:url=>calls.push(url),openPath:file=>{calls.push(file);return "";}};
  assert.deepEqual(await deviceTools([root],shell),[]);
  fs.mkdirSync(path.dirname(executable),{recursive:true});
  fs.writeFileSync(executable,"inert test data");
  fs.mkdirSync(content,{recursive:true});
  fs.writeFileSync(path.join(steam,"appmanifest_993090.acf"),'"appid" "993090"\n"installdir" "Scaling"\n"StateFlags" "4"');
  const items=await deviceTools([root],shell);
  if(process.platform!=="win32"){
    assert.deepEqual(items,[]);
    return;
  }
  assert.deepEqual(items,[{id:"scaling",label:"Lossless Scaling"},{id:"handheld",label:"Handheld Companion"}]);
  assert.deepEqual(calls,[]);
  await deviceTools([root],shell,"handheld");
  await deviceTools([root],shell,"scaling");
  fs.renameSync(executable,executable+".disabled");
  fs.renameSync(content,content+".disabled");
  for(const id of ["scaling","handheld",executable]) await assert.rejects(deviceTools([root],shell,id),/no longer installed/);
  assert.deepEqual(calls,[executable,"steam://rungameid/993090"]);
});
