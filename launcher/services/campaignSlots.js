"use strict";
const fs = require("node:fs/promises");
const path = require("node:path");
const norco = "norco-act-one", marble = "marble-blast", wings = "wings-of-dawn";
const names = ["s_0","s_1","s_2","auto"];
const formats = { [norco]:names.map(n=>"act"+n), [marble]:["scores"], [wings]:["csg"] };
const fail = msg => { throw new Error(msg); };

// FreeSpace VP v2: read only the fixed-size directory, never extract assets.
async function containsCampaign(file, target) {
  const h = await fs.open(file,"r");
  try {
    const st = await h.stat();
    const header = Buffer.alloc(16);
    if (!st.isFile() || (await h.read(header,0,16,0)).bytesRead!==16 ||
        header.toString("latin1",0,4)!=="VPVP" || header.readUInt32LE(4)!==2) return false;
    const offset=header.readUInt32LE(8), count=header.readUInt32LE(12);
    if (offset<16 || count>150000 || offset+count*44>st.size) return false;
    const entries=Buffer.alloc(count*44);
    if ((await h.read(entries,0,entries.length,offset)).bytesRead!==entries.length) return false;
    const dirs=[];
    for (let i=0;i<entries.length;i+=44) {
      const name=entries.toString("latin1",i+8,i+40).split("\0")[0].toLowerCase();
      const len=entries.readUInt32LE(i+4);
      if (!len) {
        if (name==="..") dirs.pop();
        else dirs.push(name);
      } else if (name===target && dirs.join("/")==="data/missions" &&
                 entries.readUInt32LE(i)>=16 && entries.readUInt32LE(i)+len<=offset) return true;
    }
    return false;
  } finally { await h.close(); }
}

async function campaign(root,file,verify) {
  const match=/^([^./\\]+)\.([^/\\]+)\.csg$/i.exec(path.basename(file));
  if (!match || !/[\\/]data[\\/]players$/i.test(path.dirname(file)) || !root)
    fail("Choose your Wings of Dawn pilot.campaign.csg under data/players after installing EX17.");
  await verify(root);
  const entries=await fs.readdir(root,{withFileTypes:true});
  if (!entries.some(e=>e.isFile() && /^fs2_open_wings_of_dawn-ex17.*\.(exe|appimage)$/i.test(e.name)))
    fail("Cannot verify the Wings of Dawn EX17 installation.");
  const target=match[2].toLowerCase()+".fc2";
  const missions=path.join(root,"data","missions");
  try {
    await verify(missions);
    if ((await fs.readdir(missions,{withFileTypes:true})).some(e=>e.isFile() && e.name.toLowerCase()===target)) return;
  } catch (e) { if (e.code!=="ENOENT") throw e; }
  for (const e of entries.filter(e=>e.isFile() && /\.vp$/i.test(e.name)).slice(0,64))
    if (await containsCampaign(path.join(root,e.name),target)) return;
  fail("This campaign was not found in the installed Wings of Dawn mission files.");
}

async function identify(slug,file,root,verify) {
  const name=path.basename(file);
  if (slug===norco) {
    const parent=path.dirname(file);
    if (!root || ![root,path.join(root,"SaveData")].some(p=>path.relative(p,parent)==="") || !names.includes(name))
      fail("Select an Act One slot from the NORCO save location.");
    return "act"+name;
  }
  if (slug===marble) {
    if (!/[\\/]marble[\\/]client[\\/]prefs\.cs$/i.test(file)) fail("Choose Gold's marble/client/prefs.cs.");
    return "scores";
  }
  await campaign(root,file,verify);
  return "csg";
}

// Gold stores preferences as TorqueScript. Never execute or copy a script.
// Limit exports to literal assignments, including escaped score separators.
function project(slug,bytes,staged) {
  if (slug===marble) {
    if (bytes.length>2*1024*1024) fail("Unexpected preferences size.");
    const lines=bytes.toString("utf8").split(/\r?\n/).filter(line=>line.length<=640 &&
      /^\$pref::(?:highscores|leveltime)[a-z0-9_:./-]{1,320}\s*=\s*(?:"(?:[\p{L}\p{N} ._:+,!/'()-]|\\t|\t){1,240}"|\d{1,12});$/iu.test(line));
    const data=Buffer.from(lines.join("\n")+"\n");
    if (!lines.length || (staged && !data.equals(bytes))) fail("No supported Gold score records or invalid backup.");
    return data;
  }
  if (slug===wings && (bytes.length<16 || bytes.toString("latin1",0,4)!=="CSG_" || bytes[4]>8))
    fail("Choose a supported FreeSpace Open campaign save.");
  if (slug===norco && (!bytes.length || bytes.toString("latin1",0,2)==="MZ"))
    fail("Invalid NORCO slot.");
  return bytes;
}
function recoveryName(slug,ext) {
  return slug===marble ? "MarbleBlast-scores.txt" : slug===norco ? ext.slice(3) : "Recovered.csg";
}
module.exports={formats,identify,project,recoveryName,norco,wings,marble,names};
