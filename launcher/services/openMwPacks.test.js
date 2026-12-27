"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const packs = require("./openMwPacks");
const config = require("./openMwConfig");

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),"pb-pack-"));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const game = {editions:{}};
  for (const id of ["classic","fork"]) {
    const dir = path.join(root,id);
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir,"openmw.cfg"),"# Mine\r\ncontent=Morrowind.esm\r\n");
    game.editions[id]={dir,editionSlug:id};
  }
  const dir = path.join(root,"fork","mods","party");
  const data = path.join(dir,"Data Files");
  fs.mkdirSync(data,{recursive:true});
  for (const file of ["Party.esp","Party.omwscripts","Party.bsa"]) fs.writeFileSync(path.join(data,file),"");
  const cfg = path.join(root,"fork","openmw.cfg");
  const info = {openmw:{cfg,dir}};
  const read = ()=>fs.readFileSync(cfg,"utf8");
  return {root,game,dir,info,cfg,read};
}

test("install and switch the selected engine without touching its sibling, settings or plugin order", t=>{
  const {root,game,dir,info,cfg,read}=fixture(t);
  const original=read();
  assert.equal(packs.register(game,"party",dir).cfgPath,cfg);
  fs.appendFileSync(cfg,"\n# User settings\r\ncontent=Other.esp\r\n");
  const before=read();
  assert.match(before,/content=Party.esp\ncontent=Party.omwscripts/);
  assert.equal(packs.describe(game,info,"party").managedEdition,"fork");
  assert.throws(()=>packs.toggle(game,info,"party","classic",false));
  packs.toggle(game,info,"party","fork",false);
  assert.doesNotMatch(read(),/^(content=Party|fallback-archive=Party|data=)/m);
  assert.equal(packs.describe(game,info,"party").packEnabled,false);
  const off=read();
  packs.register(game,"party",dir);
  assert.equal(read(),off);
  packs.toggle(game,info,"party","fork",true);
  assert.equal(read(),before);
  assert.equal(fs.readFileSync(path.join(root,"classic","openmw.cfg"),"utf8"),original);
  assert.doesNotMatch(config.withoutModContent(off,"party"),/Party|PlayBound off/);
});


test("root plugins and a script companion survive disabling, updating and enabling", t=>{
  const {game,dir,info,read}=fixture(t);
  const names=["Party.esp","Party.omwscripts","Party.omwscripts.esp"];
  for(const name of names) fs.writeFileSync(path.join(dir,name),"");
  const original=read();
  assert.deepEqual(packs.register(game,"party",dir).plugins,names);
  const enabled=read();
  assert.deepEqual(enabled.split(/\r?\n/).filter(l=>l.startsWith("content=Party")),names.map(n=>"content="+n));
  packs.toggle(game,info,"party","fork",false);
  packs.register(game,"party",dir);
  assert.doesNotMatch(read(),/^(data=|content=Party)/m);
  assert.equal(packs.describe(game,info,"party").packEnabled,false);
  packs.toggle(game,info,"party","fork",true);
  assert.equal(read(),enabled);
  assert.equal(config.withoutModContent(read(),"party").trimEnd(),original.trimEnd());
});

test("unknown, edited, partial and duplicate content cannot be switched",t=>{
  const {game,dir,info,cfg,read}=fixture(t);
  packs.register(game,"party",dir);
  const text=read();
  for(const edited of [text.replace("(end)",""),text+text,text+"content=Party.esp\n",text.replace("Party.esp","Other.esp"),text.replace("Party.bsa","../Party.bsa")]){
    fs.writeFileSync(cfg,edited);
    assert.deepEqual(packs.describe(game,info,"party"),{});
    assert.throws(()=>packs.toggle(game,info,"party","fork",false));
    assert.equal(read(),edited);
  }
  assert.equal(packs.engineFor(game,dir,"../party"),null);
  assert.equal(packs.register(game,"other",dir),null);
});

test("a removed engine or changed archive is never silently retargeted",t=>{
  const {game,dir,info,cfg,read}=fixture(t);
  packs.register(game,"party",dir);
  const before=read();
  fs.unlinkSync(path.join(dir,"Data Files","Party.esp"));
  assert.throws(()=>packs.toggle(game,info,"party","fork",false));
  delete game.editions.fork;
  assert.deepEqual(packs.describe(game,info,"party"),{});
  assert.equal(packs.register(game,"party",dir),null);
  assert.equal(fs.readFileSync(cfg,"utf8"),before);
});
