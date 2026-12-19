const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {archive}=require("./displayHistory");
function setup(t){
 const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),"pb-backup-")));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const cfg=path.join(root,"VideoSettings.ini");
 const get=edition=>archive(root,"demo",edition,{dir:root},{configs:[{writer:"ini-set",path:"{installDir}/VideoSettings.ini"}]});
 return {root,cfg,get};
}
test("display snapshots rotate, ignore duplicates, isolate editions and preserve changes for undo",t=>{
 const {cfg,get}=setup(t),repo=get("mod");
 for(const width of [800,1024,1920,1920,3840]){
   fs.writeFileSync(cfg,"width="+width);repo.capture();
 }
 assert.equal(repo.list().length,3);
 const [current,previous]=repo.list();
 assert.equal(current.current,true);
 assert.throws(()=>get("base").restore(previous.id,previous.digest));
 repo.restore(previous.id,previous.digest);
 assert.equal(fs.readFileSync(cfg,"utf8"),"width=1920");
 repo.restore(current.id,current.digest);
 assert.equal(fs.readFileSync(cfg,"utf8"),"width=3840");
});
test("recovery refuses changed paths, linked files and tampered snapshots",t=>{
 const {root,cfg,get}=setup(t),repo=get("base");
 fs.writeFileSync(cfg,"width=900");repo.capture();
 const [item]=repo.list();
 fs.linkSync(cfg,cfg+".link");
 assert.throws(()=>repo.restore(item.id,item.digest));
 fs.unlinkSync(cfg+".link");
 const backup=path.join(root,"display-history",item.id+".json");
 fs.writeFileSync(backup,JSON.stringify([{digest:item.digest,content:"aaaa"}]));
 assert.throws(()=>repo.restore(item.id,item.digest));
 assert.equal(fs.readFileSync(cfg,"utf8"),"width=900");
});
test("GPU readings ignore unavailable values and FPS is scoped to the busiest matching chain",()=>{
 const {parseGpu,fps}=require("./gameMetrics");
 assert.deepEqual(parseGpu("Example, 37, N/A, 200, 400"),["Example · 37% GPU · 200 / 400 MiB VRAM"]);
 assert.equal(fps("ProcessID,SwapChainAddress,MsBetweenPresents\n"+"7,a,10\n7,b,50\n8,c,30\n".repeat(5)+"7,a,10",7),100);
 assert.equal(fps("",7),null);
});

test("external settings must have a game-specific parent, even for catalog writers",()=>{
 const {targets}=require("./displayHistory");
 const {APPDATA}=require("./launchFixes/catalogFixes").defaultRoots();
 const game=path.join(APPDATA,"Publisher","Demo Game","video.ini");
 const other=path.join(APPDATA,"Publisher","Other","video.ini");
 const files=targets("demo-game","base",{dir:path.join(os.tmpdir(),"game")},{configs:[
   {writer:"ini-set",path:[other,game]}
 ]});
 assert.deepEqual(files,[game]);
});
