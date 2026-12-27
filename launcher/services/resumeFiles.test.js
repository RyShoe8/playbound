const test=require("node:test");
const assert=require("node:assert/strict");
const os=require("node:os"),fs=require("node:fs/promises"),path=require("node:path");
const {resumeArgs,listPlayable}=require("./resumeFiles");
const {parseDeepLink}=require("./deepLinks").createDeepLinks("playbound");
test("a game save link opens a specific picker without command arguments",()=>{
 assert.deepEqual(parseDeepLink("playbound://saves/morrowind?edition=openmw"),{action:"saves",slug:"morrowind",editionSlug:"openmw"});
 assert.equal(parseDeepLink("playbound://saves/game?snapshot=123-ok").snapshotId,"123-ok");
 for(const url of ["game?snapshot=../bad","game?snapshot=ok&snapshot=more","../game?file=x","game?edition=../../../test","game?exe=x","a/b","game?edition=x&edition=y","game?edition=__proto__"])
   assert.equal(parseDeepLink("playbound://saves/"+url),null);
});
test("a direct load accepts only a real OpenMW file in the bound folder",async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),"pb-resume-"));
 t.after(()=>fs.rm(root,{recursive:true,force:true}));
 const filter={files:["**/*.omwsave"]},exe=path.join(root,"openmw.exe");
 await fs.mkdir(path.join(root,"Mage"));
 const file=path.join(root,"Mage","Balmora.omwsave");
 await fs.writeFile(file,"example");
 await fs.writeFile(path.join(root,"other.exe"),"no");
 const [choice]=await listPlayable(root,exe,filter);
 assert.equal(choice.id,"Mage/Balmora.omwsave");
 assert.equal(choice.full,undefined);
 assert.deepEqual(await resumeArgs(root,exe,filter,choice.id),["--load-savegame",await fs.realpath(file)]);
 assert.deepEqual(await listPlayable(root,"tes3mp.exe",filter),[]);
 assert.deepEqual(await listPlayable(root,exe,null),[]);
 await assert.rejects(resumeArgs(root,exe,filter,"../Mage/Balmora.omwsave"));
 await fs.link(file,path.join(root,"link.omwsave"));
 assert.deepEqual(await listPlayable(root,exe,filter),[]);
 await assert.rejects(resumeArgs(root,exe,filter,choice.id));
});
