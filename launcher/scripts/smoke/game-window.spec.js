const {test,expect,_electron}=require("@playwright/test");
const {execFile}=require("node:child_process");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const run=require("node:util").promisify(execFile);

test("Windows game helper rejects a wrong executable and fits the isolated window",async()=>{
  test.skip(process.platform!=="win32","Windows only");
  test.setTimeout(65000);
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"pb-window-"));
  const entry=path.join(root,"window.cjs");
  fs.writeFileSync(entry,`const {app,BrowserWindow}=require("electron");
    app.setPath("userData",__dirname);
    app.whenReady().then(()=>{
      const win=new BrowserWindow({width:480,height:320,frame:false,show:true});
      win.loadURL("data:text/html,<body style='background:%23102236;color:white'>PlayBound window test</body>");
    });`);
  const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;
  let app;
  try{
    app=await _electron.launch({args:[entry],env});
    await app.firstWindow();
    const {pid,exe}=await app.evaluate(()=>({pid:process.pid,exe:process.execPath}));
    const invoke=(file,mode,action="watch")=>run("powershell.exe",["-NoProfile","-NonInteractive","-ExecutionPolicy","RemoteSigned","-File",
      path.resolve(__dirname,"../../resources/scripts/game-window.ps1"),String(pid),file,action,mode,"0"],
      {windowsHide:true,timeout:18000});
    await expect(invoke(exe+".other","fill")).rejects.toThrow();
    expect((await invoke(exe,"native")).stdout.trim()).toBe("ready");
    expect((await invoke(exe,"native","preview")).stdout.trim()).toMatch(/^\/9j\//);
    expect((await invoke(exe,"fit")).stdout.trim()).toBe("ready");
    const size=await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].getContentSize());
    expect(size[0]).toBeGreaterThan(480);
    expect(Math.abs(size[0]/size[1]-1.5)).toBeLessThan(.02);
  }finally{
    if(app)await app.close();
    fs.rmSync(root,{recursive:true,force:true,maxRetries:4});
  }
});