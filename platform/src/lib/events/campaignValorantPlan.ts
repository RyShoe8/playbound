import {valorantBriefing} from "./campaignStories";
import {planFromTemplate,type ResultReader} from "./campaign";

export const maps=[
  ["Ascent","/Game/Maps/Ascent/Ascent"],
  ["Bind","/Game/Maps/Duality/Duality"],
  ["Haven","/Game/Maps/Triad/Triad"],
];
export const descriptor:ResultReader={gameSlug:"valorant",editionSlug:"official",source:"series-valorant-v1",
  build:"val-match-v1",async readFinal(){throw Error("A Riot match is required");}};
export function planValorant(id:string,leader:string,players:{id:string;name:string}[],now:Date,days:number){
  if(players.length!==10||!players.some(p=>p.id===leader))throw Error("Ten players required");
  return planFromTemplate({...descriptor,eventId:id,organizerId:leader,template:{key:"series-valorant",version:1},
    players:players.map((p,i)=>({...p,team:i%2?"Blue":"Red"})),
    schedule:maps.map(([name,mapId],i)=>({mapId,startsAt:new Date(+now+i*days*86400000).toISOString(),
      briefing:valorantBriefing(name)}))},descriptor);
}
