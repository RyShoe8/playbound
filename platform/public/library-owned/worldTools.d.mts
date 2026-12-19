export const companions:Record<string,{title:string}>;
export function mountWorld(node:HTMLElement,slug:string,request:(payload:{action:string})=>Promise<unknown>):void|(()=>void);
