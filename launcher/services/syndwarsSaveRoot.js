"use strict";
const fs = require("node:fs"), path = require("node:path"), crypto = require("node:crypto"), cp = require("node:child_process");
const CAPABILITY = "syndwars-root";
const fail = () => { throw Object.assign(new Error("SyndWars save root is unverified or changed"), {code:"SAVE_ROOT_CHANGED"}); };
// Fixed key/value, Registry32 view, no expansion or script interpolation.
// A child process bounds time/output. The built-in registry API materializes only
// this one value before the 143-ASCII-byte limit is checked; no Add-Type compiler.
const REGISTRY_SCRIPT = String.raw`$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
function Read-InstallPath($hive) {
 $base=$null; $key=$null
 try {
  $base=[Microsoft.Win32.RegistryKey]::OpenBaseKey($hive,[Microsoft.Win32.RegistryView]::Registry32)
  $key=$base.OpenSubKey('Software\Syndicate Wars\CurrentVersion',$false)
  if($null -eq $key){return 'missing'}
  $sentinel=New-Object System.Object
  $value=$key.GetValue('InstallPath',$sentinel,[Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
  if([object]::ReferenceEquals($value,$sentinel)){return 'missing'}
  if($key.GetValueKind('InstallPath') -ne [Microsoft.Win32.RegistryValueKind]::String){return 'invalid'}
  if($value -isnot [string] -or $value.Length -gt 143 -or $value -cmatch '[^\x20-\x7e]'){return 'invalid'}
  $again=$key.GetValue('InstallPath',$sentinel,[Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
  if($again -isnot [string] -or -not [string]::Equals($value,$again,[StringComparison]::Ordinal) -or $key.GetValueKind('InstallPath') -ne [Microsoft.Win32.RegistryValueKind]::String){return 'changed'}
  $bytes=[System.Text.Encoding]::ASCII.GetBytes($value+[char]0)
  $hash=[System.Security.Cryptography.SHA256]::Create()
  try{$digest=[BitConverter]::ToString($hash.ComputeHash($bytes)).Replace('-','').ToLowerInvariant()}finally{$hash.Dispose()}
  return 'found:'+$bytes.Length+':'+$digest
 } catch [System.UnauthorizedAccessException] {return 'denied'}
 catch [System.Security.SecurityException] {return 'denied'}
 catch {return 'error'}
 finally {if($null -ne $key){$key.Dispose()};if($null -ne $base){$base.Dispose()}}
}
$cu=Read-InstallPath ([Microsoft.Win32.RegistryHive]::CurrentUser)
$lm=$null
if($cu -eq 'missing'){$lm=Read-InstallPath ([Microsoft.Win32.RegistryHive]::LocalMachine)}
@{hkcu=$cu;hklm=$lm}|ConvertTo-Json -Compress
`;
function local(value) {
 if(typeof value!=="string"||!path.isAbsolute(value)||/^[\\/]{2}/.test(value)||/[\0\r\n]/.test(value))fail();
 const full=path.resolve(value);if(full===path.parse(full).root)fail();return full;
}
function chain(full,kind="directory",missing=false) {
 full=local(full);let current=path.parse(full).root;const parts=full.slice(current.length).split(path.sep),proof=[];
 for(let i=0;i<parts.length;i++){
  current=path.join(current,parts[i]);let s;try{s=fs.lstatSync(current,{bigint:true});}catch(e){if(missing&&e.code==="ENOENT")return proof;throw e;}
  if(s.ino<=0n||s.birthtimeNs===undefined||s.isSymbolicLink()||(i<parts.length-1||kind==="directory"?!s.isDirectory():!s.isFile()))fail();
  proof.push([current,String(s.dev),String(s.ino),String(s.birthtimeNs),s.isDirectory()]);
 }return proof;
}
function checkChain(proof){for(const [file,dev,ino,birth,dir] of proof){const s=fs.lstatSync(file,{bigint:true});if(s.isSymbolicLink()||String(s.dev)!==dev||String(s.ino)!==ino||String(s.birthtimeNs)!==birth||s.isDirectory()!==dir)fail();}}
function signature(s){if(!s.isFile()||s.ino<=0n||s.mtimeNs===undefined||s.ctimeNs===undefined)fail();return [s.dev,s.ino,s.size,s.mtimeNs,s.ctimeNs,s.birthtimeNs].join(":");}
function binaryProof(file){
 const ancestors=chain(file,"file"),before=signature(fs.lstatSync(file,{bigint:true}));let fd;
 try{fd=fs.openSync(file,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0));const opened=fs.fstatSync(fd,{bigint:true});if(signature(opened)!==before||opened.size>64n*1024n*1024n)fail();
  const hash=crypto.createHash("sha256"),buffer=Buffer.alloc(65536);let total=0;
  for(;;){const n=fs.readSync(fd,buffer,0,buffer.length,null);if(!n)break;total+=n;if(total>64*1024*1024)fail();hash.update(buffer.subarray(0,n));}
  checkChain(ancestors);if(BigInt(total)!==opened.size||signature(fs.fstatSync(fd,{bigint:true}))!==before||signature(fs.lstatSync(file,{bigint:true}))!==before)fail();
  return {file,ancestors,signature:before,sha256:hash.digest("hex")};
 }finally{if(fd!==undefined)fs.closeSync(fd);}
}
function parseRegistry(text){
 if(typeof text!=="string"||Buffer.byteLength(text)>4096)fail();let result;try{result=JSON.parse(text.replace(/^\uFEFF/,""));}catch{fail();}
 if(!result||Array.isArray(result)||Object.keys(result).sort().join(",")!=="hkcu,hklm")fail();
 const found=value=>typeof value==="string"&&/^found:([1-9]\d{0,2}):[a-f0-9]{64}$/.test(value)&&Number(value.split(":")[1])<=144;
 if(found(result.hkcu)&&result.hklm===null)return Object.freeze({...result,selected:"roaming"});
 if(result.hkcu==="missing"&&found(result.hklm))return Object.freeze({...result,selected:"roaming"});
 if(result.hkcu==="missing"&&result.hklm==="missing")return Object.freeze({...result,selected:"portable"});
 // Denied, invalid type/length, unsupported registry data, and probe failures are not absence.
 fail();
}
function registryProbe(powershellExecutable){
 const executable=local(powershellExecutable);
 if(!/[\\/]WindowsPowerShell[\\/]v1\.0[\\/]powershell\.exe$/i.test(executable))fail();
 const ancestors=chain(executable,"file");
 return {executable,ancestors};
}
const probeArgs=()=>["-NoLogo","-NoProfile","-NonInteractive","-EncodedCommand",Buffer.from(REGISTRY_SCRIPT,"utf16le").toString("base64")];
const probeOptions=()=>({encoding:"utf8",timeout:5000,maxBuffer:4096,windowsHide:true,shell:false});
function createSyndwarsRegistryReader({powershellExecutable,execFileSync=cp.execFileSync}={}){
 const {executable,ancestors}=registryProbe(powershellExecutable);
 return function readRegistry(){checkChain(ancestors);const output=execFileSync(executable,probeArgs(),probeOptions());checkChain(ancestors);return parseRegistry(output);};
}
// No registry-result cache: callers await a fresh read before each async save
// boundary, then use that validated result for synchronous binding assertions.
function createAsyncSyndwarsRegistryReader({powershellExecutable,execFile=cp.execFile}={}){
 const {executable,ancestors}=registryProbe(powershellExecutable);
 return async function readRegistry(){
  checkChain(ancestors);
  const output=await new Promise((resolve,reject)=>{
   execFile(executable,probeArgs(),probeOptions(),(error,stdout)=>{if(error)reject(error);else resolve(stdout);});
  });
  checkChain(ancestors);
  return parseRegistry(output);
 };
}
const SAFE_ARGS=new Set(["-W","--windowed","-q","-g","-H","-S","--no-stretch","-L","--level-deep-fix","-w"]);
function resolve(rule,ctx,readRegistry,cached=null){
 if(!rule||rule.version!=="0.3.8.3283"||rule.platform!=="win32"||!/^[a-f0-9]{64}$/.test(rule.executableSha256||"")||Object.keys(rule).some(k=>!["version","platform","executableSha256"].includes(k)))fail();
 if(!ctx||ctx.platform!=="win32"||ctx.gameClosed!==true||!Array.isArray(ctx.args)||ctx.args.length>32||ctx.args.some(a=>!SAFE_ARGS.has(a))||typeof readRegistry!=="function")fail();
 const executable=local(ctx.executable),cwd=local(ctx.cwd);if(!/\.exe$/i.test(executable))fail();chain(cwd);
 const binary=cached||binaryProof(executable);if(binary.file!==executable||binary.sha256!==rule.executableSha256)fail();checkChain(binary.ancestors);if(signature(fs.lstatSync(executable,{bigint:true}))!==binary.signature)fail();
 const registry=readRegistry(); // Validate injected/native transports identically; never trust a caller's selected field.
 const checked=parseRegistry(JSON.stringify({hkcu:registry?.hkcu,hklm:registry?.hklm}));
 let directory;
 if(checked.selected==="roaming"){
  const appData=local(ctx.appData),userRoot=path.join(appData,"Syndicate Wars");
  // getenv/snprintf in this ANSI build has a 144-byte buffer; do not model truncation or guess code pages.
  if(!/^[\x20-\x7e]+$/.test(userRoot)||Buffer.byteLength(userRoot)>=144)fail();
  chain(appData);directory=path.join(userRoot,"qdata","savegame");
 }else directory=path.join(cwd,"qdata","savegame");
 const ancestors=chain(directory,"directory",true);
 return {directory,ancestors,binary,fingerprint:JSON.stringify({rule,executable,cwd,args:ctx.args,registry:checked,directory})};
}
function resolveSyndwarsSaveRoot(rule,context,{readRegistry}={}){try{return resolve(rule,context,readRegistry).directory;}catch{return null;}}
function bindSyndwarsSaveRoot(rule,contextFor,{readRegistry}={}){
 let reviewed,initial;try{reviewed=JSON.parse(JSON.stringify(rule));initial=resolve(reviewed,contextFor(),readRegistry);}catch{return null;}
 return Object.freeze({directory:initial.directory,filter:Object.freeze({files:Object.freeze(["*.sav"])}),assertCurrent(){try{checkChain(initial.ancestors);if(resolve(reviewed,contextFor(),readRegistry,initial.binary).fingerprint!==initial.fingerprint)fail();}catch{fail();}}});
}
module.exports={CAPABILITY,createSyndwarsRegistryReader,createAsyncSyndwarsRegistryReader,resolveSyndwarsSaveRoot,bindSyndwarsSaveRoot};
