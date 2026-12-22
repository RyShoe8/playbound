// Build a new games directory for a dedicated machine. The operator
// supplies server distributions, never existing rooms or running installations.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { OPENMOHAA_RELEASE } from "../openmohaaUpdates.js";
import { ETLEGACY_RELEASES } from "../etlegacyUpdates.js";
import { REVIEWED_JAVA } from "../reviewedJavaUpdates.js";
import { downloadAsset } from "../githubReleaseAssets.js";
import { pathToFileURL, fileURLToPath } from "node:url";
import { inspectOptional, forgeTargets } from "./inspect-forge-staging.mjs";
import { forgeGames, roomPlan } from "../forgeControl.js";
import { privateSourceBinary } from "../customerIsolation.js";
import { customerResourceLimits } from "../customerResourceLimits.js";
import { INSTALLATION_TARGETS } from "../installationTargets.js";
import { REVIEWED_COMPONENTS } from "../reviewedComponentUpdates.js";
import { PAIRED_RUNTIMES, verifyPairedInstallation, recordPairedVerification } from "../pairedRuntimeUpdates.js";
import { recordOpenFortressVerification } from "../openFortressUpdates.js";
import { ownerInstall, ownerSource, importOwnerGame } from "./forge-owner-games.mjs";
import { depots, stage } from "./stage-forge-steam.mjs";

const extras = {
  "wolfenstein-enemy-territory": [
    ["et","https://mirror.playbound.club/games/wolfenstein-enemy-territory/2.60b/ET-260b-Base-Data.zip",227153603,"1235e51d8b31f39c45179d6d245ae9d3fe0ee5c9bd61f22bd082959691f8bfa6"],
  ],
  "freedoom:zandronum": [
    ["freedoom","https://github.com/freedoom/freedoom/releases/download/v0.13.0/freedoom-0.13.0.zip",24143781,"3f9b264f3e3ce503b4fb7f6bdcb1f419d93c7b546f4df3e874dd878db9688f59"],
    ["zandronum","https://zandronum.com/downloads/zandronum3.2.1-linux-x86_64.tar.bz2",8355843,"9f4b93ed99ab15d2406e697e2a06d956eb808c9ac2e53e62ae9f1affb53c86c0"],
  ],
};
const ownerFolders = {"openmohaa":["main"], "battlefield-1942-anthology":["mods"],
  "re-volt-rvgl":["cars","levels","gfx","models","strings","sfx","misc","wavs","carskins","market"]};

function selected(ids) {
  if (!ids.length || ids.some(id => !Object.hasOwn(forgeGames,id)))
    throw Error("Select exact private game IDs.");
  return [...new Set(ids)];
}

export function requirements(id) {
  const plan = roomPlan(id, {[id]: {players:6}});
  const release=publisher(id);
  const pinned = privateSourceBinary(plan.gameSlug, {...plan, managed:true});
  return {
    id, directory: inspectOptional(null,id).directory,
    ownerInstall: ownerInstall(inspectOptional(null,id).directory),
    requiredFiles: forgeGames[id].requiredFiles ?? [],
    publisherBuild: release?.buildId ?? null,
    archive: release ? {
      name:inspectOptional(null,id).directory+".archive", url:release.url,
      bytes:release.archiveBytes, sha256:release.archiveSha256,
    } : null,
    companions: (extras[id] ?? []).map(([name])=>name+".assets"),
    ownerFolders: ownerFolders[inspectOptional(null,id).directory] ?? [],
    app: depots.get(id)?.app ?? null,
    isolated: Boolean(plan.identityProfile),
    privateEngine: pinned ?? null,
    limits: plan.identityProfile ? customerResourceLimits(plan.gameSlug) : null,
    ports: { first:forgeGames[id].port, count:forgeGames[id].span },
  };
}

function publisher(id) {
  const key = inspectOptional(null,id).directory;
  const strategy = INSTALLATION_TARGETS[key]?.strategy;
  if (key==="vintage-story") return {
    buildId:"1.22.7", url:"https://cdn.vintagestory.at/gamefiles/stable/vs_server_linux-x64_1.22.7.tar.gz",
    archiveBytes:53871049, archiveSha256:"a7d4a520604590a96de812ee6c6baf4404d43d86cf1ec4fbac1b3a580b52c847",
    extractor:"tools/forge-assets.py", hosts:new Set(["cdn.vintagestory.at"]),
  };
  if (strategy === "reviewed-component") {
    const release=REVIEWED_COMPONENTS[key];
    if (release?.url) return {...release,buildId:release.version,extractor:"reviewedComponentArchive.py",
      hosts:new Set([new URL(release.url).hostname])};
  }
  if (strategy === "paired-runtime") {
    const profile=PAIRED_RUNTIMES[key];
    const release=profile?.versions.find(row=>row.buildId===(profile.forgeLatest ?? profile.latest) && row.url && row.archiveSha256);
    if (release) return {...release,paired:true,extractor:"pairedRuntimeArchive.py",
      hosts:new Set([new URL(release.url).hostname])};
  }
  if (strategy === "reviewed-openmohaa-package")
    return {...OPENMOHAA_RELEASE,buildId:OPENMOHAA_RELEASE.version,extractor:"openmohaaArchive.py"};
  if (strategy === "reviewed-etlegacy-package")
    return {...ETLEGACY_RELEASES.versions[ETLEGACY_RELEASES.latest],buildId:ETLEGACY_RELEASES.latest,
      url:ETLEGACY_RELEASES.url,extractor:"etlegacyArchive.py",hosts:new Set(["www.etlegacy.com"])};
  if (strategy !== "reviewed-java") return;
  const profile=REVIEWED_JAVA[forgeGames[id].recipe];
  return profile?.versions.find(v=>v.buildId===profile.latest && v.archiveSha256 && v.url);
}

// Download only the catalog release. Its extractor checks the pinned engine
// or tree. Retail data, host libraries and credentials stay separate.
function extractAssets(name,archive,engine) {
  execFileSync("/usr/bin/python3",["-I","-B",fileURLToPath(new URL("./forge-assets.py",import.meta.url)),
    name,archive,engine],{timeout:120000,stdio:"ignore"});
}

function localFile(file,bytes) {
  const info=fs.lstatSync(file);
  if (!info.isFile() || info.size!==bytes) throw Error("Wrong archive");
  return async()=>({ok:true,status:200,body:fs.createReadStream(file,{flags:fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW})});
}

export async function stagePublisher(root,id,request=fetch,{input=null,offline=false}={}) {
  const release=publisher(id);
  if (!release) throw Error("No reviewed publisher download.");
  const key=inspectOptional(null,id).directory;
  const folder=path.join(root,".partial-"+key);
  fs.mkdirSync(folder,{mode:0o700});
  const archive=path.join(folder,"release");
  await downloadAsset({browser_download_url:release.url,size:release.archiveBytes,
    digest:"sha256:"+release.archiveSha256},archive,
    {request,hosts:release.hosts,signal:AbortSignal.timeout(600000),label:"Reviewed server",limit:320*1024**2});
  if (release.extractor) {
    const engine=path.join(folder,key);
    const split=release.component || release.paired;
    if (split) fs.mkdirSync(engine,{mode:0o700});
    const output=split ? path.join(engine,release.component || "runtime") : engine;
    execFileSync("/usr/bin/python3",["-I","-B",fileURLToPath(new URL("../"+release.extractor,import.meta.url)),
      ...(split || key==="vintage-story" ? [key] : []),archive,output,...(release.paired?["--forge"]:[])],{timeout:360000,stdio:"ignore"});
    if (key==="re-volt-rvgl") extractAssets("rvgl",archive,engine);
    fs.unlinkSync(archive);
    for (const [name,url,bytes,sha] of extras[id] ?? []) {
      const file=input && path.join(input,name+".assets");
      const local=file && fs.lstatSync(file,{throwIfNoEntry:false});
      if (!local && offline) throw Error("Missing companion archive");
      await downloadAsset({browser_download_url:url,size:bytes,digest:"sha256:"+sha},archive,{
        request:local ? localFile(file,bytes) : request,
        hosts:new URL(url).hostname==="github.com" ? undefined : new Set([new URL(url).hostname]),
        signal:AbortSignal.timeout(600000),label:"Game data",
      });
      extractAssets(name,archive,engine);
      fs.unlinkSync(archive);
    }
    // A separate owner data folder can supply assets, never replace the engine.
    const data=input && path.join(input,key+".data");
    if (data && ownerFolders[key] && fs.lstatSync(data,{throwIfNoEntry:false})) {
      if (!fs.lstatSync(data).isDirectory()) throw Error("Invalid game data");
      for (const dir of ownerFolders[key]) {
        const src=path.join(data,dir), dest=path.join(engine,dir);
        const info=fs.lstatSync(src,{throwIfNoEntry:false});
        if (!info) continue;
        if (!info.isDirectory() || fs.lstatSync(dest,{throwIfNoEntry:false})) throw Error("Game data conflict");
        copyPackage(src,dest,true);
      }
    }
    if (release.component === "bf1942_lnxded.static") fs.symlinkSync(release.component,path.join(engine,"bf1942_lnxded"));
    if (key==="bombsquad") {
      const script=path.join(engine,"run-server");
      fs.copyFileSync(new URL("./forge-bombsquad.sh",import.meta.url),script,fs.constants.COPYFILE_EXCL);
      fs.chmodSync(script,0o755);
    }
    if (release.paired) {
      const verified=verifyPairedInstallation(engine,key);
      recordPairedVerification(engine,key,verified);
    }
    fs.renameSync(engine,path.join(root,key));
    fs.rmdirSync(folder);
    return;
  }
  const {jar}=REVIEWED_JAVA[key];
  fs.mkdirSync(path.dirname(path.join(folder,jar)),{mode:0o700});
  execFileSync("/usr/bin/python3",["-I","-B",fileURLToPath(new URL("../reviewedJavaArchive.py",import.meta.url)),
    "extract",key,archive,path.join(folder,jar)],{timeout:90000,stdio:"ignore"});
  fs.unlinkSync(archive);
  fs.renameSync(folder,path.join(root,key));
}

function copyPackage(source, dest, desktop = false) {
  fs.cpSync(source, dest, {
    recursive:true, force:false, errorOnExist:true, verbatimSymlinks:true,
    mode:fs.constants.COPYFILE_FICLONE,
    filter(file) {
      const info=fs.lstatSync(file);
      if (info.isSymbolicLink()) {
        if (desktop) throw Error("Unexpected desktop link");
        // Some packages include local launch aliases. Absolute or escaping
        // links would still depend on the source after the copy.
        const link=fs.readlinkSync(file);
        const target=fs.realpathSync(file);
        if (path.isAbsolute(link) || !target.startsWith(source+path.sep) ||
            !path.resolve(path.dirname(file),link).startsWith(source+path.sep))
          throw Error("External package link");
      } else if ((!info.isDirectory() && !info.isFile()) || info.mode & 0o6000)
        throw Error("Unexpected special file");
      return true;
    },
  });
}

// Local files always win, including incomplete directories and broken
// symlinks. A bad local copy must never silently trigger a depot download.
export function sources(source,ids) {
  const input=fs.realpathSync(source);
  if(!fs.statSync(input).isDirectory())throw Error("Supply a staging directory.");
  return selected(ids).map(id=>{
    const row=requirements(id);
    const local=fs.lstatSync(path.join(input,row.directory),{throwIfNoEntry:false});
    const archive=row.archive && fs.lstatSync(path.join(input,row.archive.name),{throwIfNoEntry:false});
    const method=local?"copy":ownerSource(input,row.directory)?"owner":archive?"archive":row.app?"steam":row.publisherBuild?"publisher":"missing";
    return {...row,method};
  });
}

// Each operation requires a new directory. Only publish the checked batch.
export async function prepare(source, destination, ids, download=stage, {includePublisher=false, desktop=false, offline=false}={}) {
  const keys=selected(ids);
  if (offline) includePublisher=true;
  if (desktop && (!source || includePublisher || keys.some(id=>!depots.has(id))))
    throw Error("Desktop import requires a local source and reviewed Steam IDs.");
  const input=source===null?null:fs.realpathSync(source);
  const plan=input && includePublisher ? sources(input,keys) : keys.map(id=>{
    const row=requirements(id);
    if(input)return {...row,method:"copy"};
    if(includePublisher && row.publisherBuild)return {...row,method:"publisher"};
    if(!row.app)throw Error("No reviewed Steam download for this selection.");
    return {...row,method:"steam"};
  });
  if (offline) {
    for (const row of plan) {
      if (row.method==="publisher" || row.method==="steam") row.method="missing";
    }
  }
  const steamKeys=plan.filter(r=>r.method==="steam").map(r=>r.id);
  const parent=fs.realpathSync(path.dirname(path.resolve(destination)));
  const output=path.join(parent,path.basename(path.resolve(destination)));
  if (input && keys.some(id=>output.startsWith(path.join(input,requirements(id).directory)+path.sep)))
    throw Error("Choose a destination outside the source games.");
  fs.mkdirSync(output,{mode:0o700});
  const work=path.join(output,"pending");
  let transferred=[];
  const noSteam=steamKeys.length && download===stage && !fs.existsSync("/usr/games/steamcmd");
  if (steamKeys.length && !noSteam) transferred=await download(work,steamKeys);
  else fs.mkdirSync(work,{mode:0o700});
  const rows=[];
  for (const row of plan) {
    const {id,method}=row;
    try {
      if(method==="steam" && noSteam){
        rows.push({...row,checked:false,status:"SteamCMD is missing at /usr/games/steamcmd"});
        continue;
      }
      if(method==="missing"){
        rows.push({...row,checked:false,status:row.ownerInstall?"Supply the original GOG folder "+row.ownerInstall.folder:"Supply the server package in "+row.directory+(row.archive?" or provide "+row.archive.name:"")});
        continue;
      }
      if (method==="owner") {
        await importOwnerGame(input,work,row.directory,offline);
      } else if (method==="archive") {
        const file=path.join(input,row.archive.name);
        await stagePublisher(work,id,localFile(file,row.archive.bytes),{input,offline:true});
      } else if (method==="publisher") {
        await stagePublisher(work,id,fetch,{input,offline});
      } else if (method==="steam") {
        const result=transferred.find(r=>r.game===id);
        if (!result?.buildId) throw Error("Steam download failed");
      } else {
        const strategy=INSTALLATION_TARGETS[row.directory]?.strategy;
        const paired=["paired-runtime","coordinated-open-fortress"].includes(strategy);
        const initial=paired || desktop ? {checked:true} : inspectOptional(input,id);
        if (!initial.checked) {
          rows.push({...row,checked:false,status:initial.status});
          continue;
        }
        const from=path.join(input,row.directory), to=path.join(work,row.directory);
        if (!fs.lstatSync(from).isDirectory()) throw Error("Invalid source");
        copyPackage(from,to,desktop);
        // Windows transfers lose POSIX modes. Only touch the private copy,
        // then run the same manifest and file checks as native downloads.
        if (desktop) {
          for (const name of forgeTargets[row.directory].binaries) {
            const file=path.join(to,name);
            if (!fs.lstatSync(file).isFile()) throw Error("Missing binary");
            fs.chmodSync(file,0o700);
          }
        }
        // The file identities in an old record cannot survive copying.
        // Verify the complete destination tree before writing a new record.
        if (paired) {
          const verified=verifyPairedInstallation(to,row.directory);
          if (strategy==="coordinated-open-fortress") recordOpenFortressVerification(to,verified);
          else recordPairedVerification(to,row.directory,verified);
        }
      }
      const {checked,status}=inspectOptional(work,id);
      rows.push({...row,checked,status});
    } catch {
      const status={owner:"Check original GOG files and server prerequisites",steam:"Steam staging failed",archive:"Local archive failed verification or extraction",publisher:"Publisher package failed",copy:"Package copy failed"}[method];
      rows.push({...row,checked:false,status});
    }
  }
  fs.writeFileSync(path.join(output,"report.json"),JSON.stringify(rows,null,2)+"\n",{flag:"wx",mode:0o600});
  if (rows.every(r=>r.checked)) {
    const profiles=Object.fromEntries(keys.map(id=>[id,{players:6,approved:false}]));
    fs.writeFileSync(path.join(output,"forge-rooms.json"),JSON.stringify(profiles,null,2)+"\n",{flag:"wx",mode:0o600});
    fs.renameSync(work,path.join(output,"games"));
  }
  return rows;
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const [mode,...args]=process.argv.slice(2);
  try {
    if(mode==="--plan"){
      const root=args.shift();
      console.log(JSON.stringify(sources(root,args.length?args:Object.keys(forgeGames)),null,2));
    } else if (mode==="--list") {
      console.log(JSON.stringify((args.length?selected(args):Object.keys(forgeGames)).map(requirements),null,2));
    } else {
      const batch=mode==="--without-steam" || mode==="--offline";
      const local=batch || ["--desktop","--copy","--assemble"].includes(mode);
      if (process.getuid?.()===0 || (!local && !["--steam","--download"].includes(mode)))
        throw Error("Use an unprivileged staging account. See --list for available packages.");
      const source=local?args.shift():null;
      const destination=args.shift();
      if (!destination || (!batch && !args.length) || (mode==="--without-steam" && args.length))
        throw Error("Supply a staging source for local modes, a new destination and the selected keys.");
      if (mode==="--download" && !selected(args).every(id=>publisher(id)))
        throw Error("Select only reviewed publisher releases for --download.");
      const keys=batch && !args.length ? Object.keys(forgeGames).filter(id=>!depots.has(id)) : args;
      const rows=await prepare(source,destination,keys,stage,{
        includePublisher:batch || mode==="--download" || mode==="--assemble",
        desktop:mode==="--desktop", offline:mode==="--offline",
      });
      for (const row of rows) console.log(row.id,row.checked?"checked":"blocked",row.status);
      if (rows.some(r=>!r.checked)) process.exitCode=1;
      else console.log("Prepared disabled profiles. Check report.json for required host isolation before qualification.");
    }
  } catch (error) {
    console.error(error.code ? "Cannot prepare the selection. Check source, destination and disk space." : error.message);
    process.exitCode=2;
  }
}
