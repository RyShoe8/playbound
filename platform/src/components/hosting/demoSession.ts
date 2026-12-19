import {createPanelDemo} from "../../../public/library-owned/serverTools.mjs";

const sessions = new Map<string, ReturnType<typeof createPanelDemo>>();
export function registerDemo(){
  const id="demo-"+crypto.randomUUID();
  sessions.set(id,createPanelDemo(id));
  return {id,close:()=>sessions.delete(id)};
}

export function demoRequest(path:string,init?:RequestInit){
  const id=path.match(/^\/api\/hosting\/servers\/(demo-[^/]+)/)?.[1];
  if(!id)return null;
  const run=sessions.get(id);
  if(!run)return Promise.reject(new Error("Demo closed"));
  return run(path,init?.method,typeof init?.body==="string"?JSON.parse(init.body):{});
}
