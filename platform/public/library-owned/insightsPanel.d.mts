export function playTime(minutes:number):string;
export function summarize(rows:{at:string;peak:number;minutes:number}[],days:number,now?:Date):{days:{at:Date;minutes:number;peak:number}[];minutes:number;peak:number;busiestHour:number|null;busiestDay:number|null};
export function mountInsights(root:HTMLElement,request:(method:"GET"|"PUT",body?:unknown)=>Promise<unknown>):()=>void;
