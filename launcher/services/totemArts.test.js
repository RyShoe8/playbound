const test = require("node:test");
const assert = require("node:assert/strict");
const {gameCentre,isFirestormClient} = require("./totemArts");

test("A shared Game Centre or another UDK client does not prove Firestorm is installed",()=>{
  const env={ProgramFiles:"C:\\Program Files"};
  const exe=gameCentre(env,{lstatSync:()=>({isFile:()=>true}),realpathSync:p=>p});
  assert.ok(exe.endsWith("Totem Arts Launcher.exe"));
  assert.equal(isFirestormClient(exe),false);
  assert.equal(isFirestormClient("D:\\Games\\Renegade X\\Binaries\\Win64\\UDK.exe"),false);
  assert.equal(isFirestormClient("D:\\Games\\Firestorm\\Binaries\\Win64\\UDK.exe"),true);
  assert.equal(isFirestormClient("D:\\Games\\Firestorm\\Firestorm.exe"),true);
  assert.equal(isFirestormClient("Totem-Arts-Launcher-latest.exe"),false);
  assert.equal(gameCentre(env,{lstatSync:()=>({isFile:()=>true}),realpathSync:()=>"C:\\other.exe"}),null);
});
