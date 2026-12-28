export function describeDays(days:number[]):string;
export function describeTask(task:{action:string;hour:number;minute:number;days:number[]}):string;
export function mountSchedule(root:HTMLElement,request:(method:"GET"|"PUT"|"POST",body?:unknown)=>Promise<unknown>):()=>void;
