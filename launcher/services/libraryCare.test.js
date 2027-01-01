const test=require("node:test"), assert=require("node:assert/strict");
const fs=require("node:fs"), path=require("node:path"),os=require("node:os");
const {inspect,copyVerified,portableTarget,verifyExisting}=require("./libraryCare");
const {writeManifest}=require("./autoUpdate");
test("portable copy verifies before switching, retains original and refuses changed files",async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"pb-move-"));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const dir=path.join(root,"old","demo","official"), exe=path.join(dir,"game.exe");
  fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(exe,"test");writeManifest(dir);
  const dest=portableTarget({dir,exe},"demo","official",root);
  assert.equal(portableTarget({dir,exe},"..","official",root),undefined);
  assert.equal(portableTarget({dir,exe,importedExisting:true},"demo","official",root),undefined);
  assert.equal(portableTarget({dir,exe,rollback:{}},"demo","official",root),undefined);
  await assert.rejects(copyVerified(dir,dest.dir,()=>{throw Error("busy");}),/busy/);
  assert.equal(fs.existsSync(dest.dir),false);
  await copyVerified(dir,dest.dir,()=>{});
  assert.equal(fs.readFileSync(dest.exe,"utf8"),"test");
  assert.equal(fs.existsSync(exe),true);
  await assert.rejects(copyVerified(dir,dest.dir,()=>{}),/in use/);
  fs.writeFileSync(path.join(dir,"save.dat"),"player");
  await assert.rejects(inspect(dir),/Additional/);
  fs.appendFileSync(dest.exe,"edit");
  await assert.rejects(inspect(dest.dir),/Modified/);
});

function fixture(t){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"pb-transfer-test-"));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const dir=path.join(root,"old","demo","official");
  const exe=path.join(dir,"bin","game.exe");
  fs.mkdirSync(path.dirname(exe),{recursive:true});
  fs.writeFileSync(exe,"unchanged");
  writeManifest(dir);
  const dest=portableTarget({dir,exe},"demo","official",root);
  return {dir,exe,dest,parent:path.dirname(dest.dir)};
}
test("disk space is checked before staging any files",async t=>{
  const {dir,exe,dest,parent}=fixture(t);
  t.mock.method(fs.promises,"statfs",async()=>({bsize:4096,bavail:1}));
  await assert.rejects(copyVerified(dir,dest.dir,assert.fail),/disk space/);
  assert.equal(fs.existsSync(parent),false);
  assert.equal(fs.readFileSync(exe,"utf8"),"unchanged");
});
test("an interrupted nested copy cleans its own staging and can retry offline",async t=>{
  const {dir,exe,dest,parent}=fixture(t);
  let n=0;
  await assert.rejects(copyVerified(dir,dest.dir,()=>{if(++n===2)throw Error("Game started");}),/Game started/);
  assert.deepEqual(fs.readdirSync(parent),[]);
  assert.equal(fs.readFileSync(exe,"utf8"),"unchanged");
  await copyVerified(dir,dest.dir,()=>{});
  assert.equal(fs.readFileSync(dest.exe,"utf8"),"unchanged");
  assert.equal((await inspect(dest.dir)).bytes,(await inspect(dir)).bytes);
});
test("cleanup never deletes new or changed files in staging",async t=>{
  const {dir,exe,dest,parent}=fixture(t);
  let stage,n=0;
  await assert.rejects(copyVerified(dir,dest.dir,()=>{
    if(++n!==2)return;
    stage=path.join(parent,fs.readdirSync(parent)[0]);
    fs.writeFileSync(path.join(stage,"save.dat"),"save");
    fs.writeFileSync(path.join(stage,"bin","game.exe"),"player changed");
    throw Error("Busy");
  }),/Busy/);
  assert.equal(fs.readFileSync(exe,"utf8"),"unchanged");
  assert.equal(fs.readFileSync(path.join(stage,"save.dat"),"utf8"),"save");
  assert.equal(fs.readFileSync(path.join(stage,"bin","game.exe"),"utf8"),"player changed");
  assert.equal(fs.existsSync(dest.dir),false);
});

test("a state change after verification leaves the active library alone",async t=>{
  const {dir,exe,dest,parent}=fixture(t);
  await assert.rejects(copyVerified(dir,dest.dir,()=>{},()=>{throw Error("Settings changed");}),/Settings changed/);
  assert.deepEqual(fs.readdirSync(parent),[]);
  assert.equal(fs.readFileSync(exe,"utf8"),"unchanged");
});

test("a finished copy can be verified offline without copying again or requiring free space", async t => {
  const { dir, dest } = fixture(t);
  await copyVerified(dir, dest.dir, () => {});
  await assert.rejects(verifyExisting(dir, dir, () => {}), /same folder/);
  const original = fs.statSync(dest.exe);
  t.mock.method(fs.promises, "statfs", assert.fail);
  t.mock.method(fs.promises, "copyFile", assert.fail);
  await verifyExisting(dir, dest.dir, () => {});
  assert.equal(fs.statSync(dest.exe).ino, original.ino);
  assert.equal(fs.readFileSync(dest.exe, "utf8"), "unchanged");
});

test("verification rejects a byte change even with identical size and restored timestamp", async t => {
  const { dir, exe, dest } = fixture(t);
  await copyVerified(dir, dest.dir, () => {});
  const stamp = fs.statSync(dest.exe);
  fs.writeFileSync(dest.exe, "different");
  fs.utimesSync(dest.exe, stamp.atime, stamp.mtime);
  await inspect(dest.dir);
  await assert.rejects(verifyExisting(dir, dest.dir, () => {}), /differs/);
  assert.equal(fs.readFileSync(dest.exe, "utf8"), "different");
  assert.equal(fs.readFileSync(exe, "utf8"), "unchanged");
});

test("an additional save or an interrupted second verification leaves both copies intact", async t => {
  const { dir, dest } = fixture(t);
  await copyVerified(dir, dest.dir, () => {});
  await assert.rejects(verifyExisting(dir, dest.dir, () => { throw Error("Busy"); }), /Busy/);
  const save = path.join(dest.dir, "save.dat");
  fs.writeFileSync(save, "keep");
  await assert.rejects(verifyExisting(dir, dest.dir, () => {}), /Additional/);
  assert.equal(fs.readFileSync(save, "utf8"), "keep");
  assert.equal(fs.readFileSync(dest.exe, "utf8"), "unchanged");
});

test("re-checks files already hashed before offering a recovered copy", async t => {
  const { dir, dest } = fixture(t);
  await copyVerified(dir, dest.dir, () => {});
  let calls = 0;
  await assert.rejects(verifyExisting(dir, dest.dir, () => {
    if (++calls === 2) {
      const stat = fs.statSync(dest.exe);
      fs.utimesSync(dest.exe, stat.atime, new Date(stat.mtimeMs + 250));
    }
  }), /differs/);
});
