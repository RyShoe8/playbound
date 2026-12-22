import catalog from "./preparedCatalog.json";

type Requirement = (typeof catalog)[keyof typeof catalog];
export function requirement(id:string): Requirement | undefined {
  return Object.hasOwn(catalog,id) ? catalog[id as keyof typeof catalog] : undefined;
}

type Entry = { label:string; next:string; blocked:boolean };
type Kind = "Host" | "Staging" | "Desktop";
export type LocalReport = { kind:Kind; entries:Map<string,Entry> };
const hostSteps = {
  "not configured": "Install a disabled profile.",
  "invalid profile": "Review the room configuration.",
  "package missing or inaccessible": "Check the package and service permissions.",
  "qualification required": "Run the lifecycle test on this host.",
  "qualification expired": "Requalify the changed installation.",
  "record inaccessible": "Check access to local evidence.",
  "awaiting approval": "Review the join and recovery checks before approving.",
  ready: "Verify external connectivity separately.",
};
const invalid = () => new Error("Use matching PlayBound reports with distinct games from one stage.");
const maxBytes = 512 * 1024;

function staging(row:Record<string,unknown>, spec:Requirement): Entry {
  if (row.directory!==spec.directory || row.app!==spec.app || row.publisherBuild!==spec.publisherBuild ||
      typeof row.checked!=="boolean" || typeof row.status!=="string" ||
      !(row.method==="owner" && "ownerInstall" in spec) &&
      !["copy","missing","publisher","archive","steam"].includes(String(row.method))) throw invalid();
  if (row.checked) {
    return {label:row.status.startsWith("Engine file only:") ? "Engine only" : "Files checked",
      next:"Verify dependencies and run the host lifecycle test.",blocked:false};
  }
  const missing = spec.requiredFiles.find(name=>row.status==="Missing or invalid game data: "+name);
  if (missing) return {label:"Missing game data",next:"Check "+missing,blocked:true};
  if (row.method==="publisher" && spec.archive)
    return {label:"Download failed",next:"Supply the reviewed "+spec.archive+" offline.",blocked:true};
  if (row.method==="archive") return {label:"Archive failed",next:"Check the archive version and checksum.",blocked:true};
  if (row.method==="steam") return {label:"SteamCMD blocked",next:"Check SteamCMD and the server depot.",blocked:true};
  return {label:row.method==="missing" ? "Package needed" : "Check files",next:spec.next,blocked:true};
}

// Treat every report as an untrusted snapshot. Keep only catalog-backed
// instructions and bounded build numbers. No paths or logs from the file.
export function parseReports(texts:string[]):LocalReport {
  let kind:Kind | undefined;
  const entries=new Map<string,Entry>();
  for (const text of texts) {
    const rows:unknown=JSON.parse(text);
    if (!Array.isArray(rows) || !rows.length || rows.length>Object.keys(catalog).length) throw invalid();
    for (const row of rows) {
      if (!row || typeof row!=="object" || Array.isArray(row) ||
          ["id","game","key"].filter(k=>Object.hasOwn(row,k)).length!==1) throw invalid();
      const source:Kind=Object.hasOwn(row,"game")?"Desktop":Object.hasOwn(row,"id")?"Staging":"Host";
      const id=row.game ?? row.id ?? row.key;
      const spec=typeof id==="string" ? requirement(id) : undefined;
      if (!spec || entries.has(id) || (kind && kind!==source)) throw invalid();
      kind=source;
      if (source==="Host") {
        if (typeof row.state!=="string" || !Object.hasOwn(hostSteps,row.state)) throw invalid();
        const state=row.state as keyof typeof hostSteps;
        entries.set(id,{label:state==="ready"?"Locally ready":state,
          next:hostSteps[state],blocked:state!=="ready"});
      } else if (source==="Desktop") {
        if (!spec.app || row.app!==spec.app || ("failure" in row)===("buildId" in row)) throw invalid();
        if (typeof row.buildId==="string" && /^[1-9][0-9]{0,19}$/.test(row.buildId))
          entries.set(id,{label:"Build "+row.buildId,next:"Import and verify on Ubuntu.",blocked:false});
        else if (["download failed","Linux package check failed","Server package check failed"].includes(row.failure))
          entries.set(id,{label:row.failure,next:"Retry this depot in a new directory.",blocked:true});
        else throw invalid();
      } else entries.set(id,staging(row,spec));
    }
  }
  if (!kind) throw invalid();
  return {kind,entries};
}

export async function readReports(files:File[]):Promise<LocalReport> {
  if (files.length>Object.keys(catalog).length || files.reduce((n,f)=>n+f.size,0)>maxBytes)
    throw Error("Select up to 512 KB of JSON reports.");
  try { return parseReports(await Promise.all(files.map(file=>file.text()))); }
  catch { throw invalid(); }
}
