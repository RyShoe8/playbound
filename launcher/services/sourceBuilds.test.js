const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs/promises");
const path=require("node:path");
const builds=require("./sourceBuilds");
for(const slug of ["openage","carnage3d"]) for(const platform of ["win32","darwin","linux"]) {
  test(slug+" "+platform+" requires an explicit matching source tree",async t=>{
    const url=slug==="openage"?builds.instructions.openage:"https://github.com/codenamecpp/carnage3d/releases/tag/test_4";
    const entry={kind:"external",url};
    assert.equal(builds.applies(slug,{...entry,editionSlug:"other"},platform),false);
    if(slug==="carnage3d" && platform==="win32")return assert.equal(builds.applies(slug,entry,platform),false);
    assert.equal(builds.applies(slug,entry,platform),true);
    const root=await fs.mkdtemp(path.join(require("node:os").tmpdir(),"pb-build-"));
    t.after(()=>fs.rm(root,{recursive:true,force:true}));
    const put=async f=>{await fs.mkdir(path.dirname(f),{recursive:true});await fs.writeFile(f,"marker",{mode:0o700});};
    const bin=path.join(root,slug==="carnage3d"?"build/carnage3d":platform==="win32"?"build/run.exe":"bin/run");
    await put(bin);
    await put(path.join(root,"CMakeLists.txt"));
    await assert.rejects(builds.locate(slug,root,platform));
    if(slug==="openage")await put(path.join(root,"openage/__init__.py"));
    else {
      await put(path.join(root,"gamedata/config/sys_config.json.default"));
      await assert.rejects(builds.locate(slug,root,platform),/gta_gamedata_location/);
      await put(path.join(root,"gamedata/config/sys_config.json"));
    }
    for (const folder of [root,path.dirname(bin)]) {
      const result=await builds.locate(slug,folder,platform);
      assert.equal(result.exe,bin);
      assert.deepEqual(result.launchArgs,bin.endsWith("run")?["main"]:[]);
    }
  });
}
