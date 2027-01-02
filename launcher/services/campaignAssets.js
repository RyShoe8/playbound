"use strict";
const fs=require("node:fs");
const path=require("node:path");
const {promisify}=require("node:util");
const exec=promisify(require("node:child_process").execFile);

function asset(file){
  const bundled=path.join(__dirname,"../renderer/library-owned",file);
  return fs.readFileSync(fs.existsSync(bundled)?bundled:path.join(__dirname,"../../platform/game-host",file),"utf8");
}
function checkSeat(connect) {
  const {gameSlug,route,stage,ticket,editionSlug}=connect;
  const routes=JSON.parse(asset("campaignRoutes.json"));
  if(typeof route!=="string" || !Object.hasOwn(routes,route)||routes[route].slug!==gameSlug||
    !Number.isInteger(stage)||!routes[route].maps[stage]||
    editionSlug!==(gameSlug==="freedoom"?"zandronum":"official")||
    typeof ticket!=="string"||!/^[a-f0-9]{12}$/.test(ticket))
    throw Error("Invalid campaign seat. Rejoin from PlayBound.");
}
function installFile(dir,name,bytes){
  fs.mkdirSync(dir,{recursive:true});
  const file=path.join(dir,name);
  if(!fs.existsSync(file))fs.writeFileSync(file,bytes,{flag:"wx"});
  else if(fs.lstatSync(file).isSymbolicLink()||!fs.readFileSync(file).equals(bytes))
    throw Error("An existing campaign file differs. Check "+file+" before joining.");
  return file;
}
async function campaignArgs(slug,edition,join,seat,exe,cache,run=exec,download){
  const {host,port}=join||{};
  if(typeof host!=="string"||!/^[a-zA-Z0-9][-.a-zA-Z0-9]*$/.test(host)||!Number.isInteger(port)||port<1||port>65535)
    throw Error("Invalid campaign address.");
  checkSeat({...seat,gameSlug:slug,editionSlug:edition});
  const address=host+":"+port,name="PB"+seat.ticket;
  if(slug==="freedoom"){
    if(!/^zandronum(?:\.exe)?$/i.test(path.basename(exe)))throw Error("Install the Zandronum edition of Freedoom.");
    const wad=seat.route==="coop-first-freedoom"?"freedoom1.wad":"freedoom2.wad";
    const pk3=installFile(path.join(cache,"campaigns","v1"),"pbcrew.pk3",Buffer.from(JSON.parse(asset("campaignTracker.json")).pk3,"base64"));
    return ["-iwad",wad,"-file",pk3,"+name",name,"+connect",address];
  }
  if(slug==="battle-for-wesnoth"){
    if(!/^wesnoth(?:-1\.18)?(?:\.exe)?$/i.test(path.basename(exe)))throw Error("Select the Wesnoth 1.18 client.");
    // Campaigns use the same multiplayer series as ordinary Wesnoth rooms.
    // The route's exact build is the game host's, not a client requirement.
    const query=flag=>run(exe,[flag],{windowsHide:true,timeout:12000,maxBuffer:16384});
    const version=await query("--simple-version");
    if(!/^1\.18\.\d+$/.test(version.stdout.trim()))
      throw Error("This campaign requires Wesnoth 1.18.x. Use Locate to select a compatible installation.");
    const {stdout}=await query("--userdata-path");
    const user=stdout.trim().split(/\r?\n/).at(-1);
    if(!path.isAbsolute(user)||!fs.statSync(user).isDirectory())throw Error("Open Wesnoth once to set up your add-ons folder.");
    installFile(path.join(user,"data","add-ons","PlayBoundCrewV1"),"_main.cfg",
      Buffer.from(asset("campaignTracker.cfg").replace(/\r\n/g,"\n")));
    const {addons}=JSON.parse(asset("campaignRoutes.json"))[seat.route];
    if(addons&&download)await require("./wesnothAddons").installAddons(addons,{dir:path.join(user,"data","add-ons"),download});
    return ["--username",name,"--server",address];
  }
  // The seat code is the address the kitchen door checks. It never shows as a name.
  if(slug==="hurry-curry")return ["--","ws://"+address+"/"+seat.ticket];
  throw Error("Unsupported campaign connection.");
}
module.exports={checkSeat,campaignArgs};
