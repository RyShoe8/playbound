export const RIGHTS:[string,[string,string][]][];
export function mountRights(root:HTMLElement,person:{username:string|null;role:string;custom:boolean;rights:string[]},save:(rights:string[]|null)=>Promise<unknown>):void;
