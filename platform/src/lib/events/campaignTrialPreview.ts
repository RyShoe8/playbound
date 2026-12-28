import type { MissionCard } from "../../../public/library-owned/campaignSamples.mjs";
import {trialInfo,trialStory} from "../../../public/library-owned/campaignTrials.mjs";
import type { ExampleStats } from "./campaignExampleStats";
import type { campaignHonors } from "./campaignHonors";

// Deliberately has no access to campaign persistence or a trusted result reader.
export function trialPreview(card:MissionCard) {
  const game=trialInfo(card.slug)!;
  const story=trialStory(card.slug)!;
  const names=["Ace","Skye"];
  const teamGame=game.versus && !game.race && game.style!=="base";
  const sides=teamGame?["Red","Blue"]:names;
  const wins=[0,0];
  const columns=[teamGame?"Squad":"Player",game.metric,game.versus?"Wins":"Cleared"];
  const rounds=game.scores.map((scores,i)=>{
    const first=game.race?scores[0]<scores[1]:scores[0]>scores[1];
    const winner=first?0:1;
    const rows=sides.map((name,j)=>{
      const win=Number(!game.versus||j===winner);
      wins[j]+=win;
      return [name,scores[j],win];
    });
    return {headline:story.chapters[i].name+" · "+(game.versus?sides[winner]+" wins":"Cleared"),columns,rows};
  });
  const stats:ExampleStats={missions:rounds,total:{
    headline:game.versus?sides[wins[0]>wins[1]?0:1]+" wins "+Math.max(...wins)+"–"+Math.min(...wins):rounds.length+" of "+rounds.length+" cleared",
    columns,rows:sides.map((name,j)=>[name,game.scores.reduce((n,s)=>n+s[j],0),wins[j]])}};
  const chapters=story.chapters.map(({name,briefing},i)=>({
    name,
    sides:names.map((recipient,seat)=>({
      recipient,chapter:i+1,title:name,sender:game.sender,art:"trial-"+card.slug,
      lead:(game.versus?"Against ":"With ")+names[1-seat],
      story:briefing+"\n\n"+game.steps[i],rule:game.setup,note:undefined,voice:undefined,
      orders:[{team:game.versus?sides[seat]:"Crew",role:game.mode,goal:game.steps[i],
        steps:[game.join,game.steps[i],"Compare the final result with your party before the leader records it."] as [string,string,string],tip:game.tips[i]}],
    })),
  }));
  const achievements:ReturnType<typeof campaignHonors>=[];
  return {card,stats,achievements,theme:"operations",summary:story.summary,chapters};
}
