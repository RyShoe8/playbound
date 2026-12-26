import {runRating} from "./runRating";
import {tierRank} from "./tiers";
import type { CompatibilityResult, HardwareRequirementsBlock, RequirementSpec } from "./types";
import { parseRequirementLine } from "./parseFreeTextRequirements";

export function capacity(mb: number) {
  return mb < 1024 ? Math.round(mb)+" MB" : Math.floor(mb * 100 / 1024) / 100+" GB";
}

// Keep platform-specific paragraphs separate. A shared "Windows / Mac"
// heading isn't enough to assign different requirements.
export function systemSections(text: string) {
  const headings = [...text.matchAll(/(?:^|[.;•·|\n]\s*)(?=(?:experimental\s+)?(windows|macOS|Mac(?: OS X)?|linux)\b)/gi)];
  if (headings.length<2 || headings[0].index!==0) return [];
  const sections = headings.map((h,i)=>{
    const system=h[1].toLowerCase();
    return {
      os:system.startsWith("mac")?"macos":system,
      text:text.slice(h.index!+h[0].length, headings[i+1]?.index).trim().replace(/\.$/,""),
    };
  });
  if(new Set(sections.map(s=>s.os)).size!==sections.length ||
    sections.some(s=>!/\d+\s*(?:MB|GB|TB|GHz)\b/i.test(s.text))) return [];
  return sections;
}

export function forComputer(block:HardwareRequirementsBlock|null, lines:{min?:string;recommended?:string}|null|undefined, os?:string|null) {
  if(!block) return block;
  const result={...block};
  for(const level of ["min","recommended"] as const){
    const line=lines?.[level] || block[level]?.cpuText || "";
    const sections=systemSections(line);
    if(!sections.length) continue;
    const section=sections.find(s=>s.os===os?.toLowerCase());
    if(!section){delete result[level]; continue;}
    // A merged maximum (e.g. Windows 80 GB and Mac 130 GB) isn't a
    // meaningful requirement for either player. Read only the matching section.
    const spec:RequirementSpec=parseRequirementLine(section.text.replace(/,\s*/g," · ")) ?? {};
    const storage=[...section.text.matchAll(/(\d+(?:\.\d+)?)\s*(GB|MB|TB)\b(?!\s*(?:V?RAM|(?:video |system )?memory|graphics|GPU)\b)/gi)]
      .filter(m=>!/(?:GTX|RTX|GeForce|Radeon|RX\s*\d|graphics|GPU|VRAM|RAM)\b/i.test(section.text.slice(0,m.index).split(/[,.;]|\band\b/i).pop()!));
    if(storage.length) spec.storageMB=Math.max(...storage.map(m=>Math.round(Number(m[1])*({GB:1024,MB:1,TB:1048576}[m[2].toUpperCase()]!))));
    else delete spec.storageMB;
    result[level]=spec;
  }
  return result;
}

export function checkDisplay(result:CompatibilityResult){
  const {user,required}=result.compared;
  const labels={ storageMB:"Free space", ramMB:"Memory (RAM)", vramMB:"Video memory" };
  const bars=(Object.keys(labels) as (keyof typeof labels)[]).flatMap(key=>{
    const have=user[key], min=required.min?.[key], rec=required.recommended?.[key];
    if(!min && !rec) return [];
    const target=Math.max(min||0,rec||0);
    const scale=100/Math.max(have??0,target*1.2);
    const short=have!=null && min && have<min ? min-have : 0;
    const state=have==null?"unknown":short?"short":have<target?"minimum":"enough";
    const status=state==="unknown"?"Not checked":short?capacity(short)+" short":state==="minimum"?min?"Meets minimum":"Below recommended":rec?"Meets recommended":"Meets minimum";
    return [{key,label:labels[key],have:have==null?"Unknown":capacity(have),min:min?capacity(min):null,rec:rec?capacity(rec):null,
      percent:Math.max(0,(have||0)*scale),mark:min?min*scale:null,targetMark:rec?rec*scale:null,
      state,status,action:short && key==="storageMB"?"Free up at least "+capacity(Math.ceil(short/1024)*1024)+" or choose another install drive.":null}];
  }).sort((a,b)=>Number(b.state==="short")-Number(a.state==="short"));
  const performance=(["cpu","gpu"] as const).flatMap(key=>{
    const tier=key==="cpu"?"cpuTier":"gpuTier",text=key==="cpu"?"cpuText":"gpuText";
    const value=tierRank(user[tier])+1,low=tierRank(required.min?.[tier])+1,high=tierRank(required.recommended?.[tier])+1;
    if(!value||(!low&&!high))return [];
    const target=Math.max(low,high),scale=100/Math.max(value,1.2*target);
    const state=value<low?"short":value<target?"minimum":"enough";
    return [{key,label:key==="cpu"?"Processor":"Graphics",have:user[key]||user[tier]||"Unknown",
      min:required.min?.[text]||required.min?.[tier],rec:required.recommended?.[text]||required.recommended?.[tier],
      mark:low?low*scale:null,targetMark:high?high*scale:null,percent:value*scale,state,
      status:state==="short"?"Below minimum":state==="minimum"?low?"Meets minimum":"Below recommended":value>target?"Above target":high?"Meets recommended":"Meets minimum",action:null}];
  });
  const notes=[...new Set(result.reasons.filter(r=>r.severity!=="info" && !/^(?:ram|vram|storage)_/.test(r.code)).map(r=>r.message))];
  if (!notes.length && !bars.length && result.verdict==="unknown") notes.push(result.summary);
  const label={excellent:"Above recommended",good:"Meets recommended",playable:"Meets minimum",limited:required.min ? "Below minimum":"Below recommended",unknown:"More details needed",unsupported:"Incompatible"}[result.verdict];
  const partial = bars.some(bar=>bar.state==="unknown") || result.reasons.some(r=>r.code.endsWith("_unknown"));
  const confident = !["good","excellent","playable"].includes(result.verdict) || !partial;
  if(performance.length)notes.push("Processor and graphics comparisons use estimated tiers. The marks show the requirements.");
  return {rating:runRating(result,partial),bars:[...performance,...bars],notes,label:confident?label:"Some checks incomplete",device:(["gpu","cpu"] as const).filter(key=>!performance.some(p=>p.key===key)).map(key=>user[key]).filter((s):s is string=>!!s)};
}
