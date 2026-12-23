import type { Availability, availableAt } from "../../src/lib/friends/availability";
import type { FriendRequest, FriendUser } from "../../src/stores/friendsStore";
type Action = "accept" | "decline" | "cancel";
type Profile = (name: string) => void;
export function mountUsername(host: HTMLElement, options: {
  search: (query:string, signal:AbortSignal)=>Promise<unknown>;
  send: (id:string, share:boolean)=>Promise<unknown>;
  accept: (id:string)=>Promise<unknown>;
  profile: Profile; requests: ()=>void;
}): ()=>void;
export function requestCards(host:HTMLElement, incoming:FriendRequest[], outgoing:FriendRequest[], options: {
  profile: Profile; respond:(action:Action,id:string)=>Promise<boolean>
}):void;
export function compatibleGames(people:FriendUser[], catalog:{slug:string;maxPlayers?:number|null}[]):NonNullable<FriendUser["sharedGames"]>;
export function editWindow(saved:Availability, save:(a:Availability)=>Promise<string|void>, quick?:boolean):void;
export type WindowRow = {id:string;username:string;label:string;from:number;to:number;match:boolean;free:boolean};
export function nextWindows(data:{availability:Availability;friends:{id:string;username:string;availability:Availability}[]},now:number,check:typeof availableAt):WindowRow[];
export function leadAction(friends:FriendUser[], party:unknown, rooms:unknown[], free:FriendUser[], next:WindowRow|undefined,count:number,invite?:PlayInvite|null):{
  title:string;info:string;action:string;type:"party"|"invite"|"time"|"choose"|"join"|"requests"|"add";id?:string
};
export type PlayInvite = {senderId:string; senderUsername:string; gameSlug:string; title?:string; editionSlug?:string; expiresAt:string};
export function watchInvites(read:()=>Promise<unknown>,emit:(invite:PlayInvite|null)=>void,host?:HTMLElement):()=>void;
