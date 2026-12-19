const test=require("node:test");
const assert=require("node:assert/strict");
const path=require("node:path");
const fs=require("node:fs/promises");
const os=require("node:os");
const {stagedDownloads}=require("./steamTransfers");

test("only unfinished staged Steam apps with matching IDs appear once",async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),"pb-transfer-"));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const apps=path.join(root,"steamapps");
  for(const id of ["440","441","442","443"]){
    if(id!=="443")await fs.mkdir(path.join(apps,"downloading",id),{recursive:true});
    await fs.writeFile(path.join(apps,"appmanifest_"+id+".acf"),
      '"appid" "'+(id==="441"?"1":id)+'"\n"name" "Demo"\n"BytesDownloaded" "'+(id==="442"?100:50)+'"\n"BytesToDownload" "100"');
  }
  assert.deepEqual(await stagedDownloads([root,root]),[{title:"Demo",received:50,total:100}]);
});