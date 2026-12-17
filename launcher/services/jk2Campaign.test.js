const {test}=require("node:test");
const assert=require("node:assert/strict");
const path=require("node:path"),fs=require("node:fs"),os=require("node:os");
const jk=require("./jk2");
test("Outcast campaigns install from the owned game into separate folders",{skip:!process.env.JK2_GOG},async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),"pb-story-"));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const game=jk.locate(null,process.env.JK2_GOG);
 for(const slug of ["the-dark-alliance","nemesis-of-katarn","a-plot-is-brewing-in-the-outer-rim"]){
   const p=jk.campaign(slug);
   const {dir,exe}=await jk.installCampaign(p,game,path.join(root,slug),path.join(process.env.JK2_ZIPS,p.filename),process.env.JK2_7Z);
   const launch=jk.launch(p,path.join(dir,p.folder));
   assert.equal(launch.executable,exe);
   assert.equal(fs.existsSync(path.join(dir,"base","jk2mpconfig.cfg")),false);
   assert.equal(fs.readdirSync(path.join(dir,p.folder)).length,p.pk3.length);
   assert.equal(launch.args[2],p.folder);
 }
 assert.equal(jk.campaign("jk2mv"),undefined);
});
