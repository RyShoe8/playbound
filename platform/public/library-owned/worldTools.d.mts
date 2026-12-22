export function describeRuleChange(def:import("../../src/lib/serverControl/settings").ServerSettingDefinition,previous:unknown,next:unknown):string;
export const companions:Record<string,{title:string;roster:string;log?:string|null;hasMap?:boolean}>;
export function mountWorld(node:HTMLElement,slug:string,request:(payload:{action:string;player?:string})=>Promise<unknown>):void|(()=>void);

export function logExcerpt(lines:string[],active:string,query:string,context:boolean,collapse:boolean):string;
export function mountLogFilters(root:HTMLElement,output:HTMLElement):(lines:string[])=>void;
