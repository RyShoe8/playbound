const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs/promises");
const path=require("node:path");
const game=require("./baseballNine");
test("Baseball 9 requires an exact game shortcut and a registered client",async t=>{
  const root=await fs.mkdtemp(path.join(require("node:os").tmpdir(),"pb-baseball-"));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const app={getApplicationNameForProtocol:()=>"Play Games",getPath:()=>root};
  assert.equal(game.applies("baseball-9",{kind:"external",url:game.store},"win32"),true);
  assert.equal(game.applies("baseball-9",{kind:"external",url:game.store+"2"},"win32"),false);
  assert.equal(await game.discover(app,{}),null);
  const file=path.join(root,"BASEBALL 9.url");
  for (const url of [game.store,game.uri+"2",game.uri+"&id=other",game.uri+"&arg=other",game.uri+"\nURL="+game.uri]){
    await fs.writeFile(file,"[InternetShortcut]\nURL="+url);
    assert.equal(await game.discover(app,{}),null);
  }
  await fs.writeFile(file,"[InternetShortcut]\r\nURL="+game.uri+"&lid=1&pid=1");
  assert.equal(await game.discover(app,{}),file);
  assert.equal(await game.discover({...app,getApplicationNameForProtocol:()=>""},{}),null);
  const lnk=path.join(root,"Baseball 9.lnk");
  await fs.writeFile(lnk,"fixture");
  assert.equal(await game.valid(lnk,{readShortcutLink:()=>({args:game.uri})}),true);
  assert.equal(await game.valid(lnk,{readShortcutLink:()=>({args:game.uri+" --other"})}),false);
});
