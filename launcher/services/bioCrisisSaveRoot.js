'use strict';
// Isolated capability. Integration must bind the actual executable, cwd and args;
// never synthesize cwd/[] from a game label. No config writes or migration.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const EXECUTABLE_SHA256 = '0d8d9e2059934aadff0ff4556764a4a3a22bdd7ceddd41382a29b5714733b42a';
const EXECUTABLE_BYTES = 2052096;
const MAX_CONFIG_BYTES = 256 * 1024;
const FILES = Object.freeze(['savedat*.dat', 'sbattle.dat', 'clears.dat']);
class BindingError extends Error { constructor(code) { super(code); this.code = code; } }
function fail(code) { throw new BindingError(code); }
function same(a, b) { return a.dev === b.dev && a.ino === b.ino && a.size === b.size && a.mtimeMs === b.mtimeMs && a.ctimeMs === b.ctimeMs; }
function identity(s) { return {dev:s.dev, ino:s.ino}; }
function sameIdentity(a,b) { return a.dev===b.dev && a.ino===b.ino; }
function localAbsolute(value) {
  if (typeof value !== 'string' || value.length > 230 || /[^\x20-\x7e]/.test(value) || !path.isAbsolute(value)
      || /^[\\/]{2}/.test(value) || (process.platform==='win32' && !/^[A-Za-z]:[\\/]/.test(value))) fail('UNSUPPORTED_PATH');
  const root=path.parse(value).root;
  const pieces=value.slice(root.length).split(/[\\/]/);
  if (!pieces.length || pieces.some(p=>!p || p==='.' || p==='..' || /[<>:"|?*]/.test(p) || /[. ]$/.test(p)
      || /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(p))) fail('UNSUPPORTED_PATH');
  return path.normalize(value);
}
function configuredPath(value, exeDir) {
  if (!value) return null;
  // No expansion, quote stripping, inline comments, drive-relative paths or
  // root-relative Windows paths. These deliberately narrow the ANSI game's input.
  if (value.length>220 || /[;#%"<>|?*]/.test(value) || /[^\x20-\x7e]/.test(value)) fail('UNSUPPORTED_PATH');
  if (/^[A-Za-z]:/.test(value) && !/^[A-Za-z]:[\\/]/.test(value)) fail('UNSUPPORTED_PATH');
  if (/^[\\/]/.test(value) && !path.isAbsolute(value)) fail('UNSUPPORTED_PATH');
  const normalized=value.replace(/[\\/]+$/, '');
  if (normalized.split(/[\\/]/).some(p=>p==='.'||p==='..')) fail('UNSUPPORTED_PATH');
  return localAbsolute(path.isAbsolute(normalized) ? normalized : path.join(exeDir,...normalized.split(/[\\/]/)));
}
function parseConfig(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length>MAX_CONFIG_BYTES || [...bytes].some(b=>b>126 || (b<32 && ![9,10,13].includes(b)))) fail('MALFORMED_CONFIG');
  const lines=bytes.toString('ascii').split(/\r?\n/);
  if(lines.length>512 || lines.some(l=>l.length>1022)) fail('CONFIG_LIMIT');
  const result={assets:'',save:''}; let section=''; const sections=new Set(),keys=new Set();
  for(const raw of lines){
    const line=raw.trim(); if(!line || /^[;#]/.test(line))continue;
    if(line.startsWith('[')){
      const m=/^\[([A-Za-z][A-Za-z0-9_]*)\]$/.exec(line); if(!m || sections.has(m[1].toLowerCase()))fail('MALFORMED_CONFIG');
      section=m[1];sections.add(section.toLowerCase());
      if(/^(assets|save)$/i.test(section) && !['Assets','Save'].includes(section))fail('AMBIGUOUS_CONFIG');
      continue;
    }
    const m=/^([A-Za-z][A-Za-z0-9_]*)\s*=(.*)$/.exec(line);if(!m || !section)fail('MALFORMED_CONFIG');
    const id=section.toLowerCase()+'.'+m[1].toLowerCase();if(keys.has(id))fail('AMBIGUOUS_CONFIG');keys.add(id);
    if(['Assets','Save'].includes(section) && /^path$/i.test(m[1])){
      if(m[1]!=='Path')fail('AMBIGUOUS_CONFIG');
      result[section==='Assets'?'assets':'save']=m[2].trim();
    }
  }
  return result;
}
function chain(filename, kind, missing, ledger) {
  const full=localAbsolute(filename);let cursor=path.parse(full).root;
  const pieces=full.slice(cursor.length).split(path.sep);
  for(let i=-1;i<pieces.length;i++){
    if(i>=0)cursor=path.join(cursor,pieces[i]);
    let st;try{st=fs.lstatSync(cursor);}catch(e){if(missing && e.code==='ENOENT')return null;throw e;}
    if(st.isSymbolicLink() || (i<pieces.length-1 || kind==='directory' ? !st.isDirectory() : !st.isFile()))fail('UNSAFE_CHAIN');
    if(i<pieces.length-1 || kind==='directory'){
      const old=ledger.get(cursor);if(old&&!sameIdentity(old,st))fail('CONTEXT_CHANGED');
      if(!old)ledger.set(cursor,identity(st));
    }
    if(i===pieces.length-1)return st;
  }
}
function stableRead(file, maximum, ledger, collect) {
  const before=chain(file,'file',false,ledger);if(before.size>maximum)fail('FILE_LIMIT');
  let fd;try{
    fd=fs.openSync(file,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0));const opened=fs.fstatSync(fd);
    if(!same(before,opened)||!opened.isFile())fail('CONTEXT_CHANGED');
    const hash=crypto.createHash('sha256'),chunks=[];const buffer=Buffer.alloc(64*1024);let used=0;
    for(;;){const n=fs.readSync(fd,buffer,0,Math.min(buffer.length,maximum-used+1),used);if(!n)break;
      used+=n;if(used>maximum)fail('FILE_LIMIT');hash.update(buffer.subarray(0,n));if(collect)chunks.push(Buffer.from(buffer.subarray(0,n)));}
    const after=fs.fstatSync(fd),current=chain(file,'file',false,ledger);
    if(!same(opened,after)||!same(after,current)||used!==after.size)fail('CONTEXT_CHANGED');
    return {sha256:hash.digest('hex'),stat:after,bytes:collect?Buffer.concat(chunks):null};
  }finally{if(fd!==undefined)fs.closeSync(fd);}
}
function configCandidates(exeDir,cwd){
  // Actual 1.2: adjacent config first, then ./config.ini, config.ini,
  // ../config.ini, ../../config.ini relative to the ACTUAL launch cwd.
  return [...new Set([path.join(exeDir,'config.ini'),path.join(cwd,'config.ini'),path.join(cwd,'../config.ini'),path.join(cwd,'../../config.ini')])];
}
/** Read-only, synchronous and bounded. Returns opaque failure codes, never INI
 * bytes, player values, launch args or sensitive path contents. assertCurrent is
 * SYNCHRONOUS and must be propagated to every SaveData/CloudSaves mutation. */
function resolveBioCrisisSaveRoot(input) {
  try{
    if(!input || input.platform!=='win32' || !Array.isArray(input.args) || input.args.length!==0)fail('UNVERIFIED_LAUNCH');
    const executable=localAbsolute(input.executable),cwd=localAbsolute(input.cwd),exeDir=path.dirname(executable);
    const ledger=new Map();chain(cwd,'directory',false,ledger);
    const binary=stableRead(executable,EXECUTABLE_BYTES,ledger,false);
    if(binary.stat.size!==EXECUTABLE_BYTES||binary.sha256!==EXECUTABLE_SHA256)fail('UNVERIFIED_EXECUTABLE');
    const consulted=[];let values={assets:'',save:''},configPath=null;
    for(const candidate of configCandidates(exeDir,cwd)){
      const st=chain(candidate,'file',true,ledger);
      if(!st){consulted.push({path:candidate,absent:true});continue;}
      const read=stableRead(candidate,MAX_CONFIG_BYTES,ledger,true);values=parseConfig(read.bytes);configPath=candidate;
      consulted.push({path:candidate,sha256:read.sha256,stat:read.stat});break;
    }
    const assets=configuredPath(values.assets,exeDir)||exeDir;
    const directory=configuredPath(values.save,exeDir)||localAbsolute(path.join(assets,'SAVE'));
    // Windows resolves SAVE/save/Save case-insensitively. Reject case-sensitive
    // ambiguous directories rather than choosing a different save bank.
    function checkSaveRoot(){
      const parent=path.dirname(directory);const parentStat=chain(parent,'directory',true,ledger);
      if(parentStat){const matches=fs.readdirSync(parent).filter(n=>n.toLowerCase()===path.basename(directory).toLowerCase());
        if(matches.length>1)fail('AMBIGUOUS_CASE');
        if(matches.length===1 && matches[0]!==path.basename(directory) && !chain(directory,'directory',true,ledger))fail('UNSUPPORTED_CASE');}
      chain(directory,'directory',true,ledger);
    }
    chain(assets,'directory',true,ledger);checkSaveRoot();
    const expectedArgs=Object.freeze([...input.args]);
    function assertCurrent(){
      try{
        // Capture values, not the mutable launch-input object. Parent must rebuild
        // the binding when launch inputs change; it must never reuse across routes.
        chain(cwd,'directory',false,ledger);
        // Hash only at initial binding. Metadata includes inode/device, size,
        // mtime and ctime; all ancestors are revalidated on every boundary.
        const now=chain(executable,'file',false,ledger);
        if(!same(binary.stat,now))fail('CONTEXT_CHANGED');
        const refreshed=[];
        for(const c of consulted){
          if(c.absent){if(chain(c.path,'file',true,ledger))fail('CONTEXT_CHANGED');}
          else {
            // Normal exit rewrites display/input settings and Player counters.
            // Accept a fresh, internally stable proof of the SAME winner and
            // effective roots, never recapture a redirected save destination.
            const r=stableRead(c.path,MAX_CONFIG_BYTES,ledger,true);
            const currentValues=parseConfig(r.bytes);
            const currentAssets=configuredPath(currentValues.assets,exeDir)||exeDir;
            const currentDirectory=configuredPath(currentValues.save,exeDir)||localAbsolute(path.join(currentAssets,'SAVE'));
            if(currentAssets!==assets || currentDirectory!==directory)fail('CONTEXT_CHANGED');
            refreshed.push([c,r]);
          }
        }
        chain(assets,'directory',true,ledger);checkSaveRoot();
        for(const [c,r] of refreshed){c.stat=r.stat;c.sha256=r.sha256;}
      }catch{fail('CONTEXT_CHANGED');}
    }
    assertCurrent();
    const fingerprint=crypto.createHash('sha256').update(JSON.stringify({executable,cwd,sha256:binary.sha256,assets,directory,consulted:consulted.map(c=>({path:c.path,absent:!!c.absent}))})).digest('hex');
    return Object.freeze({ok:true,capability:'bio-crisis-save-root',directory,files:FILES,executable,cwd,args:expectedArgs,
      configPath,fingerprint,assertCurrent,identity:Object.freeze({executableSha256:EXECUTABLE_SHA256,version:'1.2'}),
      notice:'BioCrisis 1.2 save files only. Config, display/input settings and Player counters excluded. Windows runtime only.'});
  }catch(e){return {ok:false,reason:e instanceof BindingError?e.code:'FILESYSTEM_UNAVAILABLE'};}
}
/** Stable parent integration API. `rule` is the directory descriptor only.
 * contextFor MUST return authoritative {platform, executable, cwd, args,
 * gameClosed:true} synchronously at binding and every subsequent boundary.
 * Never cache gameClosed=true while a new tracked session can start. */
function bindBioCrisisSaveRoot(rule, contextFor) {
  try {
    if (!rule || rule.requires !== 'bio-crisis-save-root' || Object.keys(rule).length !== 1 || typeof contextFor !== 'function') return null;
    function context() {
      const c=contextFor();
      if(!c || c.gameClosed!==true || c.platform!=='win32' || !Array.isArray(c.args) || c.args.length!==0)fail('UNVERIFIED_LAUNCH');
      return {platform:c.platform,executable:localAbsolute(c.executable),cwd:localAbsolute(c.cwd),args:[]};
    }
    const initial=context(), resolved=resolveBioCrisisSaveRoot(initial);if(!resolved.ok)return null;
    const signature=JSON.stringify(initial);
    function assertCurrent() {
      try { if(JSON.stringify(context())!==signature)fail('CONTEXT_CHANGED');resolved.assertCurrent(); }
      catch { fail('CONTEXT_CHANGED'); }
    }
    assertCurrent();
    const directoryRule=Object.freeze({requires:'bio-crisis-save-root'});
    const filter=Object.freeze({directory:directoryRule,files:FILES,notice:resolved.notice});
    return Object.freeze({directory:resolved.directory,filter,assertCurrent,identity:resolved.identity,fingerprint:resolved.fingerprint});
  } catch { return null; }
}
module.exports={EXECUTABLE_SHA256,EXECUTABLE_BYTES,MAX_CONFIG_BYTES,parseConfig,resolveBioCrisisSaveRoot,bindBioCrisisSaveRoot};
