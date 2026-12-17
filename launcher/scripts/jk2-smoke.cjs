// Optional live test. Run via Electron with only a temporary browser profile.
const {app}=require("electron");
const fs=require("node:fs"),path=require("node:path"),os=require("node:os"),crypto=require("node:crypto");
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"jk2-probe-"));
// A GUI process can outlive its parent terminal. Keep results in the temporary profile.
function log(line){fs.appendFileSync(path.join(tmp,"result.log"),line+"\n");}
app.setPath("userData",tmp);
app.on("window-all-closed",()=>{});
app.on("browser-window-created",(_,win)=>{
  win.show=()=>{};
});
app.whenReady().then(async()=>{
  const timer=setTimeout(()=>{log("JKHub timed out");app.exit(2);},60000);
  let code=0;
  try{
    for(const slug of ["jk2-the-mainframe","jk2-the-ladder"]){
      const pack=require("../services/jk2").get(slug),zip=path.join(tmp,pack.filename);
      await require("../services/jkHubDownload")(pack,zip,()=>{});
      const hash=crypto.createHash("sha256").update(fs.readFileSync(zip)).digest("hex");
      if(hash!==pack.sha256)throw Error("Hash mismatch: "+slug);
      log(slug+" verified");
      fs.unlinkSync(zip);
    }
  }catch(e){log(e.message);code=1;}
  finally{clearTimeout(timer);app.exit(code);}
});
