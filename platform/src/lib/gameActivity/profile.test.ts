import { expect,it } from "vitest";
import { buildProfile,canShareProfile,playStyle } from "./profile";
import { steamIdentity,summarizeSteam } from "./steamProfile";
import { HOUR } from "./stats";

it("groups known games and counts each confirmed party once",()=>{
  const plays=[
    {slug:"one",event:"edition_launched",edition:"pack",at:HOUR,party:"m",id:"one"},
    {slug:"one",event:"game_ended",at:2*HOUR,duration:HOUR,id:"one"},
    {slug:"two",event:"edition_launched",at:3*HOUR,party:"n"},
    {slug:"other",event:"edition_launched",at:3*HOUR,party:"n"},
  ];
  const stats=buildProfile([{slug:"one",title:"One"},{slug:"two",title:"Two"}],plays,
    [{slug:"one",party:"m"},{slug:"one",party:"m"}],[],"viewer");
  expect(stats).toMatchObject({games:2,sessions:2,total:HOUR,parties:1});
  expect(stats.medals.map(b=>b.name)).toContain("In The Club");
  expect(stats.medals.filter(b=>b.name==="Partier")).toHaveLength(1);
  expect(Object.values(stats.tiers).reduce((a,b)=>a+b,0)).toBe(stats.medals.length);
});
it("defaults to public, respects saved choices, blocks and presence privacy",()=>{
  for (const scope of [undefined, "public"]) {
    for (const rel of ["none","friends","outgoing_request","incoming_request"]) expect(canShareProfile(scope,rel)).toBe(true);
    expect(canShareProfile(scope,"blocked")).toBe(false);
    expect(canShareProfile(scope,"none",{appearOffline:true})).toBe(false);
    expect(canShareProfile(scope,"friends",{hideActivityFromFriends:true})).toBe(false);
  }
  expect(canShareProfile("friends","friends",{})).toBe(true);
  for(const rel of ["none","blocked","outgoing_request","incoming_request"])expect(canShareProfile("friends",rel,{})).toBe(false);
  for(const scope of ["private",null,"invalid"])expect(canShareProfile(scope,"friends",{})).toBe(false);
  expect(canShareProfile("friends","friends",{appearOffline:true})).toBe(false);
  expect(canShareProfile("friends","friends",{hideActivityFromFriends:true})).toBe(false);
});
it("accepts Steam IDs and public profile URLs without forwarding arbitrary links",()=>{
  const steamId="76561198000000001";
  for(const s of [steamId,"https://steamcommunity.com/profiles/"+steamId+"/"])expect(steamIdentity(s)).toEqual({steamId});
  expect(steamIdentity("https://steamcommunity.com/id/my-player/?l=english")).toEqual({vanity:"my-player"});
  for(const s of ["https://other.example/id/joe","https://steamcommunity.com.example/id/joe","file:///id/joe"])expect(steamIdentity(s)).toBeNull();
});
it("keeps hidden Steam time unknown and never counts an app twice",()=>{
  const row={appid:3,name:"Test"};
  expect(summarizeSteam("1",[row]).minutes).toBeNull();
  expect(summarizeSteam("1",[{...row,playtime_forever:65},{...row,playtime_forever:65},{appid:4,playtime_forever:-1}]))
    .toMatchObject({games:2,minutes:65,top:[{title:"Test",minutes:65}]});
});
it("records Steam games played, recent time and more than five top games",()=>{
  const rows=Array.from({length:60},(_,i)=>({appid:i+1,name:"Game "+i,playtime_forever:i,playtime_2weeks:i===59?30:undefined}));
  const steam=summarizeSteam("1",rows);
  expect(steam).toMatchObject({games:60,played:59,recent:30});
  expect(steam.top).toHaveLength(50);
  expect(steam.top[0]).toEqual({id:60,title:"Game 59",minutes:59});
  expect(summarizeSteam("1",[{appid:3,name:"Test"}]).recent).toBeNull();
});

it("splits each game's time once across distinct genres and ignores titles without measured hours",()=>{
  expect(playStyle([{total:0,genres:["RPG"]},{total:HOUR}])).toBeNull();
  const style=playStyle([{total:2*HOUR,genres:["RPG","Strategy","Strategy"]},{total:HOUR,genres:["RPG"]}]);
  expect(style).toEqual({title:"Side Quest Goblin",genres:[{genre:"RPG",ms:2*HOUR},{genre:"Strategy",ms:HOUR}]});
  expect(playStyle([{total:HOUR,genres:["Adventure","RPG"]}])?.title).toBe("Main Quest Avoidance Champion");
});
