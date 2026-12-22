import {it,expect} from "vitest";
import {roomForVisitor, type VisitorParty} from "./visitor";
const publicServer={id:"listed",host:"8.8.8.8",port:1234,secret:"secret"};
const party={visibility:"public",name:"Play",status:"forming",gameSlug:"base",editionSlug:"expansion",
  voiceEnabled:true,discord:{voiceChannelId:"channel",inviteUrl:"https://discord.gg/example"},
  publicServer,hostMode:"public"} as unknown as VisitorParty;
it("exposes only the selected build, public address, name and active invite",()=>{
 expect(roomForVisitor(party)).toEqual({name:"Play",voice:"https://discord.gg/example",address:"8.8.8.8:1234",game:"/games/base/editions/expansion"});
 expect(roomForVisitor({...party,editionSlug:"official"})?.game).toBe("/games/base");
 for(const change of [{visibility:"private"},{visibility:"password"},{passwordHash:"hello"},{status:"ended"}])
   expect(roomForVisitor({...party,...change} as VisitorParty)).toBeNull();
});
it("never publishes room credentials, personal addresses or invalid endpoints",()=>{
 for(const change of [{protected:true},{accessId:"private"},{orbitMachine:"private"},{port:65536},{port:-1},{id:""},
     ...["127.0.0.1","10.0.0.1","172.16.8.1","192.168.2.1","100.67.0.1","0.0.0.0","192.0.2.1","localhost"].map(host=>({host}))])
   expect(roomForVisitor({...party,publicServer:{...publicServer,...change}} as VisitorParty)?.address).toBeNull();
 expect(roomForVisitor({...party,hostMode:"self"})?.address).toBeNull();
 for(const change of [{cleanedAt:new Date()},{inviteUrl:"https://discord.gg.example.com/"}])
   expect(roomForVisitor({...party,discord:{...party.discord,...change}} as VisitorParty)?.voice).toBeNull();
});
