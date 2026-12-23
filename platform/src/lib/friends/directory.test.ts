import { expect, it } from "vitest";
import { compatibleGames, leadAction, nextWindows } from "../../../public/library-owned/friendDirectory.mjs";
import { availableAt, emptyAvailability } from "./availability";
import type { FriendUser } from "@/stores/friendsStore";

const game = {slug:"game", title:"Game", editionSlug:"expansion"};
const friend:FriendUser = {id:"a",username:"Taylor",friendshipId:"1",discordLinked:false,
  presence:{status:"online",currentPartyId:"room"},sharedGames:[game]};

it("requires a matching multiplayer edition with space for the viewer",()=>{
  const group = [friend,{...friend,id:"b"}];
  expect(compatibleGames(group,[{...game,maxPlayers:2}])).toEqual([]);
  expect(compatibleGames(group,[{...game,maxPlayers:3}])).toEqual([game]);
  expect(compatibleGames([friend,{...friend,sharedGames:[{...game,editionSlug:"base"}]}],[game])).toEqual([]);
});

it("does not offer a full room or assume an online friend is free",()=>{
  const room = {id:"room",visibility:"friends",memberCount:2,maxSize:2};
  expect(leadAction([friend],null,[room],[],undefined,0).type).toBe("time");
  expect(leadAction([friend],null,[{...room,maxSize:3}],[],undefined,0).type).toBe("join");
  expect(leadAction([friend],{members:[]},[room],[friend],undefined,1).type).toBe("party");
});

it("orders real overlaps before unmatched windows and drops expired times",()=>{
  const now = Date.parse("2026-05-04T16:00:00Z");
  const mine = {...emptyAvailability("America/New_York"),weekly:[{day:1,startMinute:13*60,endMinute:15*60}]};
  const people = [15,16,17].map((h,i)=>({id:String(i),username:"User"+i,availability:{...emptyAvailability(),
    window:{startsAt:new Date(now+(h-16)*3600000).toISOString(),endsAt:new Date(now+(h-15)*3600000).toISOString()}}}));
  const rows = nextWindows({availability:mine,friends:people},now,availableAt);
  expect(rows.map(r=>[r.id,r.free,r.match])).toEqual([["2",false,true],["1",true,false]]);
});
