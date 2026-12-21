"use strict";
const {execFileSync} = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {builds} = require("./machine-builds.cjs");
const games = require("../../launcher/services/selfHosted/games.json");
const images = ["ubuntu-24.04","windows-2022","windows-2025"];
const repository = "RyShoe8/playbound";
const workflow = ".github/workflows/self-hosted-qualification.yml";

function validate(report,image,run,expected) {
  const system = image.startsWith("windows") ? "windows" : "ubuntu";
  if (!images.includes(image) || report.image!==image || report.run!==String(run.id) ||
      report.attempt!==String(run.run_attempt) || report.commit!==run.head_sha ||
      report.digest!==expected[system]) throw Error("Stale or mismatched build for "+image);
  const keys = Object.keys(games).filter(key=>system==="ubuntu" || games[key].windows);
  const results = {};
  for (const key of keys) {
    const state = report.results[key];
    if(!["passed","failed","untested","missing"].includes(state)) throw Error("Invalid result for "+key);
    results[key]=state;
  }
  if(Object.keys(report.results).length!==keys.length)throw Error("Unexpected profile");
  return {digest:report.digest,run:report.run,attempt:report.attempt,commit:report.commit,
    date:run.updated_at,results};
}

// Import results only from the protected branch's manual workflow. No
// downloaded file is executed, and no arbitrary text is copied into admin.
function collect(id) {
  if(!/^[1-9]\d+$/.test(id))throw Error("Expected a GitHub Actions run ID");
  const gh=(...args)=>execFileSync("gh",args,{encoding:"utf8"});
  const run=JSON.parse(gh("api","repos/"+repository+"/actions/runs/"+id));
  if(run.event!=="workflow_dispatch" || run.head_branch!=="main" || run.path!==workflow ||
      run.head_repository?.full_name!==repository || run.status!=="completed" ||
      !["success","failure"].includes(run.conclusion))throw Error("Expected a completed qualification run from main");
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"pb-checks-"));
  try {
    gh("run","download",id,"-R",repository,"-p","rooms-*-"+run.run_attempt,"-D",dir);
    const expected=builds();
    const reports={};
    for(const image of images) {
      const file=path.join(dir,"rooms-"+image+"-"+run.run_attempt,"rooms.json");
      if(!fs.existsSync(file))continue;
      if(!fs.lstatSync(file).isFile() || fs.statSync(file).size>64000)throw Error("Invalid report");
      reports[image]=validate(JSON.parse(fs.readFileSync(file,"utf8")),image,run,expected);
    }
    if(!Object.keys(reports).length)throw Error("No full-room results");
    const target=path.resolve(__dirname,"../../platform/src/lib/selfHosted/machineChecks.json");
    const previous=JSON.parse(fs.readFileSync(target,"utf8"));
    if(Object.values(previous).some(p=>Date.parse(p.date)>Date.parse(run.updated_at)))
      throw Error("Refusing to replace newer evidence");
    fs.writeFileSync(target,JSON.stringify(reports,null,2)+"\n");
  } finally {fs.rmSync(dir,{recursive:true,force:true});}
}
if(require.main===module)collect(process.argv[2]);
module.exports={validate};
