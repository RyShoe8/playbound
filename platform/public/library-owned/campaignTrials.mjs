// Shared by the launcher and web. Trial results never enter authenticated match readers.
const drafts = {
  dayz: {
    summary:"Every five minutes an old rescue station reads out the names of the living. Yours are still on the list. Get the whole squad to the pickup before the operator goes quiet.",
    chapters:[
      {name:"Radio check",briefing:"The first voice you hear in Chernarus asks everyone to count off.\n\nGet your cuts bandaged, split the food and keep every survivor alive and connected until the next check in five minutes."},
      {name:"Out of range",briefing:"The operator swears he can hear the same church bell through your mic and his window.\n\nLeave town. At the ten-minute check, everyone needs to be alive and at least 500 metres from where they started this leg."},
      {name:"Room in the truck",briefing:"The driver will wait fifteen minutes.\n\nPick a landmark and head for it together. At the final check, every survivor must be at least 500 metres from their own starting point and within 50 metres of every teammate."},
    ],
  },
  "goldeneye-source": {
    summary:"The spare key to the evidence locker has gone missing. Two teams have orders to retrieve it. Both orders carry the same signature. Win more rounds than the other team on each map.",
    chapters:[
      {name:"Check the files",briefing:"The original order is somewhere in the archives.\n\nCover the stacks in pairs and leave somebody watching the stairs. A single big round still earns just one win."},
      {name:"Room service",briefing:"A contact left the key at reception, then checked out through a window.\n\nExpect company on the way back. Call out the next doorway and finish the map ahead on round wins."},
      {name:"The second copy",briefing:"Your key opens the locker.\n\nSo does theirs. Somebody upstairs has a lot of explaining to do. Keep your team together through the last round. A level score leaves the file open."},
    ],
  },
  "sonic-robo-blast-2-kart": {
    summary:"Three races to settle an argument about a shortcut. Everyone swears it saves two seconds. Nobody agrees on where it is.",
    chapters:[
      {name:"The scenic route",briefing:"Take the wide line and watch who disappears off the road.\n\nIf they come back ahead of you, remember the turn. Beat them to the line to take the opener."},
      {name:"Mind the landing",briefing:"You found a faster way through.\n\nSo did the driver behind you, and they brought an item. Save your boost for the exit and put the best time on the board."},
      {name:"Photo finish",briefing:"One last race.\n\nLeave enough room to make the final corner, even if it costs you the lead going in. Everyone has to finish. If the clock can’t split two drivers, line up again."},
    ],
  },
  "unreal-tournament": {
    summary:"Two teams, two flags and a perfectly good plan that starts falling apart the second somebody says “I’ve got it.” Win the capture count on each map.",
    chapters:[
      {name:"You take the flag", briefing:"You’re on the away run.\n\nPick a route back before you touch their flag. Leave one teammate at home. If both flags are out, your carrier has nowhere to score."},
      {name:"I thought you had ours", briefing:"Their runner knows the shortcut now.\n\nCall the exit, cut off the return and get your flag back to base. The person with the most frags can still lose this match."},
      {name:"One last crossing", briefing:"The carrier’s armor is gone.\n\nTake the corner first and give them a clear run home. Hit the capture limit or hold the lead until time runs out."},
    ],
  },
  "swat-4-gold-edition": {
    summary:"Dispatch has three calls for the same entry team. The first two need a successful mission. On the last call, every civilian has to make it out.",
    chapters:[
      {name:"Noise complaint", briefing:"The caller heard a crash upstairs.\n\nYour partner heard a second one behind the door you just passed. Clear the rooms in order, secure anyone who surrenders and finish the mission together."},
      {name:"A familiar voice", briefing:"Someone on the line recognizes one of the suspects.\n\nSplit the work. One officer covers the next doorway while the other restrains and reports. A clean entry still needs a mission win."},
      {name:"Count them twice", briefing:"Dispatch is reading names off a list.\n\nOne person is still missing. Check behind the last door, secure every civilian and complete the mission. Both results have to be on the report."},
    ],
  },
  "star-wars-jedi-knight-jedi-academy": {
    summary:"The academy booked the same training room twice. Both squads turned up with sabers. The instructor decided to keep score.",
    chapters:[
      {name:"First to the floor", briefing:"Go in together.\n\nA teammate who gets cornered has a much better chance if you’re already there. Keep an eye on the team score. The higher total at the whistle wins."},
      {name:"Mind the drop", briefing:"One of the instructors has penciled “spatial awareness” into the lesson plan.\n\nFight with your back to solid ground and make the other squad take the risky approach. Win the team round."},
      {name:"The make-up exam", briefing:"One last team match.\n\nWhen the score gets close, make the other squad come to you. The academy records the final red and blue totals. A draw earns neither squad the win."},
    ],
  },
  "total-annihilation-commander-pack": {
    summary:"Two commanders keep landing on the same patch of metal. Each Open Annihilation duel ends when one of them goes up in smoke.",
    chapters:[
      {name:"Stake a claim", briefing:"You found the deposit first.\n\nThe other commander found your extractor. Put scouts on the approaches, then take out their commander while yours is still standing."},
      {name:"The salvage crew", briefing:"Yesterday’s front line is today’s resource pile.\n\nKeep a construction unit near the wreckage and give it a guard. Spend the reclaimed metal on a way through to the enemy commander."},
      {name:"Blast radius", briefing:"You’ve got their commander cornered.\n\nThis is a terrible time to send yours in for a closer look. Finish the duel from a safe distance. Only a single surviving commander settles it."},
    ],
  },
  minecraft: {
    summary:"The crew left a half-built mining camp and one very specific rule. Everyone earns their own tools. Take the same Java world from stone picks to diamonds.",
    chapters:[
      {name:"The first night shift", briefing:"The tool chest is empty.\n\nGet everyone underground with a wooden pick and earn Stone Age. Check that each new miner has the advancement before you move on."},
      {name:"Hot work", briefing:"One furnace and a queue of people insisting they were here first.\n\nTake turns collecting an iron ingot so each miner earns Acquire Hardware. Keep this world for the last shift."},
      {name:"The blue seam", briefing:"Someone spotted a flash of blue over the lava.\n\nBring water and an iron pick. Once the diamonds are safe, pass one around so every miner earns Diamonds! in this world."},
    ],
  },
};

export const trialGames = {
  dayz: {
    title:"The Last Frequency",game:"DayZ",edition:"official",players:[2,12],mode:"Survival",
    setup:"Keep one squad alive. Move at least 500 metres on each of the last two legs and finish the last within 50 metres of one another.",
    join:"Join the same private Chernarus server on matching builds. Agree on a starting landmark and use the server clock.",
    steps:["Bandage everyone before starting the five-minute watch.","Each survivor travels 500 metres from their own start in ten minutes.","Move 500 metres in fifteen minutes. Finish within 50 metres of every teammate."],
    tips:["Split your rags before someone starts bleeding.","Check your compass before following the tracks.","If you can’t see the last survivor, stop at the last landmark."],
    sender:"Rescue radio",metric:"Metres travelled",scores:[[80,95],[541,602],[683,651]],accent:"8ce69b",style:"radio",
  },
  "goldeneye-source": {
    title:"The Spare Key",game:"GoldenEye: Source",edition:"official",players:[2,32],mode:"Team play",versus:true,
    setup:"Split evenly into two teams. The team with more round wins takes the map. Replay a tie.",
    join:"Use GoldenEye: Source 5.0.6. Choose one team server and stay on the same sides until the map ends.",
    steps:["Play the opening map and count completed rounds.","Keep the same teams and take the second map.","Finish the third map and compare round wins."],
    tips:["Keep somebody at the stairs.","Do not leave the lift together.","Watch for the last round notice before calling a win."],
    sender:"Records office",metric:"Rounds won",scores:[[2,1],[1,3],[3,2]],accent:"f8cc6d",style:"vault",
  },
  "sonic-robo-blast-2-kart": {
    title:"Three Wide",game:"SRB2Kart",edition:"official",players:[2,16],mode:"Race",versus:true,race:true,
    setup:"Race three tracks. The first driver across the line earns a win. Every driver must finish. Rerun a tie.",
    join:"Select Race in SRB2Kart 1.6. Join the same server with matching add-ons and turn off bots.",
    steps:["Choose a starting grid and finish the first race.","Compare times on the second track.","Complete the last lap and wait for the results screen."],
    tips:["Practice the exit before spending a boost.","Land straight so the kart can grip.","Keep driving until the clock stops."],
    sender:"Race control",metric:"Time (seconds)",scores:[[93,97],[108,104],[82,83]],accent:"ffc450",style:"track",
  },
  "unreal-tournament": {
    title:"Flag Run",game:"Unreal Tournament",edition:"official",players:[2,16],mode:"Capture the flag",versus:true,
    setup:"Play three CTF maps. Each map goes to the team with more captures. Replay tied maps.",
    join:"Use Unreal Tournament 1999 patch 469. Open the same CTF server via Multiplayer and Open Location. Choose red or blue.",
    steps:["Bring the flag back to your own base.","Cut off the carrier before grabbing their flag.","Escort the last runner all the way home."],
    tips:["A safe return beats a clever entry.","Call out the route before taking the shot.","Switch escorts when the carrier crosses midfield."],
    sender:"Flag room",metric:"Captures",scores:[[3,1],[2,3],[4,3]],accent:"61e6ff",style:"flags",
  },
  "swat-4-gold-edition": {
    title:"Entry Team",game:"SWAT 4 Gold Edition",edition:"official",players:[2,5],mode:"Co-op",
    setup:"Win each mission. The final call also requires a successful rescue of every civilian.",
    join:"Use the original SWAT 4 version 1.1. Choose Join Game and Direct IP, then enter the same host address.",
    steps:["Cover the first entry and complete the mission.","Secure the scene and report every arrest.","Check the civilian rescue objective on the final report."],
    tips:["Check behind each open door.","One officer covers while another restrains.","Wait for the report before leaving the server."],
    sender:"Dispatch",metric:"Calls cleared",scores:[[1,1],[1,1],[1,1]],accent:"66baff",style:"doors",
  },
  "star-wars-jedi-knight-jedi-academy": {
    title:"Trial by Fire",game:"Jedi Academy",edition:"official",players:[2,32],mode:"Team play",versus:true,
    setup:"Fight as red and blue squads. The final team score decides each map. Replay a draw.",
    join:"Launch Jedi Academy multiplayer with matching content. Use the same OpenJK team server and pick opposing sides.",
    steps:["Stay close enough to cover the first engagement.","Take the team fight on stable ground.","Check the red and blue totals when time expires."],
    tips:["Give your teammate room to retreat.","Keep your escape route away from the edge.","Make the other squad cross open ground."],
    sender:"Training hall",metric:"Team points",scores:[[12,8],[9,14],[15,13]],accent:"a4ccff",style:"temple",
  },
  "total-annihilation-commander-pack": {
    title:"Last Commander",game:"Total Annihilation",edition:"open-annihilation",players:[2,2],mode:"1v1",versus:true,
    setup:"Play three commander duels. The sole surviving commander wins each match.",
    join:"Install Open Annihilation on both PCs using matching game data. Set up a two-human game with commander destruction enabled.",
    steps:["Claim a metal patch and hunt the opposing commander.","Reclaim the wreckage and break the enemy line.","Keep your commander outside the blast radius."],
    tips:["Send a cheap scout before your commander.","Queue reclaim orders while the enemy rebuilds.","A double commander loss needs a rematch."],
    sender:"Forward base",metric:"Commanders left",scores:[[1,0],[0,1],[1,0]],accent:"ef9b5a",style:"base",
  },
  minecraft: {
    title:"Shared frontier",game:"Minecraft",edition:"java",players:[2,8],mode:"Co-op",
    setup:"Each miner must earn all three advancements. Play in one fresh Java survival world.",
    join:"Choose Java Edition on all PCs. Use the same server and world for all three shifts. Keep advancements enabled.",
    steps:["Every miner earns Stone Age.","Each miner collects an iron ingot for Acquire Hardware.","Pass a diamond around until everyone has Diamonds!"],
    tips:["Carry a spare wooden pick.","Build two furnaces to cut the wait.","Check each advancement screen before leaving."],
    sender:"Night shift",metric:"Advancements",scores:[[1,1],[1,1],[1,1]],accent:"5fe3c6",style:"mine",
  },
};
const extras = ["project-reality-bf2","dune-2000","no-more-room-in-hell"];
export const trialStory = slug => Object.hasOwn(drafts,slug) ? drafts[slug] : undefined;
export const trialInfo = slug => Object.hasOwn(trialGames,slug) ? trialGames[slug] : undefined;
export const isTrial = card => !!card && card.key==="series-"+card.slug && (!!trialInfo(card.slug)||extras.includes(card.slug));
export function trialGameLink(card,party=false) {
  const edition=trialInfo(card.slug)?.edition??"official";
  const selected=edition!=="official";
  return party ? "/friends?game="+card.slug+(selected?"&edition="+edition:"") :
    "/games/"+card.slug+(selected?"/editions/"+edition:"");
}
export const trialCards = Object.entries(trialGames).map(([slug,info])=>{
  const {title,game,edition,mode,players,versus,setup,join}=info;
  const {summary,chapters}=drafts[slug];
  return {slug,key:"series-"+slug,game,title,edition,players,versus,label:mode+" · "+(players[0]===players[1]?players[0]:players.join("–"))+" players",
    story:summary,setup,joinSteps:join,chapters:chapters.length,sample:chapters[0].name,previewOnly:true};
});
export const trialPins=[[17,65],[48,29],[82,58]];

// The scorecard and server results use the same story, but only the latter
// can establish a match. Never infer an ending from a missing chapter.
const endings = {
  "project-reality-bf2":["The missing driver checked in from the lead truck. The convoy had been following him for two hours."],
  "dune-2000":["The survey crew planted a boundary marker. A worm took it before the ink dried on the deed."],
  "no-more-room-in-hell":["The radio crackled once more. This time the voice was coming from the seat beside you.",
    "The last pickup left. The radio is still calling out your street."],
  dayz:["The driver just counted heads twice. For the first time all night, the radio can stay off.",
    "The truck pulled away. Someone on the rescue frequency is still reading names."],
  "swat-4-gold-edition":["Dispatch crossed the last name off the list. You can hear someone in the back of the van asking for the score of the game.",
    "Dispatch left a space at the bottom of the report. One more family is waiting for a call."],
  minecraft:["Everyone has a diamond. The chest marked ‘communal tools’ still contains one wooden shovel.",
    "The furnace is cold. Leave a torch by the shaft for the next shift."],
  "goldeneye-source":["Records sent the file upstairs. The receipt came back with a third key."],
  "sonic-robo-blast-2-kart":["Race control has the finish photo. The tire marks at the last corner tell the rest of the story."],
  "unreal-tournament":["The flag is back on its stand. The tunnel crew would like to know who left a flak cannon in the elevator."],
  "star-wars-jedi-knight-jedi-academy":["The instructor signed the results and penciled in a lesson on fighting farther from the ledge."],
  "total-annihilation-commander-pack":["The survey crew found enough metal in the crater to build another commander."]
};
export function trialEnding(slug,winners,label=id=>id) {
  if(!Object.hasOwn(endings,slug) || winners.length!==(drafts[slug]?.chapters.length??3))return;
  const [finished,missed]=endings[slug];
  if(missed)return winners.filter(Boolean).length+" of "+winners.length+" cleared. "+(winners.at(-1)?finished:missed);
  const counts=new Map();
  for (const team of winners)if(team)counts.set(team,(counts.get(team)??0)+1);
  const [first,second]=[...counts].sort((a,b)=>b[1]-a[1]);
  if(!first || first[1]===second?.[1])return "The series ends level. "+finished;
  return label(first[0])+" wins the series. "+finished;
}
