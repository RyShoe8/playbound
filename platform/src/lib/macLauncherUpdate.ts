import {createHash} from "node:crypto";

// The DMG remains the first-install download. Squirrel.Mac consumes the ZIP.
// Keep path, size and checksum of the first file compatible with mirror imports.
export function macStagingFeed(filename:string, installer:Buffer, update?:Buffer) {
  const version=/^PlayBound-macOS-(\d+\.\d+\.\d+)\.dmg$/.exec(filename)?.[1];
  if(!version || !installer.length || update?.length===0) throw Error("Invalid Mac package");
  const digest=(file:Buffer)=>createHash("sha512").update(file).digest("base64");
  const entry=(name:string,bytes:Buffer)=>"  - url: "+name+"\n    sha512: "+digest(bytes)+"\n    size: "+bytes.length+"\n";
  return "version: "+version+"\nfiles:\n"+entry(filename,installer)+
    (update?entry(filename.replace(/\.dmg$/, ".zip"),update):"")+
    "path: "+filename+"\nsha512: "+digest(installer)+"\nreleaseDate: '"+new Date().toISOString()+"'\n";
}

export function macUpdateFromStaging(yaml:string, version:string) {
  if(!/\.zip\s*$/m.test(yaml))return null;
  const matches=[...yaml.matchAll(/^  - url: (PlayBound-macOS-\d+\.\d+\.\d+\.zip)\r?\n    sha512: ([A-Za-z0-9+/]{86}==)\r?\n    size: (\d+)\r?$/gm)];
  const [,filename,sha512,size]=matches[0]??[];
  if(matches.length!==1 || filename!=="PlayBound-macOS-"+version+".zip" || Number(size)<=0 || Number(size)>512*1024**2)
    throw Error("Invalid Mac update in staging manifest");
  return {filename,sha512,sizeBytes:Number(size)};
}
