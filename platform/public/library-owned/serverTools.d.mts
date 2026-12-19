import type {GameServer} from "../../src/lib/servers/types";
export function address(row:GameServer):string;
export function uniqueServers<T extends GameServer>(rows:T[]):T[];
export function serverInfo(row:GameServer):{endpoint:string;title:string;occupancy:string;map:string;mode:string;locked:boolean};
export function createPanelDemo(id:string):(path:string,method?:string,body?:unknown)=>Promise<any>;
