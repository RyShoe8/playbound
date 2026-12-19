"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"), fsp=fs.promises, path=require("node:path");
const {presenceGame}=require("./gameplayPresence");
const slug="crimson-skies";
test("Crimson Skies and CSVM report gameplay only for their own clients",async()=>{
  const gameplayClients=require("../../../platform/src/lib/data/gameplayClients.json")[slug];
  for(const executable of ["Crimson.exe","CSVM.exe","Setup.exe"]){
    const launches=new Map([[slug,{executable,gameplayClients}]]);
    assert.equal(await presenceGame(launches),executable==="Setup.exe"?null:slug);
  }
});
test("CSVM keeps both HD archives zipped and repairs only a missing pack", async t=>{
  const root=await fsp.mkdtemp(path.join(require("node:os").tmpdir(),"pb-csvm-"));
  t.after(()=>fsp.rm(root,{recursive:true,force:true}));
  const exe=path.join(root,"CSVM.exe");
  await fsp.writeFile(exe,"fixture");
  const files=["world","ui"].map(type=>{
    const fileName="crimson_hd_chosen_"+type+"_textures.zip";
    return {fileName,url:"https://github.com/phly95/crimson-texture-upscale/releases/download/v2.1.5/"+fileName,dest:"Mods/HD",extract:false,version:"2.1.5"};
  });
  const hosts=[],downloads=[];
  const context={fs,fsp,path,registerDownloadHostFromUrl:url=>url&&hosts.push(url),
    normalizeFsPath:path.normalize,pathUnderRoot:(p,dir)=>p.startsWith(dir+path.sep),
    sendProgress:()=>{},downloadTo:async(url,dest)=>{downloads.push(url);await fsp.writeFile(dest,"PK"+url)}};
  function load(file,name){
    const source=fs.readFileSync(path.join(__dirname,file),"utf8");
    const start=source.search(new RegExp("^(?:async )?function "+name+"\\(","m"));
    assert.ok(start>=0);
    return require("node:vm").runInNewContext("("+source.slice(start,source.indexOf("\n}",start)+2)+")",context);
  }
  context.resolveInsideGameDir=load("gameFixes.js","resolveInsideGameDir");
  const entry=load("core.js","catalogEntryFromEdition")({gameSlug:slug,editionSlug:"csvm",installConfig:{playbound_installer:{kind:"direct-zip",modLoader:{kind:"files",files}}}});
  const install=load("../../main.js","ensureEditionMods");
  assert.deepEqual(hosts,files.map(f=>f.url));
  assert.equal((await install(slug,entry,root,exe)).changed,true);
  assert.equal((await install(slug,entry,root,exe)).changed,false);
  await fsp.unlink(path.join(root,"Mods/HD",files[1].fileName));
  await install(slug,entry,root,exe);
  assert.deepEqual(downloads,[files[0].url,files[1].url,files[1].url]);
  for(const f of files) assert.equal(await fsp.readFile(path.join(root,"Mods/HD",f.fileName),"utf8"),"PK"+f.url);
});
