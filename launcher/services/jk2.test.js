"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const os=require("node:os");
const jk=require("./jk2");
const packages=require("./jk2Packages.json");

test("GOG Jedi Outcast and Jedi Academy are distinct",()=>{
  const {storeRecordMatchesEntry}=require("./catalogStoreMatch");
  const entry={slug:jk.base,title:"Star Wars: Jedi Knight II"};
  assert.ok(storeRecordMatchesEntry(entry,{store:"gog",storeId:"1428935917"}));
  assert.ok(storeRecordMatchesEntry(entry,{title:"Star Wars: Jedi Knight II - Jedi Outcast"}));
  assert.ok(!storeRecordMatchesEntry(entry,{store:"gog",title:"Star Wars Jedi Knight: Jedi Academy"}));
});

test("only reuse verified local packages",async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"jk-cache-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const pack={filename:"test.zip",bytes:3,sha256:require("node:crypto").createHash("sha256").update("abc").digest("hex")};
  const file=path.join(dir,pack.filename);
  fs.writeFileSync(file,"xyz");
  assert.equal(await jk.localArchive(pack,dir),null);
  fs.writeFileSync(file,"abc");
  assert.equal(await jk.localArchive(pack,dir),file);
});

test("all Outcast packages have matching platform settings and distinct destinations",()=>{
  const catalog=fs.readFileSync(path.resolve(__dirname,"../../platform/src/lib/data/jediOutcastMods.ts"),"utf8");
  const seen=new Set();
  assert.equal(packages.length,25);
  for(const p of packages){
    const install={baseGameSlug:jk.base,url:p.url,archiveSha256:p.sha256,downloadKind:"direct-zip",installRelativePath:"GameData/"+p.folder};
    assert.equal(jk.recipe(p.slug,install),p);
    assert.throws(()=>jk.recipe(p.slug,{...install,baseGameSlug:"jedi-academy"}));
    assert.throws(()=>jk.recipe(p.slug,{...install,url:"https://example.com"}));
    assert.ok(catalog.includes(p.sha256)&&catalog.includes(p.url)&&catalog.includes(p.slug));
    for(const name of p.pk3){
      assert.match(name,/\.pk3$/i);
      const target=p.folder+"/"+path.basename(name).toLowerCase();
      assert.ok(!seen.has(target));
      seen.add(target);
    }
  }
});

test("real JKHub ZIPs with disposable GOG layout",{skip:!process.env.JK2_ZIPS,timeout:600000},async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"pb-jk2-"));
  t.after(()=>fs.rmSync(root,{force:true,recursive:true}));
  const game=path.join(root,"GameData");
  fs.mkdirSync(path.join(game,"base"),{recursive:true});
  assert.throws(()=>jk.locate(null,root));
  for(const name of ["jk2sp.exe","jk2mp.exe","base/assets0.pk3"])fs.writeFileSync(path.join(game,name),"original");
  assert.equal(jk.locate(null,root),fs.realpathSync(game));
  assert.equal(jk.locate({exe:path.join(game,"jk2sp.exe")}),fs.realpathSync(game));
  const records=[];
  for(const p of packages) {
    const zip=path.join(process.env.JK2_ZIPS,p.filename);
    const info=await jk.place(p,game,zip,process.env.JK2_7Z);
    assert.equal(Object.keys(info.jk2Files).length,p.pk3.length);
    assert.equal(path.basename(jk.launch(p,info.dir).executable),p.mp?"jk2mp.exe":"jk2sp.exe");
    records.push([p,info]);
    t.diagnostic(p.slug);
  }
  const first=packages[0];
  await assert.rejects(jk.place(first,game,path.join(process.env.JK2_ZIPS,first.filename),process.env.JK2_7Z),/already exists/);
  fs.writeFileSync(path.join(game,first.folder,"ladder.pk3"),"changed");
  for(const [p,info] of records)await jk.remove(p,info);
  assert.deepEqual(fs.readdirSync(path.join(game,"base")),["assets0.pk3"]);
  assert.equal(fs.readFileSync(path.join(game,first.folder,"ladder.pk3"),"utf8"),"changed");
});

test("base-folder packs launch the plain game; separate mod folders select fs_game",t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"pb-jk2-launch-"));
  t.after(()=>fs.rmSync(root,{force:true,recursive:true}));
  const game=path.join(root,"GameData");
  for(const name of ["jk2sp.exe","jk2mp.exe","base/assets0.pk3"]){
    fs.mkdirSync(path.dirname(path.join(game,name)),{recursive:true});
    fs.writeFileSync(path.join(game,name),"x");
  }
  const texture=jk.get("jk2-jk2-enhanced-texture-pack"), ladder=jk.get("jk2-the-ladder");
  for(const p of [texture,ladder]){
    fs.mkdirSync(path.join(game,p.folder),{recursive:true});
    for(const n of p.pk3)fs.writeFileSync(path.join(game,p.folder,path.basename(n)),"x");
  }
  assert.ok(jk.loadsWithGame(texture.slug));
  assert.ok(!jk.loadsWithGame(ladder.slug));
  assert.ok(!jk.loadsWithGame("not-a-pack"));
  const plain=jk.launch(texture,path.join(game,"base"));
  assert.equal(path.basename(plain.executable),"jk2sp.exe");
  assert.deepEqual(plain.args,[]);
  assert.deepEqual(jk.launch(ladder,path.join(game,ladder.folder)).args,["+set","fs_game",ladder.folder,"+map","ladder"]);
});

test("the texture switch survives reloads, handles saves and uninstalls disabled files",async t=>{
  const game=fs.mkdtempSync(path.join(os.tmpdir(),"pb-jk-switch-"));
  t.after(()=>fs.rmSync(game,{recursive:true,force:true}));
  const dir=path.join(game,"base"), pack=jk.get(jk.textureSlug);
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(game,"jk2sp.exe"),"original");
  fs.writeFileSync(path.join(dir,"assets0.pk3"),"original");
  const info={dir,baseGameSlug:jk.base,jk2Files:{}};
  for(const member of pack.pk3) {
    const name=path.basename(member);
    fs.writeFileSync(path.join(dir,name),name);
    info.jk2Files[name]=require("node:crypto").createHash("sha256").update(name).digest("hex");
  }
  const first=path.basename(pack.pk3[0]), file=path.join(dir,first);
  const menu=path.join(game,"PB_EnhancedTextures");
  await jk.textureMenu(info,true);
  assert.equal(fs.statSync(path.join(menu,first)).ino,fs.statSync(file).ino);
  fs.writeFileSync(path.join(menu,"save.cfg"),"keep");
  await jk.setEnabled(pack.slug,info,false);
  assert.equal(jk.packState(pack.slug,info).packEnabled,false);
  assert.deepEqual(fs.readdirSync(menu),["save.cfg"]);
  assert.deepEqual(fs.readdirSync(dir).filter(n=>n.endsWith(".pk3")),["assets0.pk3"]);
  await jk.setEnabled(pack.slug,info,true);
  assert.equal(jk.packState(pack.slug,info).packEnabled,true);
  const last=path.join(dir,path.basename(pack.pk3.at(-1)));
  fs.writeFileSync(last,"user change");
  await assert.rejects(jk.setEnabled(pack.slug,info,false),/modified/);
  assert.ok(fs.existsSync(file));
  fs.writeFileSync(last,path.basename(last));
  await jk.setEnabled(pack.slug,info,false);
  await jk.remove(pack,info);
  assert.deepEqual(fs.readdirSync(dir),["assets0.pk3"]);
  assert.deepEqual(fs.readdirSync(menu),["save.cfg"]);
  await assert.rejects(jk.setEnabled("jk2-the-ladder",info,true),/not a managed/);
});

test("regular play uses the campaign even when detection recorded multiplayer", t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),"pb-jk-mode-"));
  t.after(() => fs.rmSync(root,{recursive:true,force:true}));
  const dir = path.join(root,"GameData");
  fs.mkdirSync(path.join(dir,"base"), { recursive: true });
  for (const name of ["jk2sp.exe","jk2mp.exe","base/assets0.pk3"]) fs.writeFileSync(path.join(dir,name),"game");
  const record = { dir: root, exe: path.join(dir,"jk2mp.exe") };
  assert.equal(jk.officialExecutable(record, false),path.join(dir,"jk2sp.exe"));
  assert.equal(jk.officialExecutable({dir:root}, true),record.exe);
  fs.unlinkSync(path.join(dir,"jk2sp.exe"));
  assert.throws(() => jk.officialExecutable(record, false),/jk2sp/);
  assert.equal(jk.officialExecutable(record, true),record.exe);
});
